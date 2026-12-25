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
import zipfile

CONFIG_DIR = os.environ.get("SSO_CONFIG_DIR", "/app/config")
SOFTWARE_DIR = os.environ.get("SSO_SOFTWARE_DIR", "/data/software")
SOFTWARE_ACCEL_PREFIX = os.environ.get("SSO_SOFTWARE_ACCEL_PREFIX", "").strip().rstrip("/")
IGNORED_NAMES = {"@eaDir", "#recycle", ".DS_Store", "Thumbs.db", "desktop.ini"}
MAX_GUIDE_BYTES = 256 * 1024
FILE_STREAM_CHUNK = 256 * 1024
DL_TOKEN_TTL_SECONDS = 30 * 60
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
_software_cache = {"mtime": None, "data": None}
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


def get_software_config() -> dict:
    path = os.path.join(CONFIG_DIR, "software.json")
    try:
        st = os.stat(path)
    except FileNotFoundError:
        with _state_lock:
            _software_cache.update(mtime=None, data={"title": "软件中心", "subtitle": "", "groups": []})
            return _software_cache["data"]
    with _state_lock:
        if _software_cache["mtime"] != st.st_mtime_ns or _software_cache["data"] is None:
            with open(path, "r", encoding="utf-8") as f:
                _software_cache["data"] = json.load(f)
            _software_cache["mtime"] = st.st_mtime_ns
        return _software_cache["data"]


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


def _software_ids() -> set[str]:
    ids = set()
    for group in get_software_config().get("groups", []):
        for item in group.get("items", []):
            if item.get("id"):
                ids.add(item["id"])
    return ids


def _all_permission_ids() -> set[str]:
    return _service_ids() | _software_ids()


def _sanitize_service_item(item: dict) -> dict:
    if item.get("type") == "software":
        return {k: v for k, v in item.items() if k not in ("path", "guide")}
    return item


def _filtered_services(user: dict) -> dict:
    services = json.loads(json.dumps(get_services_config()))
    allowed = set(user.get("apps", []))
    allow_all = "*" in allowed
    groups = []
    for group in services.get("groups", []):
        copied = dict(group)
        items = group.get("items", [])
        if not allow_all:
            items = [item for item in items if item.get("id") in allowed]
        copied["items"] = [_sanitize_service_item(item) for item in items]
        if copied["items"]:
            groups.append(copied)
    services["groups"] = groups
    return services


def _hydrate_software_summary(item: dict) -> dict:
    summary = {k: v for k, v in item.items() if k not in ("path", "guide")}
    summary["type"] = "software"
    summary["hasGuide"] = bool(_read_software_guide(item.get("guide")).strip())
    summary.update({"exists": False, "kind": None, "size": 0, "fileCount": 0})
    target = _resolve_safe_path(SOFTWARE_DIR, item.get("path", ""))
    if target and os.path.isfile(target):
        try:
            st = os.stat(target)
            summary.update({"exists": True, "kind": "file", "size": st.st_size, "fileCount": 1})
        except OSError:
            pass
    elif target and os.path.isdir(target):
        files, total_size = _list_software_dir(target)
        summary.update({"exists": True, "kind": "directory", "size": total_size, "fileCount": len(files)})
    return summary


def _filtered_software(user: dict) -> dict:
    raw = json.loads(json.dumps(get_software_config()))
    allowed = set(user.get("apps", []))
    allow_all = "*" in allowed
    groups = []
    for group in raw.get("groups", []):
        copied = dict(group)
        items = group.get("items", [])
        if not allow_all:
            items = [item for item in items if item.get("id") in allowed]
        copied["items"] = [_hydrate_software_summary(item) for item in items]
        if copied["items"]:
            groups.append(copied)
    raw["groups"] = groups
    return raw


def _find_software_item(item_id: str) -> dict | None:
    if not item_id:
        return None
    for group in get_software_config().get("groups", []):
        for item in group.get("items", []):
            if item.get("id") == item_id:
                return item
    return None


