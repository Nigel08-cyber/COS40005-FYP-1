import type { Metadata } from "next";
import { Suspense } from "react";
import { CoordinatorAttendanceView } from "@/components/coordinator/views";
import { PageSkeleton } from "@/components/volunteer/DataView";

export const metadata: Metadata = { title: "Attendance · Tandem" };

// The staff layout only shows the page once the login is confirmed in the browser, so there is nothing to validate for instant navigation.
export const instant = false;

export default function AttendancePage() {
  // ?event=ID (from the dashboard) is read in the browser
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CoordinatorAttendanceView />
    </Suspense>
  );
}
