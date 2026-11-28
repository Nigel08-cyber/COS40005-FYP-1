import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyCertificate } from "@/components/auth/VerifyCertificate";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";

export const metadata: Metadata = { title: "Verify a certificate · Tandem" };

export default function Page() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo href="/" />
          <Button href="/login?mode=login" variant="outline">
            Log in
          </Button>
        </div>
      </header>
      <main className="flex-1 px-4 py-12 sm:py-16">
        {/* ?code= is read in the browser */}
        <Suspense fallback={<div className="mx-auto h-64 w-full max-w-lg animate-pulse rounded-xl bg-line" aria-busy="true" />}>
          <VerifyCertificate />
        </Suspense>
      </main>
    </div>
  );
}
