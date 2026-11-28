"use client";

import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { type VerifiedCertificate, verifyCertificate } from "@/lib/api/certificates";
import { errorMessage, shortDay, utcToLocal } from "@/lib/api/http";

type Result =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "valid"; certificate: VerifiedCertificate }
  | { kind: "missing" }
  | { kind: "error"; message: string };

const issuedDate = (utc: string) => {
  const day = utcToLocal(utc).slice(0, 10);
  return `${shortDay(day)} ${day.slice(0, 4)}`;
};

/** Wireframe 16a-3 · Public page: confirms that a printed certificate code is genuine. */
export function VerifyCertificate() {
  const params = useSearchParams();
  const [initialCode] = useState(() => (params.get("code") ?? "").trim().toUpperCase());
  const [code, setCode] = useState(initialCode);
  const [result, setResult] = useState<Result>({ kind: initialCode ? "checking" : "idle" });
  const latest = useRef(0);

  const lookUp = (value: string) => {
    const id = ++latest.current;
    verifyCertificate(value)
      .then((certificate) => {
        if (id === latest.current) setResult(certificate ? { kind: "valid", certificate } : { kind: "missing" });
      })
      .catch((e) => {
        if (id === latest.current) setResult({ kind: "error", message: errorMessage(e) });
      });
  };

  // A link or QR code with ?code= is checked straight away
  useEffect(() => {
    if (initialCode) lookUp(initialCode);
    // Runs once when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) {
      setResult({ kind: "error", message: "Please enter a verification code." });
      return;
    }
    setCode(value);
    setResult({ kind: "checking" });
    window.history.replaceState(null, "", `/verify?code=${encodeURIComponent(value)}`);
    lookUp(value);
  };

  return (
    <div className="mx-auto w-full max-w-lg">
      <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Verify a certificate</h1>
      <p className="mx-auto mt-3 max-w-md text-center text-sm text-muted">
        Enter the verification code printed on a Tandem certificate to confirm it is genuine.
      </p>

      <form onSubmit={submit} className="mt-6 rounded-xl border border-line bg-surface p-4 shadow-sm">
        <label htmlFor="verificationCode" className="mb-1.5 block text-xs font-medium">
          Verification code
        </label>
        <div className="flex gap-2">
          <input
            id="verificationCode"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={32}
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. TD-2026-8F3K-92QX"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 font-mono text-sm uppercase outline-none placeholder:font-sans placeholder:normal-case placeholder:text-faint hover:border-ink/30 focus:border-brand focus:ring-4 focus:ring-brand/10"
          />
          <Button type="submit" variant="brand" size="lg" loading={result.kind === "checking"}>
            Verify
          </Button>
        </div>
      </form>

      <div aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {result.kind === "valid" && (
            <motion.div
              key={result.certificate.verification_code}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-4 rounded-xl border border-success/40 bg-success/10 p-4"
            >
              <p className="text-sm font-semibold text-success">Valid certificate</p>
              <dl className="mt-3 space-y-2 text-sm">
                <Row label="Volunteer" value={result.certificate.volunteer_name} />
                <Row label="Total hours" value={`${Number(result.certificate.total_hours.toFixed(2))} h`} />
                <Row label="Projects" value={String(result.certificate.project_count)} />
                <Row label="Issued" value={issuedDate(result.certificate.issued_at)} />
                <Row label="Code" value={result.certificate.verification_code} />
              </dl>
              <p className="mt-3 text-[11px] text-muted">Only the name, hours and issue date are shown, to protect volunteer privacy.</p>
            </motion.div>
          )}
          {result.kind === "missing" && (
            <motion.div
              key="missing"
              role="alert"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-4 rounded-xl border border-danger/30 bg-danger-soft p-4"
            >
              <p className="text-sm font-semibold text-danger">Code not found</p>
              <p className="mt-1 text-sm text-danger">We could not find a certificate with that code. Check the code and try again.</p>
            </motion.div>
          )}
          {result.kind === "error" && (
            <motion.p
              key="error"
              role="alert"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-4 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
            >
              {result.message}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="break-all text-right font-semibold text-ink">{value}</dd>
    </div>
  );
}
