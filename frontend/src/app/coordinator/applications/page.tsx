import { Suspense } from "react";
import type { Metadata } from "next";
import { CoordinatorApplicationsView } from "@/components/coordinator/views";
import { PageSkeleton } from "@/components/volunteer/DataView";

export const metadata: Metadata = { title: "Applications · Tandem" };

// Content is loaded client-side (the access token lives in memory), so there is nothing to validate for instant navigation.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CoordinatorApplicationsView />
    </Suspense>
  );
}
