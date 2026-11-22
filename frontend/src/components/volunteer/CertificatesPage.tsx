"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Select } from "@/components/ui/Fields";
import { TandemMark } from "@/components/ui/Logo";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataView } from "@/components/volunteer/DataView";
import {
  type CertificatePeriod,
  type CertificateSummary,
  type IssuedCertificate,
  type PdfOptions,
  downloadCertificatePdf,
  generateCertificate,
  getCertificateSummary,
  getIssuedCertificates,
} from "@/lib/api/certificates";
import { errorMessage, shortDay, utcToLocal } from "@/lib/api/http";
import { cx } from "@/lib/format";
import { useVolunteer } from "./VolunteerProvider";

const ACTIVITIES_SHOWN = 3;
const ALL = "all";

const hoursText = (h: number) => `${Number(h.toFixed(2))} h`;
const issuedDate = (utc: string) => {
  const day = utcToLocal(utc).slice(0, 10);
  return `${shortDay(day)} ${day.slice(0, 4)}`;
};
const verifyUrl = (code: string) => `${window.location.origin}/verify?code=${encodeURIComponent(code)}`;

export function CertificatesView() {
  return (
    <DataView load={() => Promise.all([getCertificateSummary(null, "all"), getIssuedCertificates()])}>
      {([summary, issued]) => <Certificates initialSummary={summary} initialIssued={issued} />}
    </DataView>
  );
}

