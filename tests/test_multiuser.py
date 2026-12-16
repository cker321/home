import base64
import hashlib
import http.client
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
sys.path.insert(0, str(REPO / "app"))
SERVER = REPO / "app" / "auth_server.py"
SET_PASSWORD = REPO / "app" / "set_password.py"
LEGACY_PASSWORD = "Test-Only-Admin-Password"

def request(port, method, path, body=None, cookie=None, origin=None, host=None, forwarded_host=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    headers = {}
    if body is not None:
        headers["Content-Type"] = "application/json"
        encoded = json.dumps(body).encode()
        headers["Content-Length"] = str(len(encoded))
    else:
        encoded = None
    if cookie:
        headers["Cookie"] = cookie
    if origin is not None:
        headers["Origin"] = origin
    if host:
        headers["Host"] = host
    if forwarded_host:
        headers["X-Forwarded-Host"] = forwarded_host
    conn.request(method, path, encoded, headers)
    response = conn.getresponse()
    data = response.read()
    result = response.status, dict(response.getheaders()), data
    conn.close()
    return result

def expect(actual, wanted, description):
    if actual != wanted:
        raise AssertionError(f"{description}: expected {wanted}, got {actual}")
    print("PASS", description)

def main():
    with tempfile.TemporaryDirectory(prefix="portal-multiuser-") as td:
        config = Path(td) / "config"
        config.mkdir()
        shutil.copy(REPO / "config" / "services.example.json", config / "services.json")
        salt = os.urandom(16)
        digest = hashlib.pbkdf2_hmac("sha256", LEGACY_PASSWORD.encode(), salt, 200000)
        legacy = {"kdf":"PBKDF2-SHA256", "iter":200000,
                  "salt":base64.b64encode(salt).decode(), "hash":base64.b64encode(digest).decode(),
                  "session_secret":"test-session-secret", "token_version":4}
        (config / "auth.json").write_text(json.dumps(legacy), encoding="utf-8")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = os.environ.copy()
        env.update({"SSO_CONFIG_DIR": str(config), "SSO_BIND": "127.0.0.1", "SSO_PORT": str(port)})
        process = subprocess.Popen([sys.executable, str(SERVER)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        try:
            for _ in range(80):
                try:
                    status, _, _ = request(port, "GET", "/auth/health")
                    if status == 200: break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("auth server did not start")
            base = f"http://127.0.0.1:{port}"
            status, headers, data = request(port, "POST", "/auth/login", {"username":"admin", "password":LEGACY_PASSWORD})
            expect(status, 200, "legacy admin login")
            admin_cookie = headers["Set-Cookie"].split(";", 1)[0]
            migrated = json.loads((config / "auth.json").read_text())
            assert "users" in migrated and migrated["users"]["admin"]["hash"] == legacy["hash"]
            expect(migrated["users"]["admin"]["token_version"], 1, "legacy admin verifier preserved and migrated")
            status, _, _ = request(port, "POST", "/auth/login", {"username":"nobody", "password":LEGACY_PASSWORD})
            expect(status, 401, "unknown username rejected")
            status, _, data = request(port, "GET", "/auth/session", cookie=admin_cookie)
            session = json.loads(data)
            expect(status, 200, "admin session")
            assert session["isAdmin"] is True
            expect(sum(len(g["items"]) for g in session["services"]["groups"]), 13, "admin sees all apps")
            status, _, _ = request(port, "POST", "/auth/admin/users/create", {"username":"xuser","password":"TestUser-123","apps":["jellyfin"]}, cookie=admin_cookie)
            expect(status, 403, "missing Origin rejected")
            status, _, _ = request(port, "POST", "/auth/admin/users/create", {"username":"xuser","password":"TestUser-123","apps":["jellyfin"]}, cookie=admin_cookie, origin="http://evil.example")
            expect(status, 403, "wrong Origin rejected")
            origin = base
            status, _, _ = request(port, "POST", "/auth/admin/users/create", {"username":"testuser","password":"TestUser-123","apps":["jellyfin","littlesprout"]}, cookie=admin_cookie, origin=origin)
            expect(status, 200, "admin creates scoped user")
            status, headers, _ = request(port, "POST", "/auth/login", {"username":"testuser","password":"TestUser-123"})
            expect(status, 200, "scoped user login")
            user_cookie = headers["Set-Cookie"].split(";", 1)[0]
            status, _, data = request(port, "GET", "/auth/session", cookie=user_cookie)
            session = json.loads(data)
            expect(status, 200, "scoped user session")
            assert session["isAdmin"] is False
            expect(sorted(item["id"] for group in session["services"]["groups"] for item in group["items"]), ["jellyfin","littlesprout"], "service list filtered")
            status, _, _ = request(port, "GET", "/auth/verify", cookie=user_cookie, forwarded_host="study.nas.example.com")
            expect(status, 200, "study subdomain allowed")
            status, _, _ = request(port, "GET", "/auth/verify", cookie=user_cookie, forwarded_host="learn.nas.example.com")
            expect(status, 200, "learn alias allowed")
            status, _, _ = request(port, "GET", "/auth/verify", cookie=user_cookie, forwarded_host="tesla.nas.example.com")
            expect(status, 403, "unassigned subdomain forbidden")
            status, _, _ = request(port, "POST", "/auth/admin/users/update", {"username":"testuser","enabled":False,"apps":["jellyfin","littlesprout"]}, cookie=user_cookie, origin=origin)
            expect(status, 403, "non-admin cannot mutate users")
            status, _, _ = request(port, "POST", "/auth/admin/users/update", {"username":"testuser","enabled":False,"apps":["jellyfin","littlesprout"]}, cookie=admin_cookie, origin=origin)
            expect(status, 200, "admin disables user")
            status, _, _ = request(port, "GET", "/auth/session", cookie=user_cookie)
            expect(status, 401, "disabled user's session invalidated")
            status, _, _ = request(port, "POST", "/auth/admin/users/delete", {"username":"admin"}, cookie=admin_cookie, origin=origin)
            expect(status, 400, "admin deletion prevented")
            status, _, _ = request(port, "POST", "/auth/admin/users/update", {"username":"admin","enabled":False,"apps":[]}, cookie=admin_cookie, origin=origin)
            expect(status, 400, "admin privilege change prevented")
            # Password script must modify only the selected user's verifier.
            auth = json.loads((config / "auth.json").read_text())
            auth["users"]["testuser"]["enabled"] = True
            auth["users"]["other"] = {"enabled":True,"apps":["musicdl"],"token_version":3,**{
                k:v for k,v in auth["users"]["testuser"].items() if k in ("kdf","iter","salt","hash")}}
            (config / "auth.json").write_text(json.dumps(auth), encoding="utf-8")
            before_other = auth["users"]["other"].copy()
            subprocess.run([sys.executable, str(SET_PASSWORD), str(config), "ChangedPass-456", "testuser"], check=True, stdout=subprocess.DEVNULL)
            changed = json.loads((config / "auth.json").read_text())
            assert changed["users"]["other"] == before_other
            expect(changed["users"]["testuser"]["token_version"], 3, "password utility preserves other users and bumps version")
            status, _, _ = request(port, "POST", "/auth/admin/users/delete", {"username":"testuser"}, cookie=admin_cookie, origin=origin)
            expect(status, 200, "admin deletes user")
        finally:
            process.terminate()
            process.wait(timeout=5)
            if process.stderr:
                process.stderr.close()

if __name__ == "__main__":
    main()
