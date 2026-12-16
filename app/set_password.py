#!/usr/bin/env python3
"""Set a Home SSO user's password without replacing other account records."""

import base64
import hashlib
import json
import os
import secrets
import sys

ITERATIONS = 200000


def password_record(password: str) -> dict:
    salt = os.urandom(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, ITERATIONS)
    return {
        "kdf": "PBKDF2-SHA256",
        "iter": ITERATIONS,
        "salt": base64.b64encode(salt).decode("ascii"),
        "hash": base64.b64encode(derived).decode("ascii"),
    }


def load_or_migrate(path: str) -> dict:
    if not os.path.exists(path):
        raise FileNotFoundError(f"auth file not found: {path}")
    with open(path, "r", encoding="utf-8") as f:
        auth = json.load(f)
    if isinstance(auth.get("users"), dict):
        return auth
    admin = {k: auth[k] for k in ("kdf", "iter", "salt", "hash") if k in auth}
    admin.update({"enabled": True, "apps": ["*"], "token_version": 1})
    return {
        "session_secret": auth.get("session_secret") or secrets.token_hex(32),
        "token_version": int(auth.get("token_version", 1)) + 1,
        "users": {"admin": admin},
    }


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: set_password.py <config_dir> <new_password> [username=admin]", file=sys.stderr)
        return 1
    config_dir = sys.argv[1]
    password = sys.argv[2] if len(sys.argv) >= 3 else os.environ.get("SSO_NEW_PASSWORD", "")
    username = sys.argv[3] if len(sys.argv) >= 4 else "admin"
    if not password:
        print("Error: password must not be empty", file=sys.stderr)
        return 1
    if len(password) < 8 or len(password) > 256:
        print("Error: password must be between 8 and 256 characters", file=sys.stderr)
        return 1

    os.makedirs(config_dir, exist_ok=True)
    auth_path = os.path.join(config_dir, "auth.json")
    auth = load_or_migrate(auth_path)
    user = auth.get("users", {}).get(username)
    if not user:
        print(f"Error: user {username!r} does not exist", file=sys.stderr)
        return 1
    user.update(password_record(password))
    user["token_version"] = int(user.get("token_version", 1)) + 1

    tmp_path = os.path.join(config_dir, ".auth.json.tmp")
    fd = os.open(tmp_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(auth, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.chmod(tmp_path, 0o600)
    os.replace(tmp_path, auth_path)
    print(f"Updated password for {username!r}; existing sessions for this user were invalidated.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