/** Wireframe 16a · Generate and download proof of volunteer contribution. */
function Certificates({
  initialSummary,
  initialIssued,
}: {
  initialSummary: CertificateSummary;
  initialIssued: IssuedCertificate[];
}) {
  const { notify } = useVolunteer();
  const [scope, setScope] = useState(ALL);
  const [period, setPeriod] = useState<CertificatePeriod>("all");
  const [summary, setSummary] = useState(initialSummary);
  const [issued, setIssued] = useState(initialIssued);
  const [options, setOptions] = useState<PdfOptions>({ breakdown: true, skills: true, qr: true });
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState<number | null>(null);
  const [justGenerated, setJustGenerated] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const projectId = scope === ALL ? null : Number(scope);
  const certificate = summary.up_to_date ? summary.existing : null;
  const outdated = !!summary.existing && !summary.up_to_date;
  const hasHours = summary.total_hours > 0;
  const activities = showAll ? summary.activities : summary.activities.slice(0, ACTIVITIES_SHOWN);

  const select = async (nextScope: string, nextPeriod: CertificatePeriod) => {
    setScope(nextScope);
    setPeriod(nextPeriod);
    setJustGenerated(false);
    setShowAll(false);
    setError(null);
    setLoading(true);
    const id = ++request.current;
    try {
      const next = await getCertificateSummary(nextScope === ALL ? null : Number(nextScope), nextPeriod);
      if (id === request.current) setSummary(next);
    } catch (e) {
      if (id === request.current) setError(errorMessage(e));
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await generateCertificate(projectId, period);
      const [next, list] = await Promise.all([getCertificateSummary(projectId, period), getIssuedCertificates()]);
      setSummary(next);
      setIssued(list);
      setJustGenerated(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setGenerating(false);
    }
  };

  const download = async (c: IssuedCertificate, pdf: PdfOptions = { breakdown: true, skills: true, qr: true }) => {
    setDownloading(c.certificate_id);
    try {
      await downloadCertificatePdf(c.certificate_id, c.verification_code, pdf);
    } catch (e) {
      notify(errorMessage(e));
    } finally {
      setDownloading(null);
    }
  };

  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(message);
    } catch {
      notify("Could not copy. Please select the text and copy it.");
    }
  };

  const statusBadge = certificate ? (
    <Badge tone="success">Generated · {issuedDate(certificate.issued_at)}</Badge>
  ) : outdated ? (
    <Badge tone="warning">Hours updated</Badge>
  ) : hasHours ? (
    <Badge tone="warning">Ready to generate</Badge>
  ) : (
    <Badge>No verified hours yet</Badge>
  );

  return (
    <div>
      <nav className="mb-3 text-xs text-muted" aria-label="Breadcrumb">
        <Link href="/dashboard" className="rounded hover:text-brand hover:underline">
          Dashboard
        </Link>
        <span className="mx-1.5">›</span>
        <span className="text-ink-soft">Certificates</span>
      </nav>
      <PageHeader title="Certificates" subtitle="Generate and download proof of your volunteer contribution." actions={statusBadge} />

      <AnimatePresence initial={false}>
        {justGenerated && (
          <motion.p
            role="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-4 overflow-hidden rounded-lg border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-success"
          >
            Your certificate has been generated and is ready to download.
          </motion.p>
        )}
      </AnimatePresence>
      {outdated && (
        <p role="status" className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-warning">
          Your hours changed after this certificate was issued. Regenerating creates a new code, and the old code stops working.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div className={cx("min-w-0 space-y-4 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          <Card className="p-5">
            <CardTitle>Your contribution</CardTitle>
            <p className="text-xs text-muted">Generated from your verified contribution history</p>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <Stat label="Volunteer hours" value={hoursText(summary.total_hours)} note={`+${hoursText(summary.hours_this_month)} this month`} good />
              <Stat label="Projects" value={String(summary.project_count)} />
              <Stat label="Skills contributed" value={String(summary.skills.length)} />
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-medium">Certificate type</p>
                <Select
                  label="Certificate type"
                  value={scope}
                  onChange={(v) => select(v, v === ALL ? period : "all")}
                  options={[
                    { value: ALL, label: "All volunteer contributions" },
                    ...summary.projects.map((p) => ({ value: String(p.project_id), label: p.title })),
                  ]}
                />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium">Period</p>
                {scope === ALL ? (
                  <Select
                    label="Period"
                    value={period}
                    onChange={(v) => select(scope, v as CertificatePeriod)}
                    options={[
                      { value: "all", label: "All time" },
                      { value: "year", label: "This year" },
                    ]}
                  />
                ) : (
                  <p className="flex h-10 items-center rounded-lg border border-line bg-canvas px-3 text-sm text-muted">Whole project</p>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <Toggle label="Include activity breakdown" checked={options.breakdown} onChange={(v) => setOptions((o) => ({ ...o, breakdown: v }))} />
              <Toggle label="Include skills contributed" checked={options.skills} onChange={(v) => setOptions((o) => ({ ...o, skills: v }))} />
              <Toggle label="Show verification QR code" checked={options.qr} onChange={(v) => setOptions((o) => ({ ...o, qr: v }))} />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {certificate ? (
                <Button variant="outline" disabled title="Your hours have not changed since this certificate was issued">
                  Up to date
                </Button>
              ) : (
                <Button variant="brand" loading={generating} disabled={!hasHours || loading} onClick={generate}>
                  {outdated ? "Regenerate with latest hours" : "Generate certificate"}
                </Button>
              )}
              <span className="text-xs text-muted">
                {hasHours ? "The PDF is generated on demand." : "Check out of an activity to earn verified hours."}
              </span>
            </div>
          </Card>

          <Card className="p-5">
            <CardTitle>Activities included</CardTitle>
            <p className="text-xs text-muted">
              Showing {activities.length} of {summary.activities.length} · most recent first
            </p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-canvas text-xs text-muted">
                  <tr>
                    {["Activity", "Date", "Hours", "Role"].map((c) => (
                      <th key={c} className="px-4 py-2.5 font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {activities.map((a, i) => (
                    <tr key={`${a.title}-${a.date}-${i}`}>
                      <td className="px-4 py-2.5">{a.title}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{shortDay(a.date)}</td>
                      <td className="px-4 py-2.5 text-ink-soft">{Number(a.hours.toFixed(2))}</td>
                      <td className="px-4 py-2.5 text-ink-soft">{a.role}</td>
                    </tr>
                  ))}
                  {activities.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-sm text-muted">
                        No verified activities for this selection.
                      </td>
                    </tr>
                  )}
                </tbody>
                {activities.length > 0 && (
                  <tfoot className="border-t border-line">
                    <tr>
                      <td colSpan={2} className="px-4 py-2.5 font-semibold">
                        Total volunteer hours
                      </td>
                      <td colSpan={2} className="px-4 py-2.5 text-right font-semibold">
                        {hoursText(summary.total_hours)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {summary.activities.length > ACTIVITIES_SHOWN && (
              <button type="button" onClick={() => setShowAll(!showAll)} className="mt-3 rounded text-xs font-medium text-brand hover:underline">
                {showAll ? "Show fewer" : `View all ${summary.activities.length} activities →`}
              </button>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>Certificate preview</CardTitle>
                <p className="text-xs text-muted">A4 landscape · PDF</p>
              </div>
              <Badge tone={certificate ? "success" : "warning"}>{certificate ? "Final" : "Preview"}</Badge>
            </div>
            <Preview summary={summary} certificate={certificate} options={options} />
          </Card>

          <Card className="p-5">
            <CardTitle>Verification</CardTitle>
            <p className="text-xs text-muted">Anyone can confirm this certificate is authentic using the code</p>
            <div className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-lg border border-line bg-canvas px-3 py-2">
              <span className={cx("break-all text-sm", certificate ? "font-mono font-semibold text-ink" : "text-muted")}>
                {certificate?.verification_code ?? "Assigned when you generate"}
              </span>
              <Button
                size="sm"
                disabled={!certificate}
                onClick={() => certificate && copy(certificate.verification_code, "Verification code copied.")}
              >
                Copy
              </Button>
            </div>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Total hours on certificate</dt>
                <dd className="font-semibold text-ink">{hoursText(summary.total_hours)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Verification page</dt>
                <dd>
                  <Link
                    href={certificate ? `/verify?code=${encodeURIComponent(certificate.verification_code)}` : "/verify"}
                    target="_blank"
                    className="font-medium text-brand hover:underline"
                  >
                    /verify (public lookup)
                  </Link>
                </dd>
              </div>
            </dl>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Button
                variant="primary"
                disabled={!certificate}
                loading={!!certificate && downloading === certificate.certificate_id}
                onClick={() => certificate && download(certificate, options)}
              >
                Download PDF
              </Button>
              <Button
                variant="outline"
                disabled={!certificate}
                onClick={() => certificate && copy(verifyUrl(certificate.verification_code), "Verification link copied.")}
              >
                Share verification link
              </Button>
            </div>
            {!certificate && (
              <p className="mt-2 text-[11px] text-muted">Download and sharing are enabled after the certificate is generated.</p>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-4 p-5">
        <CardTitle>Previously issued certificates</CardTitle>
        <p className="text-xs text-muted">Re-download or verify any certificate you have generated</p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-canvas text-xs text-muted">
              <tr>
                {["Certificate", "Issued", "Hours", "Verification code", "Actions"].map((c) => (
                  <th key={c} className="whitespace-nowrap px-4 py-2.5 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {issued.map((c) => (
                <tr key={c.certificate_id}>
                  <td className="px-4 py-2.5">{c.project_title}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{issuedDate(c.issued_at)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{hoursText(c.total_hours)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-ink-soft">{c.verification_code}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <button
                      type="button"
                      disabled={downloading === c.certificate_id}
                      onClick={() => download(c)}
                      className="rounded text-xs font-medium text-brand hover:underline disabled:opacity-50"
                    >
                      {downloading === c.certificate_id ? "Preparing…" : "Download PDF"}
                    </button>
                    <span className="mx-1.5 text-faint">·</span>
                    <Link
                      href={`/verify?code=${encodeURIComponent(c.verification_code)}`}
                      target="_blank"
                      className="rounded text-xs font-medium text-brand hover:underline"
                    >
                      Verify
                    </Link>
                  </td>
                </tr>
              ))}
              {issued.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-sm text-muted">
                    No certificates generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Stat({ label, value, note, good = false }: { label: string; value: string; note?: string; good?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-canvas/50 p-3">
      <p className="truncate text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">{value}</p>
      {note && <p className={cx("mt-0.5 truncate text-[11px]", good ? "text-success" : "text-muted")}>{note}</p>}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="group flex w-fit items-center gap-2.5 text-sm text-ink-soft">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded border-line-strong accent-brand"
      />
      <span className="group-hover:text-ink">{label}</span>
    </label>
  );
}

function Preview({
  summary,
  certificate,
  options,
}: {
  summary: CertificateSummary;
  certificate: IssuedCertificate | null;
  options: PdfOptions;
}) {
  const projects = `${summary.project_count} ${summary.project_count === 1 ? "project" : "projects"}`;
  const scope = summary.title.startsWith("All volunteer contributions") ? `across ${projects}` : summary.title;

  return (
    <div className="mt-3 rounded border border-line bg-white p-1.5 text-[#111827]">
      <div className="flex aspect-[297/210] flex-col border border-brand-line px-3 py-2.5 sm:px-5 sm:py-3.5">
        <div className="flex items-center gap-1.5">
          <TandemMark className="size-4" />
          <span className="text-[11px] font-semibold">Tandem</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden text-center">
          <p className="text-[8px] font-semibold uppercase tracking-wide text-[#6B7280] sm:text-[10px]">
            Certificate of volunteer contribution
          </p>
          <p className="mt-1 text-[9px] text-[#6B7280]">This certifies that</p>
          <p className="max-w-full truncate text-lg font-bold tracking-tight sm:text-2xl">{summary.full_name}</p>
          <p className="text-[9px] text-[#6B7280]">has contributed</p>
          <p className="text-base font-bold text-brand sm:text-xl">
            {Number(summary.total_hours.toFixed(2))} volunteer {summary.total_hours === 1 ? "hour" : "hours"}
          </p>
          <p className="max-w-full truncate text-[9px]">
            {scope}
            {options.breakdown && summary.activities.length > 0 && ` · ${summary.activities.length} activities`}
          </p>
          {options.skills && summary.skills.length > 0 && (
            <p className="mt-0.5 max-w-full truncate text-[8px] text-[#6B7280]">Skills: {summary.skills.join(", ")}</p>
          )}
        </div>
        <div className="grid grid-cols-3 items-end gap-2">
          <div>
            <p className="text-[8px] text-[#6B7280]">Issued</p>
            <p className="text-[9px] font-semibold">{certificate ? issuedDate(certificate.issued_at) : "—"}</p>
          </div>
          <div className="flex justify-center">
            {options.qr &&
              (certificate ? (
                <QRCodeSVG value={verifyUrl(certificate.verification_code)} size={40} level="M" title="Verification QR code" />
              ) : (
                <span className="flex size-10 items-center justify-center bg-[#F3F4F6] text-[8px] text-[#6B7280]">QR</span>
              ))}
          </div>
          <div className="min-w-0 text-right">
            <p className="text-[8px] text-[#6B7280]">Verification code</p>
            <p className="truncate text-[9px] font-semibold">{certificate?.verification_code ?? "Assigned on generate"}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
