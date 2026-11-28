"""Certificates (backlog item 27b): what a certificate says, its verification code and the PDF (ReportLab).

Only VERIFIED contributions count. The content is stored as a snapshot when the certificate is issued, so the PDF and
the public lookup always agree, even if hours are corrected later. Regenerating with changed hours issues a new code.
"""
import io
import secrets
from datetime import date, datetime

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Certificate, Contribution, Project, ProjectRequiredSkill, Skill, User, VolunteerSkill
from app.timeutil import local_date, to_local

_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"  # no 0/O or 1/I/L, so a printed code is easy to retype
ALL_TITLE = "All volunteer contributions"
BREAKDOWN_ROWS = 5

_BRAND = HexColor("#4558E0")
_INK = HexColor("#111827")
_MUTED = HexColor("#6B7280")
_LINE = HexColor("#E5E7EB")


def new_code(db: Session, year: int) -> str:
    while True:
        chars = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(8))
        code = f"TD-{year}-{chars[:4]}-{chars[4:]}"
        if db.scalar(select(Certificate.certificate_id).where(Certificate.verification_code == code)) is None:
            return code


def period_key(period: str, now: datetime) -> str:
    return str(local_date(now).year) if period == "year" else "all"


def verified_rows(db: Session, user_id: int, project_id: int | None = None, period: str = "all"):
    q = (select(Contribution, Project.title).join(Project, Project.project_id == Contribution.project_id)
         .where(Contribution.user_id == user_id, Contribution.status == "verified"))
    if project_id is not None:
        q = q.where(Contribution.project_id == project_id)
    if period != "all":
        year = int(period)
        q = q.where(Contribution.contribution_date >= date(year, 1, 1), Contribution.contribution_date <= date(year, 12, 31))
    return db.execute(q.order_by(Contribution.contribution_date.desc(), Contribution.contribution_id.desc())).all()


def build_snapshot(db: Session, user: User, rows, project_id: int | None, period: str) -> dict:
    """Everything the certificate says. Skills = the volunteer's skills that these projects asked for."""
    project_ids = sorted({c.project_id for c, _ in rows})
    skills = sorted(db.scalars(select(Skill.skill_name).join(VolunteerSkill, VolunteerSkill.skill_id == Skill.skill_id).where(
        VolunteerSkill.user_id == user.user_id,
        Skill.skill_id.in_(select(ProjectRequiredSkill.skill_id).where(ProjectRequiredSkill.project_id.in_(project_ids)))))) if project_ids else []
    if project_id is not None and rows:
        title = rows[0][1]
    else:
        title = ALL_TITLE if period == "all" else f"{ALL_TITLE} ({period})"
    return {
        "name": user.full_name,
        "title": title,
        "total_hours": round(sum(float(c.hours) for c, _ in rows), 2),
        "project_count": len(project_ids),
        "skills": skills,
        "activities": [{"title": t, "date": c.contribution_date.isoformat(), "hours": float(c.hours), "role": c.role or "Volunteer"}
                       for c, t in rows],
    }


def snapshot_of(db: Session, cert: Certificate) -> dict:
    """Certificates issued before snapshots existed are read from the current data."""
    if cert.snapshot:
        return cert.snapshot
    user = db.get(User, cert.user_id)
    project = db.get(Project, cert.project_id) if cert.project_id else None
    return {"name": user.full_name if user else "", "title": project.title if project else ALL_TITLE,
            "total_hours": cert.total_hours, "project_count": 1, "skills": [], "activities": []}


def same_content(a: dict, b: dict) -> bool:
    keys = ("total_hours", "project_count", "activities")
    return all(a.get(k) == b.get(k) for k in keys)


# ---------- PDF ----------

def _font(value: str, bold: bool = False) -> str:
    if all(ord(ch) < 256 for ch in value):
        return "Helvetica-Bold" if bold else "Helvetica"
    # Chinese and other wide characters (the PDF viewer supplies the glyphs)
    if "STSong-Light" not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    return "STSong-Light"


def _centred(pdf: canvas.Canvas, x: float, y: float, value: str, size: float, color, bold: bool = False, max_width: float = 660) -> None:
    font = _font(value, bold)
    while size > 8 and pdfmetrics.stringWidth(value, font, size) > max_width:
        size -= 1
    pdf.setFont(font, size)
    pdf.setFillColor(color)
    pdf.drawCentredString(x, y, value)


def _fit(value: str, font: str, size: float, width: float) -> str:
    if pdfmetrics.stringWidth(value, font, size) <= width:
        return value
    while value and pdfmetrics.stringWidth(f"{value}...", font, size) > width:
        value = value[:-1]
    return f"{value}..."


