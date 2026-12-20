#!/usr/bin/env python3
"""Deploy the dispatch workbench to Cloudflare Pages (advanced mode) + D1.

Usage:
  CF_ACCOUNT_ID=<your account id> CF_API_TOKEN=<token> python3 deploy.py
Optional env: PROJECT_NAME (default muse-dispatch), SEED_ACCOUNT (default M1),
SEED_ROLE, ADMIN_PASSWORD (else generated and saved to /tmp, chmod 600).
Nothing secret is printed."""
import json, os, secrets, sys, urllib.request, urllib.error, uuid
ACCOUNT = os.environ.get("CF_ACCOUNT_ID", "")
API_TOKEN = os.environ.get("CF_API_TOKEN", "")
PROJECT = os.environ.get("PROJECT_NAME", "muse-dispatch")
DB_NAME = os.environ.get("DB_NAME", PROJECT)
SEED_ACCOUNT = os.environ.get("SEED_ACCOUNT", "M1")
SEED_ROLE = os.environ.get("SEED_ROLE", "视频生成")
BASE = "https://api.cloudflare.com/client/v4"
HERE = os.path.dirname(os.path.abspath(__file__))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused")


def open_req(req, timeout=120, allow_error=False):
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(body)
        except Exception:
            parsed = None
        if allow_error and parsed is not None:
            return parsed
        print(f"HTTP {e.code}: {body[:600]}", file=sys.stderr)
        raise SystemExit(2)


def cf_json(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json",
                                          "Authorization": f"Bearer {API_TOKEN}"})
    return open_req(req, allow_error=True)


def secret_file(path, gen):
    if os.path.exists(path):
        return open(path).read().strip()
    v = gen()
    with open(path, "w") as f:
        f.write(v)
    os.chmod(path, 0o600)
    return v


def main():
    if not ACCOUNT or not API_TOKEN:
        print("Set CF_ACCOUNT_ID and CF_API_TOKEN env vars first."); raise SystemExit(2)
    admin_pw = os.environ.get("ADMIN_PASSWORD") or secret_file(
        "/tmp/muse-dispatch-admin-pw", lambda: secrets.token_urlsafe(12))
    session_secret = secret_file("/tmp/muse-dispatch-session-secret",
                                 lambda: secrets.token_hex(24))

    r = cf_json("GET", f"/accounts/{ACCOUNT}/d1/database?per_page=100")
    db_id = next((db["uuid"] for db in r.get("result") or []
                  if db.get("name") == DB_NAME), None)
    if not db_id:
        r = cf_json("POST", f"/accounts/{ACCOUNT}/d1/database", {"name": DB_NAME})
        if not r.get("success"):
            print("D1 create failed:", json.dumps(r.get("errors"))[:400]); raise SystemExit(2)
        db_id = r["result"]["uuid"]; print("D1 created")
    else:
        print("D1 exists")
    schema = open(os.path.join(HERE, "schema.sql")).read()
    for stmt in [s.strip() for s in schema.split(";") if s.strip()]:
        r = cf_json("POST", f"/accounts/{ACCOUNT}/d1/database/{db_id}/query",
                    {"sql": stmt})
        if not r.get("success"):
            print("schema failed:", json.dumps(r.get("errors"))[:400]); raise SystemExit(2)
    # seed M1
    r = cf_json("POST", f"/accounts/{ACCOUNT}/d1/database/{db_id}/query",
                {"sql": f"SELECT id FROM accounts WHERE name='{SEED_ACCOUNT}'"})
    rows = (r.get("result") or [{}])[0].get("results") or []
    if not rows:
        cf_json("POST", f"/accounts/{ACCOUNT}/d1/database/{db_id}/query",
                {"sql": f"INSERT INTO accounts(name,role,quota_status,quota_reset) VALUES('{SEED_ACCOUNT}','{SEED_ROLE}','可用','')"})
        print("seed account created:", SEED_ACCOUNT)
    print("schema ok")

    r = cf_json("GET", f"/accounts/{ACCOUNT}/pages/projects/{PROJECT}")
    if not r.get("success"):
        r = cf_json("POST", f"/accounts/{ACCOUNT}/pages/projects",
                    {"name": PROJECT, "production_branch": "main"})
        if not r.get("success"):
            print("project create failed:", json.dumps(r.get("errors"))[:400]); raise SystemExit(2)
        print("project created")
    else:
        print("project exists")
    subdomain = r["result"].get("subdomain")
    print("subdomain:", subdomain)

    def cfg():
        return {
            "compatibility_date": "2026-12-13",
            "env_vars": {
                "ADMIN_PASSWORD": {"type": "secret_text", "value": admin_pw},
                "SESSION_SECRET": {"type": "secret_text", "value": session_secret},
            },
            "d1_databases": {"DB": {"id": db_id}},
        }
    r = cf_json("PATCH", f"/accounts/{ACCOUNT}/pages/projects/{PROJECT}",
                {"deployment_configs": {"production": cfg(), "preview": cfg()}})
    if not r.get("success"):
        print("config patch failed:", json.dumps(r.get("errors"))[:600]); raise SystemExit(2)
    print("bindings + secrets set")

    worker_code = open(os.path.join(HERE, "_worker.js"), "rb").read()
    inner_boundary = "----cfworker" + uuid.uuid4().hex
    inner = b"".join([
        f"--{inner_boundary}\r\nContent-Disposition: form-data; name=\"metadata\"\r\n\r\n".encode(),
        json.dumps({"main_module": "_worker.js",
                    "compatibility_date": "2026-12-13"}).encode(),
        f"\r\n--{inner_boundary}\r\nContent-Disposition: form-data; name=\"_worker.js\"; filename=\"_worker.js\"\r\nContent-Type: application/javascript+module\r\n\r\n".encode(),
        worker_code,
        f"\r\n--{inner_boundary}--\r\n".encode(),
    ])
    outer_boundary = "----cf" + uuid.uuid4().hex
    parts = [
        f"--{outer_boundary}\r\nContent-Disposition: form-data; name=\"manifest\"\r\n\r\n{{}}\r\n".encode(),
        f"--{outer_boundary}\r\nContent-Disposition: form-data; name=\"branch\"\r\n\r\nmain\r\n".encode(),
        f"--{outer_boundary}\r\nContent-Disposition: form-data; name=\"_worker.bundle\"; filename=\"_worker.bundle\"\r\nContent-Type: multipart/form-data; boundary={inner_boundary}\r\n\r\n".encode(),
        inner,
        f"\r\n--{outer_boundary}--\r\n".encode(),
    ]
    req = urllib.request.Request(
        BASE + f"/accounts/{ACCOUNT}/pages/projects/{PROJECT}/deployments",
        data=b"".join(parts), method="POST",
        headers={"Content-Type": f"multipart/form-data; boundary={outer_boundary}",
                 "Authorization": f"Bearer {API_TOKEN}"})
    r = open_req(req)
    res = r["result"]
    print("deployment:", res.get("id"), res.get("url"),
          res.get("latest_stage", {}).get("status"), res.get("environment"))
    print("SUBDOMAIN", subdomain)


if __name__ == "__main__":
    main()
