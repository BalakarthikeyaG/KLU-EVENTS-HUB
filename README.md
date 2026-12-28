# KLU Events Hub

A full-stack university event management platform for **Kalasalingam Academy of Research and Education**, built with **React + Vite + Tailwind CSS + Framer Motion**, **FastAPI + SQLAlchemy + Alembic**, and **PostgreSQL**.

## Architecture

```
klu events new/
├── docker-compose.yml              # Local PostgreSQL 16 database
├── backend/
│   ├── alembic.ini                 # Alembic migration config
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/
│   │       └── 0001_initial_schema.py  # Normalized PostgreSQL schema (13 tables)
│   ├── app/
│   │   ├── main.py                 # FastAPI app, security headers, CORS, static public uploads
│   │   ├── config.py               # Pydantic environment settings
│   │   ├── database.py             # SQLAlchemy engine & session dependency
│   │   ├── models.py               # SQLAlchemy ORM models
│   │   ├── schemas.py              # Pydantic request/response schemas & serializers
│   │   ├── security.py             # Argon2id password hashing, JWT, one-time tokens, HttpOnly cookies
│   │   ├── permissions.py          # Role-based & granular admin permission guards
│   │   ├── rate_limit.py           # Auth & application submission rate limiting
│   │   ├── validators.py           # Image (2 MB, Pillow decode), video (50 MB, magic bytes), URL checks
│   │   ├── storage.py              # Local disk OR S3-compatible (AWS/MinIO/R2) public & private storage
│   │   ├── email_service.py        # SMTP email delivery + local dev_outbox fallback
│   │   ├── audit.py                # Activity log writer
│   │   ├── seed.py                 # Idempotent roles, settings, primary admin & optional dev samples
│   │   └── routers/
│   │       ├── auth.py             # Login, logout (token_version revocation), activate, change password
│   │       ├── public.py           # Public settings, stats, active clubs
│   │       ├── club_applications.py # Public club head registration with private ID card upload
│   │       ├── club_head.py        # Dynamic club overview, club update, profile update
│   │       ├── events.py           # Public discovery + club/admin CRUD with ownership enforcement
│   │       ├── videos.py           # Video upload, moderation queue, delete
│   │       └── admin.py            # Complete platform governance & protected ID card endpoint
│   ├── tests/
│   │   └── test_api_flows.py       # End-to-end API, RBAC, upload & moderation test suite
│   ├── .env.example
│   └── requirements.txt
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js              # Dev proxy to FastAPI on :8000
    ├── tailwind.config.js
    └── src/
        ├── App.jsx                 # Role-based routes
        ├── api/client.js           # Axios client with credentials & Bearer header
        ├── context/AuthContext.jsx # Session hydration & permission helpers
        ├── components/             # Navbar, Footer, EventCard, EventDetailModal, AuthImage, Modal, Toast
        └── pages/
            ├── LandingPage.jsx
            ├── StudentDashboard.jsx
            ├── ClubHeadLogin.jsx
            ├── ClubHeadRegister.jsx
            ├── ActivateAccount.jsx
            ├── ClubHeadDashboard.jsx
            ├── AdminLogin.jsx
            └── AdminDashboard.jsx
```

## Database Tables (PostgreSQL via Alembic)

1. `roles` — `student`, `club_head`, `admin`
2. `users` — Argon2id hashes, suspension/activation flags, `token_version` for immediate logout revocation
3. `clubs` — Dynamic club registry
4. `club_head_applications` — Registration submissions + private `id_card_storage_key`
5. `club_heads` — Maps approved users to their assigned club
6. `administrators` — Primary & delegated admins with granular JSON permission lists
7. `events` — Event metadata, pricing, timings, links, moderation status, publish flag
8. `event_groups` — Multi-select `Group 1`, `Group 2`, `Group 3` eligibility
9. `event_media` — Uploaded poster, logo, ID card, and video metadata (no blobs stored in SQL)
10. `videos` — Event/club videos with moderation status
11. `activity_logs` — Audit trail of logins, edits, approvals, rejections, settings changes
12. `account_tokens` — SHA-256 hashed one-time activation/password-setup links
13. `site_settings` — Admin-managed platform configuration

## Quickstart

### 1. Start PostgreSQL

With Docker:
```bash
docker compose up -d postgres
```
Or install PostgreSQL 16 locally and create database `klu_events_hub` matching `backend/.env`.

### 2. Configure & Run Backend (FastAPI)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env      # Edit SECRET_KEY, DATABASE_URL, INITIAL_ADMIN_PASSWORD, SMTP_* as needed
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Interactive API docs: `http://127.0.0.1:8000/docs`

### 3. Configure & Run Frontend (React + Vite)

```bash
cd frontend
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Default Development Seed Accounts (when `SEED_SAMPLE_DATA=true`)

Set `SEED_SAMPLE_DATA=false` and change `INITIAL_ADMIN_PASSWORD` + `SECRET_KEY` before deploying to production.

| Role | Email | Password | Club |
| --- | --- | --- | --- |
| Primary Admin | `admin@klu.ac.in` | `ChangeMe@2026!` | Platform-wide |
| Club Head (sample) | `spyros.head@klu.ac.in` | `ClubHead@2026!` | SPYROS |
| Club Head (sample) | `codecraft.head@klu.ac.in` | `ClubHead@2026!` | CodeCraft KLU |
| Club Head (sample) | `aura.head@klu.ac.in` | `ClubHead@2026!` | Aura Cultural Collective |

## External Services Setup

- **Email Delivery (Activation & Rejection Emails):** Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `backend/.env`. When `SMTP_HOST` is blank in development, emails are written to `backend/dev_outbox/` as JSON files and the admin UI surfaces the activation link inside a dev-only banner.
- **Cloud Object Storage (Optional S3 / MinIO / Cloudflare R2):** Set `STORAGE_BACKEND=s3` plus `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_PUBLIC_BASE_URL` in `backend/.env`.

## Security Highlights

- **Argon2id** password hashing (never plain text, never emailed).
- **One-time SHA-256 hashed activation links** expire automatically and cannot be reused.
- **Private Student ID photos** stored under `private_uploads/` (never mounted via `/uploads`) and streamed exclusively through `GET /api/v1/admin/club-applications/{id}/id-card` with `manage_applications` permission.
- **Strict ownership checks** prevent Club Heads from viewing, editing, or deleting another club's events or videos.
- **File validation on both frontend and backend**: Pillow byte-level decode for images (max 2 MB, JPG/PNG/WebP) and container magic-byte checks for videos (max 50 MB, MP4/WebM).
- **Rate limiting** on login, account activation, and club registration endpoints.
- **Production checklist**: set `ENVIRONMENT=production`, `DEBUG=false`, `COOKIE_SECURE=true`, strong `SECRET_KEY`, HTTPS via reverse proxy (Nginx/Caddy/Cloudflare), `SEED_SAMPLE_DATA=false`, and Redis-backed rate limiting for multi-worker deployments.

## Running Automated Tests

```bash
cd backend
pytest -v
```

