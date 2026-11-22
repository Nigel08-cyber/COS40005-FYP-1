"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, utcMs } from "@/lib/api/http";
import {
  type AppNotification,
  getNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api/notifications";
import { cx } from "@/lib/format";

const POLL_MS = 30_000;

/** The message without its email greeting ("Hi Aisha,"). */
function preview(content: string | null) {
  const parts = (content ?? "").split("\n\n");
  return (/^Hi .*,$/.test(parts[0]) ? parts.slice(1) : parts).join(" ").replace(/\s+/g, " ").trim();
}

function timeAgo(utc: string | null, now: number) {
  if (!utc) return "";
  const minutes = Math.max(0, Math.floor((now - utcMs(utc)) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

/** Where a notification leads. Staff notifications have no page of their own yet. */
function destination(n: AppNotification, audience: "volunteer" | "staff") {
  if (audience !== "volunteer" || n.related_type !== "event" || !n.related_id) return null;
  return n.type === "post_event" ? `/feedback/${n.related_id}` : "/activities";
}

/** Bell with the unread count; opens the latest notifications. `enabled` waits for the login check. */
export function NotificationBell({ enabled, audience }: { enabled: boolean; audience: "volunteer" | "staff" }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const refreshCount = useCallback(() => {
    getUnreadCount()
      .then(setUnread)
      .catch(() => undefined); // the badge is optional: never interrupt the page
  }, []);

  const loadList = useCallback(() => {
    setError(null);
    Promise.all([getNotifications(), getUnreadCount()])
      .then(([list, count]) => {
        setItems(list);
        setUnread(count);
        setLoadedAt(Date.now());
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refreshCount();
    const id = setInterval(() => {
      if (!document.hidden) refreshCount();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) refreshCount();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, refreshCount]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggle = () => {
    if (!open) loadList();
    setOpen(!open);
  };

  const select = (n: AppNotification) => {
    if (!n.is_read) {
      setItems((list) => list?.map((x) => (x.notification_id === n.notification_id ? { ...x, is_read: true } : x)) ?? list);
      setUnread((c) => Math.max(0, c - 1));
      markNotificationRead(n.notification_id).catch(() => {
        setItems((list) => list?.map((x) => (x.notification_id === n.notification_id ? { ...x, is_read: false } : x)) ?? list);
        refreshCount();
      });
    }
    const href = destination(n, audience);
    if (href) {
      setOpen(false);
      router.push(href);
    }
  };

  const markAll = () => {
    const before = items;
    const count = unread;
    setItems((list) => list?.map((x) => ({ ...x, is_read: true })) ?? list);
    setUnread(0);
    markAllNotificationsRead().catch((e) => {
      setItems(before);
      setUnread(count);
      setError(errorMessage(e));
    });
  };

  return (
    <div ref={root} className="sm:relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={toggle}
        className={cx(
          "relative flex size-9 items-center justify-center rounded-lg text-ink-soft hover:bg-canvas hover:text-ink",
          open && "bg-canvas text-ink",
        )}
      >
        <svg viewBox="0 0 20 20" fill="none" className="size-5" aria-hidden>
          <path
            d="M10 2.5a5 5 0 00-5 5c0 4.5-1.8 6-1.8 6h13.6S15 12 15 7.5a5 5 0 00-5-5zM8.3 16.5a1.9 1.9 0 003.4 0"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Notifications"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.15 } }}
            transition={{ duration: 0.2 }}
            style={{ transformOrigin: "top right" }}
            className="absolute inset-x-3 top-full z-50 mt-2 overflow-hidden rounded-xl border border-line bg-surface shadow-xl shadow-ink/10 sm:left-auto sm:right-0 sm:w-96"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">Notifications</h2>
              <button
                type="button"
                disabled={unread === 0}
                onClick={markAll}
                className="rounded text-xs font-medium text-brand hover:underline disabled:text-faint disabled:no-underline"
              >
                Mark all as read
              </button>
            </div>

            <div className="max-h-[min(26rem,70vh)] overflow-y-auto">
              {error ? (
                <div className="px-4 py-6 text-center">
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                  <button type="button" onClick={loadList} className="mt-2 rounded text-xs font-medium text-brand hover:underline">
                    Try again
                  </button>
                </div>
              ) : !items ? (
                <p className="px-4 py-8 text-center text-sm text-muted" aria-busy="true">
                  Loading…
                </p>
              ) : items.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted">No notifications yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {items.map((n) => (
                    <li key={n.notification_id}>
                      <button
                        type="button"
                        onClick={() => select(n)}
                        className={cx(
                          "flex w-full gap-2.5 px-4 py-3 text-left transition-colors hover:bg-canvas",
                          !n.is_read && "bg-brand-soft/50",
                        )}
                      >
                        <span
                          className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.is_read ? "bg-transparent" : "bg-brand")}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1">
                          <span className={cx("block break-words text-sm text-ink", !n.is_read && "font-semibold")}>
                            {n.title}
                            {!n.is_read && <span className="sr-only"> (unread)</span>}
                          </span>
                          {n.content && (
                            <span className="mt-0.5 line-clamp-2 break-words text-xs leading-relaxed text-ink-soft">
                              {preview(n.content)}
                            </span>
                          )}
                          <span className="mt-1 block text-[11px] text-muted">{timeAgo(n.created_at, loadedAt)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
