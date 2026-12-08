export type PwaTab = "chats" | "contacts" | "alerts" | "settings"

export interface PwaStaffProfile {
  id: string
  name: string
  email: string
  role: string
  phone: string | null
  tenantId?: string | null
  permissions?: Record<string, boolean>
  canViewPhoneNumbers?: boolean
}

export interface PwaStaffMember {
  id: string
  name: string
  role: string
  isActive: boolean
}

export interface PwaLabel {
  id: string
  name: string
  color?: string | null
}

export interface PwaConversation {
  id: string
  customerId: string
  customerPhone: string
  customerName: string | null
  assignedStaffId: string | null
  status: string
  botActive: boolean
  labels: string[] | string | null
  lastMessageAt: string
  lastMessageText: string | null
  sessionExpiresAt: string | null
  unreadCount: number
  channel: string
  snoozedUntil?: string | null
  assignedStaff?: { id: string; name: string; role: string } | null
  customer?: {
    id: string
    name: string | null
    phone: string
    loyaltyTier?: string | null
    whatsappOptIn?: boolean
  } | null
}

export interface PwaMessage {
  id: string
  direction: string
  type: string
  content: string
  caption?: string | null
  mediaUrl?: string | null
  status?: string | null
  isAiGenerated?: boolean
  createdAt: string
  interactiveData?: Record<string, unknown> | null
  sender?: { id: string; name: string } | null
}

export interface PwaCustomer {
  id: string
  name: string | null
  phone: string
  email?: string | null
  loyaltyTier: string
  totalBookings?: number
  lastContactAt?: string | null
  _count?: { orders: number; conversations: number }
}

export interface PwaNotification {
  id: string
  type: string
  title: string
  body: string
  isRead: boolean
  createdAt: string
  linkUrl?: string | null
  metadata?: Record<string, unknown> | null
}

export function parseLabelList(raw: unknown): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean)
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    if (!trimmed || trimmed === "[]") return []
    try {
      const parsed = JSON.parse(trimmed)
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [trimmed]
    } catch {
      return trimmed.includes(",") ? trimmed.split(",").map((s) => s.trim()).filter(Boolean) : [trimmed]
    }
  }
  return []
}
