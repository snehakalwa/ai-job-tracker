import os
import uuid

# Use a throwaway database and fake keys. This must run before importing main.
os.environ["DATABASE_URL"] = "sqlite:///test.db"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-1234567890"
os.environ["GEMINI_API_KEY"] = "fake-key-for-tests"
if os.path.exists("test.db"):
    os.remove("test.db")

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def new_user():
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    res = client.post("/api/signup", json={"email": email, "password": "testpass123"})
    assert res.status_code == 200
    return email, {"Authorization": f"Bearer {res.json()['token']}"}


def add_job(headers, company="Acme"):
    res = client.post(
        "/api/applications",
        headers=headers,
        json={"company": company, "role": "Developer", "job_description": "Python"},
    )
    assert res.status_code == 200
    return res.json()


def test_signup_and_login():
    email, _ = new_user()
    res = client.post("/api/login", json={"email": email, "password": "testpass123"})
    assert res.status_code == 200
    assert "token" in res.json()


def test_duplicate_email_rejected():
    email, _ = new_user()
    res = client.post("/api/signup", json={"email": email, "password": "testpass123"})
    assert res.status_code == 400


def test_short_password_rejected():
    res = client.post(
        "/api/signup", json={"email": "short@example.com", "password": "abc"}
    )
    assert res.status_code == 400


def test_wrong_password_rejected():
    email, _ = new_user()
    res = client.post("/api/login", json={"email": email, "password": "wrongpass1"})
    assert res.status_code == 401


def test_jobs_require_login():
    res = client.get("/api/applications")
    assert res.status_code in (401, 403)


def test_add_and_list_job():
    _, headers = new_user()
    add_job(headers, "Acme")
    jobs = client.get("/api/applications", headers=headers).json()
    assert [j["company"] for j in jobs] == ["Acme"]


def test_users_cannot_see_each_others_jobs():
    _, alice = new_user()
    _, bob = new_user()
    add_job(alice, "Alice Co")
    assert client.get("/api/applications", headers=bob).json() == []


def test_cannot_change_status_of_others_job():
    _, alice = new_user()
    _, bob = new_user()
    job = add_job(alice)
    res = client.patch(
        f"/api/applications/{job['id']}", headers=bob, json={"status": "Offer"}
    )
    assert res.status_code == 404


def test_cannot_delete_others_job():
    _, alice = new_user()
    _, bob = new_user()
    job = add_job(alice)
    res = client.delete(f"/api/applications/{job['id']}", headers=bob)
    assert res.status_code == 404
    assert len(client.get("/api/applications", headers=alice).json()) == 1


def test_analyze_saves_score(monkeypatch):
    monkeypatch.setattr(
        main, "run_analysis", lambda file, jd: {"score": 77, "suggestions": ["Tip"]}
    )
    _, headers = new_user()
    job = add_job(headers)
    res = client.post(
        f"/api/applications/{job['id']}/analyze",
        headers=headers,
        files={"file": ("resume.pdf", b"fake pdf", "application/pdf")},
    )
    assert res.status_code == 200
    assert res.json()["match_score"] == 77

def test_daily_limit_per_user(monkeypatch):
    monkeypatch.setattr(
        main, "run_analysis", lambda file, jd: {"score": 50, "suggestions": []}
    )
    monkeypatch.setattr(main, "DAILY_LIMIT_PER_USER", 1)
    _, headers = new_user()
    job = add_job(headers)
    files = {"file": ("resume.pdf", b"fake pdf", "application/pdf")}
    url = f"/api/applications/{job['id']}/analyze"
    assert client.post(url, headers=headers, files=files).status_code == 200
    assert client.post(url, headers=headers, files=files).status_code == 429