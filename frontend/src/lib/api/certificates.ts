/*
  Certificates (backend/app/routers/certificates.py). Volunteers preview, generate and download a PDF.
  The verification lookup is public, so it does not use the access token.
*/
import { ApiError, api, apiBlob } from "@/lib/api/http";

export type CertificatePeriod = "all" | "year";

export interface IssuedCertificate {
  certificate_id: number;
  verification_code: string;
  project_id: number | null;
  project_title: string;
  total_hours: number;
  issued_at: string;
  period: string;
  project_count: number;
}

export interface CertificateSummary {
  full_name: string;
  title: string;
  total_hours: number;
  hours_this_month: number;
  project_count: number;
  skills: string[];
  activities: { title: string; date: string; hours: number; role: string }[];
  projects: { project_id: number; title: string }[];
  existing: IssuedCertificate | null;
  up_to_date: boolean;
}

export interface VerifiedCertificate {
  volunteer_name: string;
  total_hours: number;
  project_count: number;
  issued_at: string;
  verification_code: string;
}

export interface PdfOptions {
  breakdown: boolean;
  skills: boolean;
  qr: boolean;
}

export function getCertificateSummary(projectId: number | null, period: CertificatePeriod) {
  const query = new URLSearchParams({ period });
  if (projectId !== null) query.set("project_id", String(projectId));
  return api<CertificateSummary>(`/me/certificates/summary?${query}`);
}

export const getIssuedCertificates = () => api<IssuedCertificate[]>("/me/certificates");

export const generateCertificate = (projectId: number | null, period: CertificatePeriod) =>
  api<IssuedCertificate>("/me/certificates", { method: "POST", json: { project_id: projectId, period } });

/** Builds the PDF on the server and saves it to the volunteer's device. */
export async function downloadCertificatePdf(
  id: number,
  code: string,
  options: PdfOptions = { breakdown: true, skills: true, qr: true },
) {
  const query = new URLSearchParams({
    breakdown: String(options.breakdown),
    skills: String(options.skills),
    qr: String(options.qr),
  });
  const blob = await apiBlob(`/me/certificates/${id}/pdf?${query}`);
  if (!blob) throw new ApiError(404, "This certificate no longer exists.");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tandem-certificate-${code}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Public lookup. Null when no certificate has that code. */
export async function verifyCertificate(code: string): Promise<VerifiedCertificate | null> {
  let res: Response;
  try {
    res = await fetch(`/api/certificates/verify/${encodeURIComponent(code.trim())}`, { cache: "no-store" });
  } catch {
    throw new ApiError(0, "Can't reach the server right now. Please try again in a moment.");
  }
  if (res.status === 404) return null;
  if (res.status === 429) throw new ApiError(429, "Too many attempts. Please wait a minute and try again.");
  if (!res.ok) throw new ApiError(res.status, "The server had a problem. Please try again in a moment.");
  return (await res.json()) as VerifiedCertificate;
}
