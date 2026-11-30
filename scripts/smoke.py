"""Exercise the API through the same gateway as the browser."""
import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = os.environ.get("CRM_URL", "http://localhost:8080")


def request(path, method="GET", payload=None):
    body = json.dumps(payload).encode() if payload is not None else None
    req = Request(BASE + path, data=body, method=method,
                  headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=5) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, None


def main():
    for _ in range(45):
        try:
            if request("/api/health")[0] == 200:
                break
        except (URLError, TimeoutError):
            pass
        time.sleep(2)
    else:
        raise RuntimeError("API did not become healthy")

    lead = {"name": "Demo contact", "email": f"{uuid4()}@example.com",
            "message": "Please send details about your services."}
    assert request("/api/leads", "POST", {**lead, "email": "invalid"})[0] == 400
    code, created = request("/api/leads", "POST", lead)
    assert code == 201 and created["status"] == "new"
    assert request("/api/leads", "POST", {**lead, "email": lead["email"].upper()})[0] == 409
    path = "/api/leads/" + created["id"]
    update = {"owner": "Alex", "status": "qualified", "version": created["version"]}
    assert request(path, "PUT", {**update, "status": "invalid"})[0] == 400
    code, updated = request(path, "PUT", update)
    assert code == 200 and updated["owner"] == "Alex" and updated["status"] == "qualified"
    assert request(path, "PUT", update)[0] == 409
    assert request(path) == (200, updated)
    assert any(item["id"] == created["id"] for item in request("/api/leads")[1])
    print("Lead capture, duplicate detection, assignment and conflict checks passed.")


if __name__ == "__main__":
    main()
