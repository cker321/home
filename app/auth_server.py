#!/usr/bin/env python3
"""Lightweight zero-dependency Home Portal SSO auth server."""

import base64
import hashlib
import hmac
import http.cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
import secrets
import threading
import time
import urllib.parse

CONFIG_DIR = os.environ.get("SSO_CONFIG_DIR", "/app/config")
BIND_HOST = os.environ.get("SSO_BIND", "127.0.0.1")
BIND_PORT = int(os.environ.get("SSO_PORT", "18081"))
COOKIE_NAME = "home_sso_session"
BASE_DOMAIN = os.environ.get("SSO_BASE_DOMAIN", "nas.example.com").strip().lower()
COOKIE_DOMAIN = os.environ.get("SSO_COOKIE_DOMAIN", f".{BASE_DOMAIN}").strip()
HTTPS_PORT = int(os.environ.get("SSO_HTTPS_PORT", "18443"))
REMEMBER_MAX_AGE = 30 * 24 * 60 * 60
SESSION_EXP_SECONDS = 12 * 60 * 60
RATE_WINDOW_SEC = 600
RATE_MAX_FAILS = 10
ALLOWED_HOST_RE = re.compile(rf"^(?:[a-z0-9-]+\.)?{re.escape(BASE_DOMAIN)}$", re.IGNORECASE)
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_-]{2,32}$")
_state_lock = threading.RLock()
_auth_cache = {"mtime": None, "data": None}
_services_cache = {"mtime": None, "data": None}
_failures = {}


def _b64u_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode((text + "=" * (-len(text) % 4)).encode("ascii"))


def _atomic_write_auth(auth: dict) -> None:
    path = os.path.join(CONFIG_DIR, "auth.json")
    tmp = os.path.join(CONFIG_DIR, ".auth.json.tmp")
    os.makedirs(CONFIG_DIR, exist_ok=True)
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(auth, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)
    _auth_cache.update(mtime=None, data=auth)


def _load_json_cached(filename: str, cache: dict):
    path = os.path.join(CONFIG_DIR, filename)
    st = os.stat(path)
    with _state_lock:
        if cache["mtime"] != st.st_mtime_ns or cache["data"] is None:
            with open(path, "r", encoding="utf-8") as f:
                cache["data"] = json.load(f)
            cache["mtime"] = st.st_mtime_ns
        return cache["data"]


def get_auth_config() -> dict:
    return _load_json_cached("auth.json", _auth_cache)


def get_services_config() -> dict:
    return _load_json_cached("services.json", _services_cache)


def _upgrade_auth(auth: dict) -> dict:
    if isinstance(auth.get("users"), dict):
        return auth
    # Preserve the existing password verifier and session secret as admin.
    admin = {k: auth[k] for k in ("kdf", "iter", "salt", "hash") if k in auth}
    admin.update({"enabled": True, "apps": ["*"] , "token_version": 1})
    upgraded = {
        "session_secret": auth.get("session_secret") or secrets.token_hex(32),
        "token_version": int(auth.get("token_version", 1)) + 1,
        "users": {"admin": admin},
    }
    return upgraded


def _persist_upgrade(auth: dict) -> dict:
    if not isinstance(auth.get("users"), dict):
        auth = _upgrade_auth(auth)
        _atomic_write_auth(auth)
    return auth


def _password_matches(user: dict, password: str) -> bool:
    try:
        salt = base64.b64decode(user["salt"])
        expected = base64.b64decode(user["hash"])
        iterations = int(user.get("iter", 200000))
        derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def _new_password_record(password: str) -> dict:
    salt = os.urandom(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200000)
    return {"kdf": "PBKDF2-SHA256", "iter": 200000,
            "salt": base64.b64encode(salt).decode("ascii"),
            "hash": base64.b64encode(derived).decode("ascii")}


def _service_ids() -> set[str]:
    ids = set()
    for group in get_services_config().get("groups", []):
        for item in group.get("items", []):
            if item.get("id"):
                ids.add(item["id"])
    return ids


