import { Suspense } from "react";
import type { Metadata } from "next";
import { CoordinatorAssignmentsView } from "@/components/coordinator/views";
import { PageSkeleton } from "@/components/volunteer/DataView";

export const metadata: Metadata = { title: "Assignments · Tandem" };

// Content is loaded client-side (the access token lives in memory), so there is nothing to validate for instant navigation.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CoordinatorAssignmentsView />
    </Suspense>
  );
}