def _user_can_access_item(user: dict, item_id: str) -> bool:
    allowed = user.get("apps", [])
    return "*" in allowed or item_id in allowed


def _sign_dl_token(auth: dict, username: str, user: dict, item_id: str, ttl: int = DL_TOKEN_TTL_SECONDS) -> str:
    now = int(time.time())
    payload = json.dumps({
        "sub": username,
        "item": item_id,
        "iat": now,
        "exp": now + ttl,
        "v": int(user.get("token_version", 1)),
        "purpose": "sw_dl",
    }, separators=(",", ":")).encode("utf-8")
    p_b64 = _b64u_encode(payload)
    sig = hmac.new(auth["session_secret"].encode(), p_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{p_b64}.{_b64u_encode(sig)}"


def _verify_dl_token(token: str | None, expected_item_id: str) -> tuple[str, dict] | None:
    if not token or "." not in token or not expected_item_id:
        return None
    try:
        auth = get_auth_config()
        p_b64, sig_b64 = token.split(".", 1)
        expected = hmac.new(auth["session_secret"].encode(), p_b64.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64u_decode(sig_b64)):
            return None
        payload = json.loads(_b64u_decode(p_b64).decode("utf-8"))
        if payload.get("purpose") != "sw_dl" or payload.get("item") != expected_item_id:
            return None
        if int(payload.get("exp", 0)) <= int(time.time()):
            return None
        username = payload.get("sub")
        user = auth.get("users", {}).get(username)
        if not user or not user.get("enabled", False):
            return None
        if int(payload.get("v", -1)) != int(user.get("token_version", 1)):
            return None
        if not _user_can_access_item(user, expected_item_id):
            return None
        return username, user
    except Exception:
        return None


def _build_lan_paths(rel_path: str) -> dict:
    if not isinstance(rel_path, str) or not rel_path or "\x00" in rel_path:
        return {}
    clean_rel = rel_path.replace("\\", "/").lstrip("/")
    if not clean_rel or any(part in ("..", "") for part in clean_rel.split("/")):
        return {}
    lan_share = get_software_config().get("lanShare")
    if not isinstance(lan_share, dict):
        return {}
    result = {}
    win_base = lan_share.get("windows")
    if isinstance(win_base, str) and win_base.strip():
        result["windows"] = win_base.strip().rstrip("\\/") + "\\" + clean_rel.replace("/", "\\")
    mac_base = lan_share.get("macos")
    if isinstance(mac_base, str) and mac_base.strip():
        result["macos"] = mac_base.strip().rstrip("/") + "/" + clean_rel
    return result


def _resolve_safe_path(base_dir: str, rel_path: str) -> str | None:
    if not isinstance(rel_path, str) or not rel_path or "\x00" in rel_path:
        return None
    if rel_path.startswith("/") or rel_path.startswith("\\"):
        return None
    try:
        base_real = os.path.realpath(base_dir)
        target_real = os.path.realpath(os.path.join(base_real, rel_path))
        if os.path.commonpath([base_real, target_real]) != base_real:
            return None
        if target_real == base_real:
            return None
        return target_real
    except (ValueError, OSError):
        return None


def _read_software_guide(guide_name: str | None) -> str:
    if not guide_name or not isinstance(guide_name, str):
        return ""
    guides_dir = os.path.join(CONFIG_DIR, "software-guides")
    guide_path = _resolve_safe_path(guides_dir, guide_name)
    if not guide_path or not os.path.isfile(guide_path):
        return ""
    try:
        with open(guide_path, "rb") as f:
            raw = f.read(MAX_GUIDE_BYTES)
        return raw.decode("utf-8", errors="replace")
    except OSError:
        return ""


def _atomic_write_guide(guide_path: str, content: str) -> None:
    os.makedirs(os.path.dirname(guide_path), exist_ok=True)
    tmp = f"{guide_path}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(content)
    os.chmod(tmp, 0o644)
    os.replace(tmp, guide_path)


def _list_software_dir(dir_path: str) -> tuple[list[dict], int]:
    files = []
    total_size = 0
    for root, dirs, filenames in os.walk(dir_path):
        dirs[:] = sorted(d for d in dirs if d not in IGNORED_NAMES and not d.startswith("."))
        for fname in sorted(filenames):
            if fname in IGNORED_NAMES or fname.startswith("."):
                continue
            full_path = os.path.join(root, fname)
            try:
                if not os.path.isfile(full_path):
                    continue
                size = os.stat(full_path).st_size
            except OSError:
                continue
            rel = os.path.relpath(full_path, dir_path).replace(os.sep, "/")
            files.append({"relPath": rel, "name": fname, "size": size})
            total_size += size
    files.sort(key=lambda entry: entry["relPath"].lower())
    return files, total_size


def _content_disposition(filename: str) -> str:
    clean = filename.replace("\r", "").replace("\n", "")
    ascii_fallback = re.sub(r'[^\x20-\x7e]', "_", clean).replace('"', "'").replace("\\", "_")
    if not ascii_fallback:
        ascii_fallback = "download"
    encoded = urllib.parse.quote(clean, safe="")
    return f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded}'


