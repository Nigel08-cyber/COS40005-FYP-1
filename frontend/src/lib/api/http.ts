/*
  Calls the FastAPI backend through the site's /api/* proxy (see next.config.ts) with the signed-in
  user's access token. Only use these helpers from client code: the token lives in browser memory.
*/
import { getAccessToken } from "@/lib/api/auth";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong. Please try again.";
}

function detailOf(data: unknown, status: number) {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    // FastAPI validation errors: [{ loc: ["body", "field"], msg: "..." }]
    const first = detail[0] as { loc?: unknown[]; msg?: string } | undefined;
    const field = first?.loc?.slice(1).join(".");
    return first?.msg ? `${field ? `${field}: ` : ""}${first.msg}` : "Please check the form and try again.";
  }
  return status >= 500 ? "The server had a problem. Please try again in a moment." : "Something went wrong.";
}

async function send(path: string, init: { method?: string; json?: unknown; file?: File }) {
  const token = await getAccessToken();
  if (!token) throw new ApiError(401, "Your session has ended. Please sign in again.");
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.file ? { "Content-Type": init.file.type } : {}),
      },
      body: init.file ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "Can't reach the server right now. Please try again in a moment.");
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, detailOf(data, res.status));
  }
  return res;
}

/** JSON request. `file` sends the raw file as the body (the photo and logo uploads). */
export async function api<T>(path: string, init: { method?: string; json?: unknown; file?: File } = {}): Promise<T> {
  const res = await send(path, init);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** Downloads a protected file; null when it does not exist. */
export async function apiBlob(path: string) {
  try {
    return await (await send(path, {})).blob();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/* ---------- time: the database stores naive UTC, the screens show Malaysia time (UTC+8) ---------- */

const MYT_OFFSET_MS = 8 * 3600_000;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** Milliseconds for an API time. Extra microsecond digits are dropped because not every phone browser parses them. */
export function utcMs(utc: string) {
  return new Date(`${utc.slice(0, 19)}Z`).getTime();
}

/** "2026-10-17T01:00:00" (UTC from the API) -> "2026-10-17T09:00" (Malaysia local time) */
export function utcToLocal(utc: string) {
  const d = new Date(utcMs(utc) + MYT_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Malaysia local "YYYY-MM-DD" + "HH:mm" -> naive UTC "YYYY-MM-DDTHH:mm:00" (what the backend stores). */
export function localToUtc(date: string, hhmm: string) {
  return new Date(`${date}T${hhmm}:00+08:00`).toISOString().slice(0, 19);
}

/** Today's date in Malaysia as "YYYY-MM-DD". */
export function todayInMalaysia() {
  return utcToLocal(new Date().toISOString().slice(0, 19)).slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-15" -> "15 Oct" */
export function shortDay(date: string) {
  const [, m, d] = date.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "2026-05" -> "May" */
export function monthName(month: string) {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
}
