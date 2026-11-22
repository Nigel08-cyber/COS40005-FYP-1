import type { Metadata } from "next";
import { CertificatesView } from "@/components/volunteer/CertificatesPage";

export const metadata: Metadata = { title: "Certificates · Tandem" };

// Content is loaded client-side behind VolunteerGate (the access token lives in memory), so there is nothing to validate for instant navigation.
export const instant = false;

export default function Page() {
  return <CertificatesView />;
}
