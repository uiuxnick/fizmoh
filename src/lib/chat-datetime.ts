/**
 * Shared chat date & time formatting helpers used across both the main Inbox
 * and the /m PWA chat thread.
 */

function toDate(input: string | Date): Date | null {
  try {
    const d = input instanceof Date ? input : new Date(input)
    return Number.isNaN(d.getTime()) ? null : d
  } catch {
    return null
  }
}

/** Local calendar day key (`YYYY-M-D`) for inserting day separator pills. */
export function messageDayKey(input: string | Date): string {
  const d = toDate(input)
  if (!d) return ""
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** WhatsApp-style day divider label: Today, Yesterday, or "Mon, Dec 14, 2026". */
export function formatChatDateDivider(input: string | Date): string {
  const d = toDate(input)
  if (!d) return ""
  const now = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (diffDays === 0) return "Today"
  if (diffDays === 1) return "Yesterday"
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

/** Compact date + time shown inside each message bubble, e.g. "Dec 14 · 06:14 PM". */
export function formatMessageDateTime(input: string | Date): string {
  const d = toDate(input)
  if (!d) return ""
  const now = new Date()
  const sameYear = d.getFullYear() === now.getFullYear()
  const datePart = d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  })
  const timePart = d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  })
  return `${datePart} · ${timePart}`
}

/** Full timestamp with seconds for hover tooltip (`title`). */
export function formatMessageFullDateTime(input: string | Date): string {
  const d = toDate(input)
  if (!d) return ""
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

/** Live 24h WhatsApp customer-care window countdown label + urgency flag (< 2h). */
export function formatSessionCountdown(expiresAt?: string | Date | null): {
  open: boolean
  urgent: boolean
  label: string
} {
  const d = expiresAt ? toDate(expiresAt) : null
  if (!d) return { open: false, urgent: false, label: "Template required" }
  const ms = d.getTime() - Date.now()
  if (ms <= 0) return { open: false, urgent: false, label: "Template required" }
  const totalMins = Math.max(1, Math.floor(ms / 60_000))
  const hours = Math.floor(totalMins / 60)
  const mins = totalMins % 60
  const label = hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`
  return { open: true, urgent: ms < 2 * 3_600_000, label }
}