def _logo(pdf: canvas.Canvas, x: float, y: float) -> None:
    pdf.setFillColor(_BRAND)
    pdf.roundRect(x, y, 26, 26, 6, stroke=0, fill=1)
    pdf.setStrokeColor(white)
    pdf.setLineWidth(1.6)
    pdf.circle(x + 10, y + 13, 6, stroke=1, fill=0)
    pdf.circle(x + 16, y + 13, 6, stroke=1, fill=0)
    pdf.setFont("Helvetica-Bold", 15)
    pdf.setFillColor(_INK)
    pdf.drawString(x + 34, y + 8, "Tandem")


def _hours(value: float) -> str:
    return f"{value:g}"


def render_pdf(snapshot: dict, code: str, issued_at: datetime, breakdown: bool = True, show_skills: bool = True, show_qr: bool = True) -> bytes:
    buffer = io.BytesIO()
    width, height = landscape(A4)
    pdf = canvas.Canvas(buffer, pagesize=(width, height))
    pdf.setTitle(f"Tandem certificate {code}")
    pdf.setAuthor("Tandem")
    centre = width / 2

    pdf.setStrokeColor(_LINE)
    pdf.setLineWidth(1.5)
    pdf.rect(24, 24, width - 48, height - 48)
    pdf.setStrokeColor(_BRAND)
    pdf.setLineWidth(0.6)
    pdf.rect(32, 32, width - 64, height - 64)

    _logo(pdf, 56, height - 88)
    _centred(pdf, centre, height - 124, "CERTIFICATE OF VOLUNTEER CONTRIBUTION", 15, _MUTED, bold=True)
    _centred(pdf, centre, height - 156, "This certifies that", 12, _MUTED)
    _centred(pdf, centre, height - 200, snapshot["name"], 34, _INK, bold=True)
    _centred(pdf, centre, height - 228, "has contributed", 12, _MUTED)
    hours = snapshot["total_hours"]
    _centred(pdf, centre, height - 264, f"{_hours(hours)} volunteer {'hour' if hours == 1 else 'hours'}", 26, _BRAND, bold=True)

    count = snapshot["project_count"]
    title = snapshot["title"]
    scope = title if not title.startswith(ALL_TITLE) else f"across {count} {'project' if count == 1 else 'projects'}"
    if title.startswith(ALL_TITLE) and title != ALL_TITLE:
        scope += f" in {title[-5:-1]}"
    _centred(pdf, centre, height - 288, scope, 12, _INK)

    y = height - 306
    if show_skills and snapshot["skills"]:
        _centred(pdf, centre, y, "Skills: " + ", ".join(snapshot["skills"]), 10, _MUTED)
        y -= 18

    activities = snapshot["activities"]
    if breakdown and activities:
        left, right = centre - 210, centre + 210
        y -= 2
        pdf.setStrokeColor(_LINE)
        pdf.setLineWidth(0.6)
        for a in activities[:BREAKDOWN_ROWS]:
            label = f"{a['title']} ({a['role']})"
            font = _font(label)
            pdf.setFont(font, 9)
            pdf.setFillColor(_INK)
            pdf.drawString(left, y, _fit(label, font, 9, 270))
            pdf.setFont("Helvetica", 9)
            pdf.setFillColor(_MUTED)
            pdf.drawRightString(right - 50, y, date.fromisoformat(a["date"]).strftime("%d %b %Y"))
            pdf.setFillColor(_INK)
            pdf.drawRightString(right, y, f"{_hours(a['hours'])} h")
            pdf.line(left, y - 4, right, y - 4)
            y -= 15
        if len(activities) > BREAKDOWN_ROWS:
            _centred(pdf, centre, y, f"and {len(activities) - BREAKDOWN_ROWS} more", 8, _MUTED)

    base = 58
    issued = to_local(issued_at)
    pdf.setFillColor(_MUTED)
    pdf.setFont("Helvetica", 9)
    pdf.drawString(70, base + 18, "Issued")
    pdf.drawRightString(width - 70, base + 18, "Verification code")
    pdf.setFillColor(_INK)
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(70, base, f"{issued.day} {issued.strftime('%B %Y')}")
    pdf.drawRightString(width - 70, base, code)

    verify_url = f"{get_settings().frontend_url.rstrip('/')}/verify?code={code}"
    if show_qr:
        size = 66
        qr = QrCodeWidget(verify_url, barLevel="M")
        x0, y0, x1, y1 = qr.getBounds()
        drawing = Drawing(size, size, transform=[size / (x1 - x0), 0, 0, size / (y1 - y0), 0, 0])
        drawing.add(qr)
        renderPDF.draw(drawing, pdf, centre - size / 2, base - 8)
    else:
        _centred(pdf, centre, base + 4, verify_url, 8, _MUTED, max_width=320)

    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