def _filtered_services(user: dict) -> dict:
    services = json.loads(json.dumps(get_services_config()))
    allowed = set(user.get("apps", []))
    if "*" in allowed:
        return services
    groups = []
    for group in services.get("groups", []):
        copied = dict(group)
        copied["items"] = [item for item in group.get("items", []) if item.get("id") in allowed]
        if copied["items"]:
            groups.append(copied)
    services["groups"] = groups
    return services


def validate_redirect(url: object) -> str | None:
    if not isinstance(url, str) or not url or len(url) > 2048 or "\r" in url or "\n" in url:
        return None
    try:
        parsed = urllib.parse.urlsplit(url)
        port = parsed.port
    except ValueError:
        return None
    if parsed.scheme.lower() != "https" or not ALLOWED_HOST_RE.match((parsed.hostname or "").lower()):
        return None
    if port not in (None, 443, HTTPS_PORT):
        return None
    return url


def sign_session(auth: dict, username: str, user: dict, ttl: int) -> str:
    now = int(time.time())
    payload = json.dumps({"sub": username, "iat": now, "exp": now + ttl,
                          "v": int(user.get("token_version", 1))}, separators=(",", ":")).encode()
    p_b64 = _b64u_encode(payload)
    sig = hmac.new(auth["session_secret"].encode(), p_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{p_b64}.{_b64u_encode(sig)}"


def session_user(token: str | None) -> tuple[str, dict] | None:
    if not token or "." not in token:
        return None
    try:
        auth = get_auth_config()
        p_b64, sig_b64 = token.split(".", 1)
        expected = hmac.new(auth["session_secret"].encode(), p_b64.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64u_decode(sig_b64)):
            return None
        payload = json.loads(_b64u_decode(p_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) <= int(time.time()):
            return None
        username = payload.get("sub")
        user = auth.get("users", {}).get(username)
        if not user or not user.get("enabled", False):
            return None
        if int(payload.get("v", -1)) != int(user.get("token_version", 1)):
            return None
        return username, user
    except Exception:
        return None


def is_rate_limited(ip: str) -> bool:
    now = time.time()
    with _state_lock:
        recent = [t for t in _failures.get(ip, []) if t > now - RATE_WINDOW_SEC]
        _failures[ip] = recent
        return len(recent) >= RATE_MAX_FAILS


def record_failure(ip: str) -> None:
    with _state_lock:
        recent = [t for t in _failures.get(ip, []) if t > time.time() - RATE_WINDOW_SEC]
        recent.append(time.time())
        _failures[ip] = recent


def clear_failures(ip: str) -> None:
    with _state_lock:
        _failures.pop(ip, None)


class AuthHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        return

    def _client_ip(self) -> str:
        return self.headers.get("X-Real-IP", "").strip() or self.headers.get("X-Forwarded-For", "").split(",")[0].strip() or self.client_address[0]

    def _is_https(self) -> bool:
        if self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip().lower() == "https":
            return True
        host = self.headers.get("Host", "").split(",")[0].split(":", 1)[0].lower()
        return bool(host and ALLOWED_HOST_RE.match(host))

    def _cookie_token(self) -> str | None:
        jar = http.cookies.SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except http.cookies.CookieError:
            return None
        morsel = jar.get(COOKIE_NAME)
        return morsel.value if morsel else None

    def _cookie_header(self, value: str, max_age: int | None = None, clear: bool = False) -> str:
        parts = [f"{COOKIE_NAME}={value}", "Path=/", "HttpOnly", "SameSite=Lax"]
        if self._is_https():
            parts.extend([f"Domain={COOKIE_DOMAIN}", "Secure"])
        if clear:
            parts.extend(["Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT"])
        elif max_age is not None:
            parts.append(f"Max-Age={max_age}")
        return "; ".join(parts)

    def _json(self, status: int, body: dict, headers: dict | None = None) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _empty(self, status: int, headers: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.send_header("Cache-Control", "no-store")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()

    def _body(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 16384:
                return None
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            return data if isinstance(data, dict) else None
        except Exception:
            return None

    def _current_user(self):
        return session_user(self._cookie_token())

    def _csrf_ok(self) -> bool:
        origin = self.headers.get("Origin", "")
        try:
            parsed = urllib.parse.urlsplit(origin)
            expected_host = self.headers.get("Host", "").split(":", 1)[0].lower()
            expected_scheme = "https" if self._is_https() else "http"
            if parsed.scheme != expected_scheme or parsed.hostname != expected_host:
                return False
            if expected_scheme == "https" and parsed.port not in (None, 443, HTTPS_PORT):
                return False
            return self.headers.get("Sec-Fetch-Site", "same-origin") in ("same-origin", "none")
        except Exception:
            return False

    def _admin(self):
        current = self._current_user()
        if not current:
            self._json(401, {"error": "请先登录"})
            return None
        username, user = current
        if username != "admin":
            self._json(403, {"error": "无权执行此操作"})
            return None
        return username, user

    def do_GET(self) -> None:
        path = urllib.parse.urlsplit(self.path).path
        if path == "/auth/health":
            self._json(200, {"ok": True})
            return
        current = self._current_user()
        if path == "/auth/verify":
            if not current:
                self._empty(401)
                return
            username, user = current
            host = self.headers.get("X-Forwarded-Host", self.headers.get("Host", "")).split(",")[0].split(":", 1)[0].lower()
            if not ALLOWED_HOST_RE.match(host):
                self._empty(403)
                return
            if "*" not in user.get("apps", []):
                services = get_services_config()
                app_id = None
                for group in services.get("groups", []):
                    for item in group.get("items", []):
                        candidates = [item.get("external"), *item.get("externalAliases", [])]
                        for candidate in candidates:
                            if not candidate:
                                continue
                            try:
                                parsed = urllib.parse.urlsplit(candidate if "://" in candidate else f"https://{candidate}")
                                if parsed.hostname and parsed.hostname.lower() == host:
                                    app_id = item.get("id")
                            except ValueError:
                                continue
                if not app_id or app_id not in user.get("apps", []):
                    self._empty(403)
                    return
            self._empty(200, {"X-SSO-User": username})
            return
        if path == "/auth/session":
            if not current:
                self._json(401, {"authenticated": False})
                return
            username, user = current
            self._json(200, {"authenticated": True, "username": username,
                             "isAdmin": username == "admin", "services": _filtered_services(user)})
            return
        if path == "/auth/admin/users":
            if not self._admin():
                return
            auth = get_auth_config()
            result = [{"username": name, "enabled": bool(user.get("enabled", True)),
                       "apps": user.get("apps", []), "isAdmin": name == "admin"}
                      for name, user in sorted(auth.get("users", {}).items())]
            self._json(200, {"users": result, "availableApps": sorted(_service_ids())})
            return
        self._json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        path = urllib.parse.urlsplit(self.path).path
        if path == "/auth/logout":
            self._json(200, {"ok": True}, {"Set-Cookie": self._cookie_header("", clear=True)})
            return
        if path == "/auth/login":
            ip = self._client_ip()
            if is_rate_limited(ip):
                self._json(429, {"ok": False, "error": "尝试次数过多，请稍后再试"})
                return
            body = self._body()
            if body is None:
                self._json(400, {"ok": False, "error": "请求格式错误"})
                return
            username = body.get("username", "")
            password = body.get("password", "")
            if not isinstance(username, str) or not USERNAME_RE.fullmatch(username) or not isinstance(password, str):
                record_failure(ip)
                self._json(401, {"ok": False, "error": "账号或密码不正确，请重试"})
                return
            auth = _upgrade_auth(get_auth_config())
            user = auth.get("users", {}).get(username)
            if not user or not user.get("enabled", False) or not _password_matches(user, password):
                record_failure(ip)
                self._json(401, {"ok": False, "error": "账号或密码不正确，请重试"})
                return
            if not isinstance(get_auth_config().get("users"), dict):
                auth = _persist_upgrade(get_auth_config())
                user = auth["users"][username]
            clear_failures(ip)
            remember = bool(body.get("remember", True))
            ttl = REMEMBER_MAX_AGE if remember else SESSION_EXP_SECONDS
            token = sign_session(auth, username, user, ttl)
            cookie = self._cookie_header(token, max_age=REMEMBER_MAX_AGE if remember else None)
            self._json(200, {"ok": True, "username": username, "isAdmin": username == "admin",
                             "services": _filtered_services(user), "redirect": validate_redirect(body.get("redirect"))},
                       {"Set-Cookie": cookie})
            return
        if path in ("/auth/admin/users", "/auth/admin/users/create", "/auth/admin/users/update", "/auth/admin/users/delete"):
            if not self._csrf_ok():
                self._json(403, {"error": "来源校验失败"})
                return
            if not self._admin():
                return
            body = self._body()
            if body is None:
                self._json(400, {"error": "请求格式错误"})
                return
            self._admin_mutation(path, body)
            return
        self._json(404, {"error": "Not found"})

    def _admin_mutation(self, path: str, body: dict) -> None:
        with _state_lock:
            auth = _persist_upgrade(get_auth_config())
            users = auth["users"]
            username = body.get("username", "")
            if not isinstance(username, str) or not USERNAME_RE.fullmatch(username):
                self._json(400, {"error": "账号需为 2–32 位字母、数字、下划线或连字符"})
                return
            if path.endswith("/create") or path == "/auth/admin/users":
                password = body.get("password", "")
                if username in users:
                    self._json(409, {"error": "账号已存在"})
                    return
                if not isinstance(password, str) or len(password) < 8 or len(password) > 256:
                    self._json(400, {"error": "密码长度需为 8–256 位"})
                    return
                apps = body.get("apps", [])
                if not isinstance(apps, list) or not set(apps).issubset(_service_ids()):
                    self._json(400, {"error": "应用权限数据无效"})
                    return
                record = _new_password_record(password)
                record.update({"enabled": bool(body.get("enabled", True)), "apps": sorted(set(apps)), "token_version": 1})
                users[username] = record
            elif path.endswith("/update"):
                if username not in users:
                    self._json(404, {"error": "账号不存在"})
                    return
                if username == "admin":
                    self._json(400, {"error": "管理员账号状态和权限不可修改"})
                    return
                user = users[username]
                apps = body.get("apps", user.get("apps", []))
                if not isinstance(apps, list) or not set(apps).issubset(_service_ids()):
                    self._json(400, {"error": "应用权限数据无效"})
                    return
                changed = sorted(set(apps)) != sorted(set(user.get("apps", [])))
                user["apps"] = sorted(set(apps))
                enabled = bool(body.get("enabled", user.get("enabled", True)))
                changed = changed or enabled != bool(user.get("enabled", True))
                user["enabled"] = enabled
                password = body.get("password", "")
                if password:
                    if not isinstance(password, str) or len(password) < 8 or len(password) > 256:
                        self._json(400, {"error": "密码长度需为 8–256 位"})
                        return
                    user.update(_new_password_record(password))
                    changed = True
                if changed:
                    user["token_version"] = int(user.get("token_version", 1)) + 1
            elif path.endswith("/delete"):
                if username == "admin":
                    self._json(400, {"error": "管理员账号不可删除"})
                    return
                if username not in users:
                    self._json(404, {"error": "账号不存在"})
                    return
                del users[username]
            else:
                self._json(404, {"error": "Not found"})
                return
            _atomic_write_auth(auth)
        self._json(200, {"ok": True})

    def do_PUT(self) -> None:
        self._json(404, {"error": "Not found"})

    def do_DELETE(self) -> None:
        self._json(404, {"error": "Not found"})


class ReusableThreadingServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    server = ReusableThreadingServer((BIND_HOST, BIND_PORT), AuthHandler)
    print(f"home-sso-auth listening on {BIND_HOST}:{BIND_PORT}", flush=True)
    server.serve_forever()
