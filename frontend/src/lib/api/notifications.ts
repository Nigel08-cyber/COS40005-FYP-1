/*
  In-app notifications for the bell in the top bar (backend/app/routers/notifications.py).
  They work for every signed-in role.
*/
import { api } from "@/lib/api/http";

export interface AppNotification {
  notification_id: number;
  type: string;
  title: string;
  content: string | null;
  related_type: string | null;
  related_id: number | null;
  is_read: boolean;
  created_at: string | null;
}

export const getNotifications = () => api<AppNotification[]>("/me/notifications?limit=30");

export const getUnreadCount = async () => (await api<{ unread: number }>("/me/notifications/unread-count")).unread;

export const markNotificationRead = (id: number) =>
  api<AppNotification>(`/me/notifications/${id}/read`, { method: "POST" });

export const markAllNotificationsRead = () => api<void>("/me/notifications/read-all", { method: "POST" });
