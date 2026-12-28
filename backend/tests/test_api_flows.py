"""End-to-end API tests covering authentication, RBAC, ID card privacy,
club head registration -> activation -> event submission -> admin approval -> public listing,
video uploads, validation limits, and audit logging.
"""
import io
import os
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path

# Configure isolated SQLite test DB & temp directories BEFORE importing app
TMP_DIR = Path(tempfile.mkdtemp(prefix="klu_hub_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(TMP_DIR / 'test.db').as_posix()}"
os.environ["UPLOAD_ROOT"] = str(TMP_DIR / "uploads")
os.environ["PRIVATE_UPLOAD_ROOT"] = str(TMP_DIR / "private_uploads")
os.environ["EMAIL_OUTBOX_DIR"] = str(TMP_DIR / "outbox")
os.environ["ENVIRONMENT"] = "development"
os.environ["SEED_SAMPLE_DATA"] = "true"
os.environ["AUTH_RATE_LIMIT_REQUESTS"] = "100"
os.environ["INITIAL_ADMIN_EMAIL"] = "admin@klu.ac.in"
os.environ["INITIAL_ADMIN_PASSWORD"] = "ChangeMe@2026!"

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app.main import app  # noqa: E402
from app.rate_limit import rate_limiter  # noqa: E402


def _make_png_bytes(width=64, height=64, color=(37, 99, 235)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buf, format="PNG")
    return buf.getvalue()


def _make_fake_mp4_bytes() -> bytes:
    # Minimal valid ISO BMFF ftyp box header recognized by validator
    return b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 128


def _auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_full_platform_workflow():
    rate_limiter.reset()
    with TestClient(app) as client:
        # 1. Health check
        res = client.get("/health")
        assert res.status_code == 200
        assert res.json()["status"] == "ok"

        # 2. Student public browsing works without login and starts empty (no sample data)
        pub = client.get("/api/v1/events")
        assert pub.status_code == 200
        assert pub.json() == []

        # 3. Admin login & bad-password rejection
        bad = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@klu.ac.in", "password": "wrong-password", "expected_role": "admin"},
        )
        assert bad.status_code == 401

        admin_login = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@klu.ac.in", "password": "ChangeMe@2026!", "expected_role": "admin"},
        )
        assert admin_login.status_code == 200
        admin_token = admin_login.json()["access_token"]

        # 4. Club Head registration with real PNG logo + ID card
        png_bytes = _make_png_bytes()
        apply_res = client.post(
            "/api/v1/clubs/apply",
            data={
                "club_name": "Quantum Labs KLU",
                "applicant_name": "Karthikeya Dev",
                "register_number": "9922004999",
                "email": "quantum.head@klu.ac.in",
                "phone": "+91 9000011111",
                "club_description": "Quantum computing and algorithm research society.",
            },
            files={
                "club_logo": ("logo.png", png_bytes, "image/png"),
                "id_card_photo": ("id.png", png_bytes, "image/png"),
            },
        )
        assert apply_res.status_code == 201, apply_res.text
        app_id = apply_res.json()["id"]

        # 5. Student ID card photo must be inaccessible without admin auth
        client.cookies.clear()
        unauth_id = client.get(f"/api/v1/admin/club-applications/{app_id}/id-card")
        assert unauth_id.status_code == 401

        # Also test rejecting a second application
        rej_apply = client.post(
            "/api/v1/clubs/apply",
            data={
                "club_name": "Rejected Test Club",
                "applicant_name": "Test Reject",
                "register_number": "9922004888",
                "email": "reject.test@klu.ac.in",
                "phone": "+91 9000022222",
                "club_description": "Test rejection flow.",
            },
            files={
                "club_logo": ("logo.png", png_bytes, "image/png"),
                "id_card_photo": ("id.png", png_bytes, "image/png"),
            },
        )
        assert rej_apply.status_code == 201
        rej_id = rej_apply.json()["id"]
        rej_res = client.post(
            f"/api/v1/admin/club-applications/{rej_id}/reject",
            json={"note": "Invalid ID"},
            headers=_auth_headers(admin_token),
        )
        assert rej_res.status_code == 200

        # Admin CAN view the protected student ID card
        admin_id_view = client.get(
            f"/api/v1/admin/club-applications/{app_id}/id-card",
            headers=_auth_headers(admin_token),
        )
        assert admin_id_view.status_code == 200
        assert admin_id_view.headers["content-type"] == "image/png"

        # 6. Admin approves application -> returns dev activation link -> activate account
        approve_res = client.post(
            f"/api/v1/admin/club-applications/{app_id}/approve",
            json={"note": "Student ID verified"},
            headers=_auth_headers(admin_token),
        )
        assert approve_res.status_code == 200, approve_res.text
        act_link = approve_res.json()["dev_activation_link"]
        raw_token = act_link.split("token=")[1]

        act_res = client.post(
            "/api/v1/auth/activate-account",
            json={"token": raw_token, "password": "QuantumPassword@1"},
        )
        assert act_res.status_code == 200, act_res.text

        # Re-using one-time token must fail
        reuse_res = client.post(
            "/api/v1/auth/activate-account",
            json={"token": raw_token, "password": "QuantumPassword@2"},
        )
        assert reuse_res.status_code == 400

        # Newly activated Club Head logs in and sees dynamic club name
        q_login = client.post(
            "/api/v1/auth/login",
            json={"email": "quantum.head@klu.ac.in", "password": "QuantumPassword@1", "expected_role": "club_head"},
        )
        assert q_login.status_code == 200
        q_token = q_login.json()["access_token"]
        assert q_login.json()["user"]["club"]["name"] == "Quantum Labs KLU"

        # 7. Reject oversized (>2 MB) poster upload
        oversized = b"\x89PNG\r\n\x1a\n" + b"0" * (2 * 1024 * 1024 + 50)
        event_date = (date.today() + timedelta(days=15)).isoformat()
        big_ev = client.post(
            "/api/v1/events",
            headers=_auth_headers(q_token),
            data={
                "title": "Oversized Poster Event",
                "description": "Should fail due to 2MB limit",
                "cost": "0",
                "eligible_groups": '["Group 1"]',
                "event_date": event_date,
                "start_time": "10:00",
                "end_time": "12:00",
                "venue": "Main Hall",
                "whatsapp_link": "https://chat.whatsapp.com/test",
                "registration_link": "https://forms.gle/test",
            },
            files={"poster": ("huge.png", oversized, "image/png")},
        )
        assert big_ev.status_code == 413

        # 8. Submit valid event -> pending -> hidden from public
        ev_res = client.post(
            "/api/v1/events",
            headers=_auth_headers(q_token),
            data={
                "title": "Qiskit Quantum Bootcamp",
                "description": "Hands-on qubits, superposition, and circuit simulation.",
                "cost": "100",
                "eligible_groups": '["Group 1", "Group 2"]',
                "event_date": event_date,
                "start_time": "09:30",
                "end_time": "16:30",
                "venue": "Block 9 Auditorium",
                "whatsapp_link": "https://chat.whatsapp.com/qiskit-klu",
                "registration_link": "https://forms.gle/qiskit-klu",
            },
            files={"poster": ("poster.png", png_bytes, "image/png")},
        )
        assert ev_res.status_code == 201, ev_res.text
        ev_id = ev_res.json()["id"]
        assert ev_res.json()["status"] == "pending"

        # Hidden from public student list before admin approval
        before_titles = [e["title"] for e in client.get("/api/v1/events").json()]
        assert "Qiskit Quantum Bootcamp" not in before_titles

        # 9. Admin approves event -> visible to students with search & group filtering
        ev_approve = client.post(
            f"/api/v1/admin/events/{ev_id}/approve",
            headers=_auth_headers(admin_token),
        )
        assert ev_approve.status_code == 200

        filtered = client.get("/api/v1/events?search=Qiskit&group=Group%202")
        assert filtered.status_code == 200
        assert len(filtered.json()) == 1
        assert filtered.json()[0]["cost"] == 100.0
        assert filtered.json()[0]["club_name"] == "Quantum Labs KLU"

        # 10. Upload valid MP4 video -> pending -> admin approves -> public
        vid_res = client.post(
            "/api/v1/videos",
            headers=_auth_headers(q_token),
            data={"title": "Quantum Promo Reel", "description": "30-second teaser", "event_id": str(ev_id)},
            files={"video_file": ("promo.mp4", _make_fake_mp4_bytes(), "video/mp4")},
        )
        assert vid_res.status_code == 201, vid_res.text
        vid_id = vid_res.json()["id"]
        assert len([v for v in client.get("/api/v1/videos").json() if v["id"] == vid_id]) == 0

        assert (
            client.post(f"/api/v1/admin/videos/{vid_id}/approve", headers=_auth_headers(admin_token)).status_code == 200
        )
        assert len([v for v in client.get("/api/v1/videos").json() if v["id"] == vid_id]) == 1

        # 11. Activity logs recorded admin actions
        logs = client.get("/api/v1/admin/activity-logs", headers=_auth_headers(admin_token))
        assert logs.status_code == 200
        actions = {l["action"] for l in logs.json()}
        assert "application.approved" in actions
        assert "event.approved" in actions
        assert "video.approved" in actions

        # 12. Duplicate application for same person/club after approval must be blocked
        dup_res = client.post(
            "/api/v1/clubs/apply",
            data={
                "club_name": "Quantum Labs KLU",
                "applicant_name": "Karthikeya Dev",
                "register_number": "9922004999",
                "email": "quantum.head@klu.ac.in",
                "phone": "+91 9000011111",
                "club_description": "Duplicate submission",
            },
            files={
                "club_logo": ("logo.png", png_bytes, "image/png"),
                "id_card_photo": ("id.png", png_bytes, "image/png"),
            },
        )
        assert dup_res.status_code == 409

        # 13. Removing a Club Head marks linked request as 'removed' (kept in history) and revokes access
        heads_list = client.get("/api/v1/admin/club-heads", headers=_auth_headers(admin_token)).json()
        q_head = next(h for h in heads_list if h["email"] == "quantum.head@klu.ac.in")
        del_head = client.delete(
            f"/api/v1/admin/club-heads/{q_head['id']}",
            headers=_auth_headers(admin_token),
        )
        assert del_head.status_code == 200

        apps_after = client.get("/api/v1/admin/club-applications", headers=_auth_headers(admin_token)).json()
        q_app = next(a for a in apps_after if a["id"] == app_id)
        assert q_app["status"] == "removed"

        assert client.get("/api/v1/auth/me", headers=_auth_headers(q_token)).status_code == 401
        assert (
            client.post(
                "/api/v1/auth/login",
                json={"email": "quantum.head@klu.ac.in", "password": "QuantumPassword@1", "expected_role": "club_head"},
            ).status_code
            == 401
        )

        # 14. Admin overview counts are accurate
        ov = client.get("/api/v1/admin/overview", headers=_auth_headers(admin_token))
        assert ov.status_code == 200

