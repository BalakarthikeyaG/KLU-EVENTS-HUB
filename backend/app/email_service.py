import json
import logging
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Dict

from app.config import settings

logger = logging.getLogger(__name__)


def _send_email(to_email: str, subject: str, text_body: str, html_body: str) -> Dict[str, str]:
    """Sends email via SMTP when configured; otherwise writes to dev_outbox and logs.

    Never claims external SMTP delivery happened when SMTP_HOST is not configured.
    """
    if settings.SMTP_HOST:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.SMTP_FROM
        msg["To"] = to_email
        msg.set_content(text_body)
        msg.add_alternative(html_body, subtype="html")
        try:
            if int(settings.SMTP_PORT) == 465:
                with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    server.ehlo()
                    if settings.SMTP_USER and settings.SMTP_PASSWORD:
                        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    server.ehlo()
                    if settings.SMTP_USE_TLS:
                        server.starttls()
                        server.ehlo()
                    if settings.SMTP_USER and settings.SMTP_PASSWORD:
                        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                    server.send_message(msg)
            logger.info("Sent email via SMTP to %s (%s)", to_email, subject)
            return {"mode": "smtp", "status": "sent"}
        except Exception as exc:
            logger.error("SMTP delivery failed for %s: %s", to_email, exc)
            return {"mode": "smtp", "status": f"failed: {exc}"}

    # Local dev outbox fallback so activation links are inspectable without external SMTP
    outbox = Path(settings.EMAIL_OUTBOX_DIR)
    outbox.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    safe_name = to_email.replace("@", "_at_").replace(".", "_")
    out_file = outbox / f"{ts}_{safe_name}.json"
    out_file.write_text(
        json.dumps(
            {
                "to": to_email,
                "from": settings.SMTP_FROM,
                "subject": subject,
                "text": text_body,
                "html": html_body,
                "note": "SMTP_HOST is not configured. Saved locally in dev_outbox.",
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    logger.warning(
        "SMTP_HOST not configured. Email queued to %s for recipient %s | Subject: %s",
        out_file,
        to_email,
        subject,
    )
    return {"mode": "dev_outbox", "status": "saved_locally", "outbox_file": str(out_file)}


def send_club_head_activation_email(
    to_email: str,
    applicant_name: str,
    club_name: str,
    activation_link: str,
    expire_hours: int,
) -> Dict[str, str]:
    subject = f"KLU Events Hub — Activate Your Club Head Account ({club_name})"
    text_body = (
        f"Hello {applicant_name},\n\n"
        f"Congratulations! Your Club Head application for {club_name} on KLU Events Hub "
        f"has been approved by the administrator.\n\n"
        f"Set up your password and activate your account using this one-time secure link "
        f"(valid for {expire_hours} hours):\n"
        f"{activation_link}\n\n"
        f"For your security, passwords are never emailed. If you did not request this, "
        f"please ignore this message.\n\n"
        f"— KLU Events Hub Administration\n"
        f"Kalasalingam Academy of Research and Education"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px;">
      <div style="background:#0B1220;color:#fff;padding:20px 24px;border-radius:10px 10px 0 0;">
        <h2 style="margin:0;font-size:20px;">KLU Events Hub</h2>
        <p style="margin:4px 0 0;color:#93c5fd;font-size:13px;">Kalasalingam Academy of Research and Education</p>
      </div>
      <div style="background:#fff;padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 10px 10px;">
        <p style="margin-top:0;">Hello <strong>{applicant_name}</strong>,</p>
        <p>Your application to manage <strong>{club_name}</strong> has been <strong>approved</strong>.</p>
        <p>Click the button below to create your password and activate your Club Head dashboard. This one-time link expires in {expire_hours} hours.</p>
        <p style="margin:24px 0;">
          <a href="{activation_link}" style="background:#2563EB;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">
            Activate Account &amp; Set Password
          </a>
        </p>
        <p style="font-size:12px;color:#64748b;word-break:break-all;">Direct link: {activation_link}</p>
      </div>
    </div>
    """
    return _send_email(to_email, subject, text_body, html_body)


def send_club_head_rejection_email(
    to_email: str,
    applicant_name: str,
    club_name: str,
    reason: str,
) -> Dict[str, str]:
    subject = f"KLU Events Hub — Application Update ({club_name})"
    note = reason.strip() or "Your application could not be verified at this time."
    text_body = (
        f"Hello {applicant_name},\n\n"
        f"Thank you for applying to register {club_name} on KLU Events Hub.\n"
        f"After review, your application was not approved at this time.\n\n"
        f"Admin Note: {note}\n\n"
        f"You are welcome to submit a revised application or reach out to Student Affairs.\n\n"
        f"— KLU Events Hub Administration"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px;">
      <div style="background:#0B1220;color:#fff;padding:20px 24px;border-radius:10px 10px 0 0;">
        <h2 style="margin:0;font-size:20px;">KLU Events Hub</h2>
      </div>
      <div style="background:#fff;padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 10px 10px;">
        <p>Hello <strong>{applicant_name}</strong>,</p>
        <p>Your Club Head application for <strong>{club_name}</strong> was not approved at this time.</p>
        <div style="background:#fef2f2;border-left:4px solid #ef4444;padding:12px 16px;margin:16px 0;color:#991b1b;">
          <strong>Reason:</strong> {note}
        </div>
        <p style="font-size:13px;color:#475569;">You may address the feedback and submit a new application anytime.</p>
      </div>
    </div>
    """
    return _send_email(to_email, subject, text_body, html_body)


def send_admin_invite_email(
    to_email: str,
    full_name: str,
    activation_link: str,
    expire_hours: int,
) -> Dict[str, str]:
    subject = "KLU Events Hub — Administrator Account Invitation"
    text_body = (
        f"Hello {full_name},\n\n"
        f"You have been added as an Administrator on KLU Events Hub.\n"
        f"Use this one-time link (valid for {expire_hours} hours) to set your password:\n"
        f"{activation_link}\n\n"
        f"— KLU Events Hub"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">
      <h3>KLU Events Hub — Administrator Access</h3>
      <p>Hello <strong>{full_name}</strong>, you have been granted administrator access.</p>
      <p><a href="{activation_link}" style="background:#2563EB;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;">Set Password &amp; Activate</a></p>
      <p style="font-size:12px;color:#64748b;">Link expires in {expire_hours} hours.</p>
    </div>
    """
    return _send_email(to_email, subject, text_body, html_body)

