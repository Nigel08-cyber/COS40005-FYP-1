"""Certificates (backlog item 27b). Volunteers preview, generate and download; anyone can verify a code."""
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import certificates as certs
from app.database import get_db
from app.deps import require_volunteer
from app.models import Certificate, Contribution, Project, User, utcnow
from app.rate_limit import limiter
from app.schemas import (
    CertificateActivityOut, CertificateIn, CertificateOut, CertificateProjectOut, CertificateSummaryOut, CertificateVerifyOut,
)
from app.timeutil import local_date

router = APIRouter(tags=["certificates"])
MAX_HOURS = 9999.99  # certificate.total_hours is NUMERIC(6,2)


def certificate_out(db: Session, c: Certificate) -> CertificateOut:
    snap = certs.snapshot_of(db, c)
    return CertificateOut(certificate_id=c.certificate_id, verification_code=c.verification_code, project_id=c.project_id,
                          project_title=snap["title"], total_hours=c.total_hours, issued_at=c.issued_at, period=c.period,
                          project_count=snap["project_count"])


def _find(db: Session, user_id: int, project_id: int | None, period: str) -> Certificate | None:
    q = select(Certificate).where(Certificate.user_id == user_id)
    q = q.where(Certificate.project_id == project_id) if project_id is not None else q.where(
        Certificate.project_id.is_(None), Certificate.period == period)
    return db.scalar(q)


def _scope(project_id: int | None, period: str) -> str:
    return "all" if project_id is not None else certs.period_key(period, utcnow())


@router.get("/me/certificates/summary", response_model=CertificateSummaryOut)
def certificate_summary(project_id: int | None = None, period: Literal["all", "year"] = "all", db: Session = Depends(get_db),
                        user: User = Depends(require_volunteer)):
    key = _scope(project_id, period)
    rows = certs.verified_rows(db, user.user_id, project_id, key)
    snap = certs.build_snapshot(db, user, rows, project_id, key)
    month_start = local_date(utcnow()).replace(day=1)
    existing = _find(db, user.user_id, project_id, key)
    projects = {c.project_id: t for c, t in certs.verified_rows(db, user.user_id)}
    return CertificateSummaryOut(
        full_name=user.full_name, title=snap["title"], total_hours=snap["total_hours"],
        hours_this_month=round(sum(float(c.hours) for c, _ in rows if c.contribution_date >= month_start), 2),
        project_count=snap["project_count"], skills=snap["skills"],
        activities=[CertificateActivityOut(title=a["title"], date=date.fromisoformat(a["date"]), hours=a["hours"], role=a["role"])
                    for a in snap["activities"]],
        projects=[CertificateProjectOut(project_id=i, title=t) for i, t in sorted(projects.items(), key=lambda p: p[1].lower())],
        existing=certificate_out(db, existing) if existing else None,
        up_to_date=bool(existing) and certs.same_content(certs.snapshot_of(db, existing), snap))


@router.post("/me/certificates", response_model=CertificateOut, status_code=201)
def generate_certificate(body: CertificateIn, db: Session = Depends(get_db), user: User = Depends(require_volunteer)):
    """Issues the certificate. With unchanged hours the same one is returned; changed hours replace it with a new code."""
    key = _scope(body.project_id, body.period)
    if body.project_id is not None and db.get(Project, body.project_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")
    rows = certs.verified_rows(db, user.user_id, body.project_id, key)
    if not rows:
        raise HTTPException(status.HTTP_409_CONFLICT, "You have no verified hours for this certificate yet")
    snap = certs.build_snapshot(db, user, rows, body.project_id, key)
    if snap["total_hours"] > MAX_HOURS:
        raise HTTPException(status.HTTP_409_CONFLICT, "These hours are too many for one certificate. Choose a shorter period")
    existing = _find(db, user.user_id, body.project_id, key)
    if existing and existing.snapshot and certs.same_content(existing.snapshot, snap):
        return certificate_out(db, existing)
    now = utcnow()
    code = certs.new_code(db, local_date(now).year)
    if existing:
        existing.verification_code, existing.total_hours, existing.issued_at, existing.snapshot = code, snap["total_hours"], now, snap
        cert = existing
    else:
        cert = Certificate(verification_code=code, user_id=user.user_id, project_id=body.project_id, total_hours=snap["total_hours"],
                           issued_at=now, period=key, snapshot=snap)
        db.add(cert)
    try:
        db.commit()
    except IntegrityError:  # the same request sent twice at once
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This certificate was just generated. Refresh the page")
    return certificate_out(db, cert)


@router.get("/me/certificates/{certificate_id}/pdf")
def certificate_pdf(certificate_id: int, breakdown: bool = True, skills: bool = True, qr: bool = True,
                    db: Session = Depends(get_db), user: User = Depends(require_volunteer)):
    cert = db.get(Certificate, certificate_id)
    if cert is None or cert.user_id != user.user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Certificate not found")
    pdf = certs.render_pdf(certs.snapshot_of(db, cert), cert.verification_code, cert.issued_at, breakdown, skills, qr)
    return Response(content=pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="tandem-certificate-{cert.verification_code}.pdf"',
        "Cache-Control": "private, no-store"})


@router.get("/certificates/verify/{code}", response_model=CertificateVerifyOut)
@limiter.limit("30/minute")
def verify_certificate(code: str, request: Request, db: Session = Depends(get_db)):
    """Public. Shows only the name, hours, number of projects and issue date."""
    cert = db.scalar(select(Certificate).where(Certificate.verification_code == code.strip().upper()[:32]))
    if cert is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We could not find a certificate with that code")
    snap = certs.snapshot_of(db, cert)
    return CertificateVerifyOut(volunteer_name=snap["name"], total_hours=cert.total_hours, project_count=snap["project_count"],
                                issued_at=cert.issued_at, verification_code=cert.verification_code)