def _parse_single_range(range_header: str, file_size: int) -> tuple[int, int] | None | bool:
    if not range_header:
        return None
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header.strip())
    if not m:
        return False
    start_s, end_s = m.group(1), m.group(2)
    if not start_s and not end_s:
        return False
    if file_size <= 0:
        return False
    if not start_s:
        length = int(end_s)
        if length <= 0:
            return False
        start = max(0, file_size - length)
        end = file_size - 1
    else:
        start = int(start_s)
        end = int(end_s) if end_s else file_size - 1
        if start >= file_size or end < start:
            return False
        end = min(end, file_size - 1)
    return start, end


class _ChunkedZipStream:
    def __init__(self, wfile) -> None:
        self._wfile = wfile
        self._pos = 0

    def write(self, data: bytes) -> int:
        if not data:
            return 0
        view = memoryview(data)
        chunk = bytes(view)
        self._wfile.write(f"{len(chunk):x}\r\n".encode("ascii"))
        self._wfile.write(chunk)
        self._wfile.write(b"\r\n")
        self._pos += len(chunk)
        return len(chunk)

    def flush(self) -> None:
        self._wfile.flush()

    def writable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return False

    def tell(self) -> int:
        return self._pos

    def finish(self) -> None:
        self._wfile.write(b"0\r\n\r\n")
        self._wfile.flush()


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

    def _body(self, max_bytes: int = 16384) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > max_bytes:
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

    def _serve_file(self, file_path: str, download_name: str) -> None:
        disposition = _content_disposition(download_name)
        if SOFTWARE_ACCEL_PREFIX:
            try:
                base_real = os.path.realpath(SOFTWARE_DIR)
                file_real = os.path.realpath(file_path)
                rel = os.path.relpath(file_real, base_real).replace(os.sep, "/")
            except (ValueError, OSError):
                self._json(404, {"error": "文件不存在"})
                return
            quoted_rel = urllib.parse.quote(rel, safe="/")
            self._empty(200, {
                "X-Accel-Redirect": f"{SOFTWARE_ACCEL_PREFIX}/{quoted_rel}",
                "Content-Type": "application/octet-stream",
                "Content-Disposition": disposition,
                "Cache-Control": "private, no-store",
            })
            return

        try:
            file_size = os.stat(file_path).st_size
        except OSError:
            self._json(404, {"error": "文件不存在"})
            return

        byte_range = _parse_single_range(self.headers.get("Range", ""), file_size)
        if byte_range is False:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{file_size}")
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", "private, no-store")
            self.end_headers()
            return

        if byte_range is not None:
            start, end = byte_range
            length = end - start + 1
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        else:
            start, length = 0, file_size
            self.send_response(200)

        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Disposition", disposition)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()

        remaining = length
        try:
            with open(file_path, "rb") as f:
                if start:
                    f.seek(start)
                while remaining > 0:
                    chunk = f.read(min(FILE_STREAM_CHUNK, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            return

    def _serve_dir_zip(self, dir_path: str, zip_name: str) -> None:
        files, _ = _list_software_dir(dir_path)
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", _content_disposition(zip_name))
        self.send_header("Transfer-Encoding", "chunked")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()

        stream = _ChunkedZipStream(self.wfile)
        try:
            with zipfile.ZipFile(stream, mode="w", compression=zipfile.ZIP_STORED, allowZip64=True) as zf:
                for entry in files:
                    full_path = os.path.join(dir_path, entry["relPath"].replace("/", os.sep))
                    if not os.path.isfile(full_path):
                        continue
                    zf.write(full_path, arcname=entry["relPath"])
            stream.finish()
        except (BrokenPipeError, ConnectionResetError):
            return

    def _handle_software_get(self, path: str, query_string: str, current) -> None:
        m = re.fullmatch(r"/auth/software/([^/]+)(/download)?", path)
        if not m:
            if not current:
                self._json(401, {"error": "请先登录"})
                return
            self._json(404, {"error": "Not found"})
            return
        item_id = urllib.parse.unquote(m.group(1))
        is_download = bool(m.group(2))
        params = urllib.parse.parse_qs(query_string, keep_blank_values=False)

        if not current and is_download:
            dl_token = params.get("dl_token", [None])[0]
            current = _verify_dl_token(dl_token, item_id)
        if not current:
            self._json(401, {"error": "请先登录"})
            return
        _, user = current
        item = _find_software_item(item_id)
        if not item:
            self._json(404, {"error": "未找到该软件"})
            return
        if not _user_can_access_item(user, item_id):
            self._json(403, {"error": "无权访问此软件"})
            return

        raw_rel_path = item.get("path", "")
        target = _resolve_safe_path(SOFTWARE_DIR, raw_rel_path)
        if is_download:
            if not target or not (os.path.isfile(target) or os.path.isdir(target)):
                self._json(404, {"error": "软件文件不存在或路径无效"})
                return
            if os.path.isfile(target):
                self._serve_file(target, os.path.basename(target))
                return
            file_param = params.get("file", [None])[0]
            if file_param is not None:
                sub_path = _resolve_safe_path(target, file_param)
                if not sub_path:
                    self._json(403, {"error": "非法文件路径"})
                    return
                if not os.path.isfile(sub_path):
                    self._json(404, {"error": "文件不存在"})
                    return
                self._serve_file(sub_path, os.path.basename(sub_path))
                return
            self._serve_dir_zip(target, f"{os.path.basename(target)}.zip")
            return

        guide_text = _read_software_guide(item.get("guide"))
        payload = {
            "id": item_id,
            "name": item.get("name", item_id),
            "subtitle": item.get("subtitle", ""),
            "version": item.get("version", ""),
            "platform": item.get("platform", ""),
            "guide": guide_text,
            "exists": False,
            "kind": None,
        }
        lan_paths = _build_lan_paths(raw_rel_path)
        if lan_paths:
            payload["lanPaths"] = lan_paths
        if target and os.path.isfile(target):
            try:
                st = os.stat(target)
                payload.update({
                    "exists": True,
                    "kind": "file",
                    "filename": os.path.basename(target),
                    "size": st.st_size,
                    "mtime": int(st.st_mtime),
                    "downloadUrl": f"./auth/software/{urllib.parse.quote(item_id, safe='')}/download",
                })
            except OSError:
                pass
        elif target and os.path.isdir(target):
            files, total_size = _list_software_dir(target)
            quoted_id = urllib.parse.quote(item_id, safe="")
            for entry in files:
                entry["downloadUrl"] = f"./auth/software/{quoted_id}/download?file={urllib.parse.quote(entry['relPath'], safe='')}"
            payload.update({
                "exists": True,
                "kind": "directory",
                "dirname": os.path.basename(target),
                "fileCount": len(files),
                "totalSize": total_size,
                "files": files,
                "archiveUrl": f"./auth/software/{quoted_id}/download?archive=1",
            })
        self._json(200, payload)

    def do_GET(self) -> None:
        parsed_url = urllib.parse.urlsplit(self.path)
        path = parsed_url.path
        if path == "/auth/health":
            self._json(200, {"ok": True})
            return
        current = self._current_user()
        if path.startswith("/auth/software/"):
            self._handle_software_get(path, parsed_url.query, current)
            return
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
            self._json(200, {
                "authenticated": True,
                "username": username,
                "isAdmin": username == "admin",
                "services": _filtered_services(user),
                "software": _filtered_software(user),
            })
            return
        if path == "/auth/admin/users":
            if not self._admin():
                return
            auth = get_auth_config()
            result = [{"username": name, "enabled": bool(user.get("enabled", True)),
                       "apps": user.get("apps", []), "isAdmin": name == "admin"}
                      for name, user in sorted(auth.get("users", {}).items())]
            app_options = [
                {"id": item["id"], "name": item.get("name", item["id"]), "category": "service"}
                for group in get_services_config().get("groups", [])
                for item in group.get("items", [])
                if item.get("id")
            ]
            software_options = [
                {"id": item["id"], "name": item.get("name", item["id"]), "category": "software"}
                for group in get_software_config().get("groups", [])
                for item in group.get("items", [])
                if item.get("id")
            ]
            self._json(200, {
                "users": result,
                "availableApps": sorted(_all_permission_ids()),
                "appOptions": app_options,
                "softwareOptions": software_options,
            })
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
            self._json(200, {
                "ok": True,
                "username": username,
                "isAdmin": username == "admin",
                "services": _filtered_services(user),
                "software": _filtered_software(user),
                "redirect": validate_redirect(body.get("redirect")),
            }, {"Set-Cookie": cookie})
            return
        dl_token_match = re.fullmatch(r"/auth/software/([^/]+)/dl-token", path)
        if dl_token_match:
            if not self._csrf_ok():
                self._json(403, {"error": "来源校验失败"})
                return
            current = self._current_user()
            if not current:
                self._json(401, {"error": "请先登录"})
                return
            username, user = current
            item_id = urllib.parse.unquote(dl_token_match.group(1))
            item = _find_software_item(item_id)
            if not item:
                self._json(404, {"error": "未找到该软件"})
                return
            if not _user_can_access_item(user, item_id):
                self._json(403, {"error": "无权访问此软件"})
                return
            token = _sign_dl_token(get_auth_config(), username, user, item_id)
            self._json(200, {"ok": True, "token": token, "expiresIn": DL_TOKEN_TTL_SECONDS})
            return
        guide_match = re.fullmatch(r"/auth/software/([^/]+)/guide", path)
        if guide_match:
            if not self._csrf_ok():
                self._json(403, {"error": "来源校验失败"})
                return
            if not self._admin():
                return
            item_id = urllib.parse.unquote(guide_match.group(1))
            item = _find_software_item(item_id)
            if not item:
                self._json(404, {"error": "未找到该软件"})
                return
            body = self._body(max_bytes=MAX_GUIDE_BYTES + 4096)
            if body is None or not isinstance(body.get("content"), str):
                self._json(400, {"error": "请求格式错误"})
                return
            content = body["content"]
            if len(content.encode("utf-8")) > MAX_GUIDE_BYTES:
                self._json(400, {"error": "说明内容过长（上限 256 KB）"})
                return
            guide_name = item.get("guide") or f"{item_id}.md"
            guides_dir = os.path.join(CONFIG_DIR, "software-guides")
            guide_path = _resolve_safe_path(guides_dir, guide_name)
            if not guide_path or not guide_path.lower().endswith(".md"):
                self._json(400, {"error": "说明文件路径无效"})
                return
            try:
                _atomic_write_guide(guide_path, content)
            except OSError:
                self._json(500, {"error": "保存说明失败，请检查目录权限"})
                return
            self._json(200, {"ok": True, "guide": content})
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
                if not isinstance(apps, list) or not set(apps).issubset(_all_permission_ids()):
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
                if not isinstance(apps, list) or not set(apps).issubset(_all_permission_ids()):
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
