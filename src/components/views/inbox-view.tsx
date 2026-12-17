"use client"

import { useEffect, useState, useRef, useMemo } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { toast } from "sonner"
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon"
import {
  Send, Bot, Search, User, Sparkles, Phone, ExternalLink,
  Check, CheckCheck, AlertCircle, Image as ImageIcon, FileText, Music, Video,
  MapPin, Clock, ShieldCheck, MoreVertical, RefreshCw, Paperclip, Smile,
  Facebook, Instagram, MessagesSquare, Lock, X, CheckCircle2,
  Languages, Mic, Copy, CornerDownLeft, CheckSquare, Square, Tag, ArrowLeft, Info,
  Eye, EyeOff, Layers, Users,
} from "lucide-react"
import { timeAgo } from "@/lib/helpers"
import {
  formatChatDateDivider,
  formatMessageDateTime,
  formatMessageFullDateTime,
  formatSessionCountdown,
  messageDayKey,
} from "@/lib/chat-datetime"
import { useApp } from "@/lib/store"
import { useRealtime } from "@/lib/use-realtime"
import { LabelPicker, AssignPicker, CannedPicker, SnoozePicker, labelClass, parseLabels, AVAILABLE_LABELS } from "@/components/views/conversation-tools"
import { LabelManagerDialog } from "@/components/labels/label-manager-dialog"
import { TemplatePicker } from "@/components/views/template-picker"
import { CatalogPicker } from "@/components/views/catalog-picker"
import { ConversationDetails } from "@/components/views/conversation-details"
import { ChatTrainingModal } from "@/components/views/chat-training-modal"
import {
  ComposerAttachments, VoiceRecorder, AiVoiceReplyButton, AttachmentChip, MessageMedia, type Attachment,
} from "@/components/views/composer-tools"
import { maskPhoneNumber, hasPermission } from "@/lib/permissions"
import WhatsAppGroupsView from "@/components/views/whatsapp-groups-view"

interface Conversation {
  id: string
  customerPhone: string
  customerName: string | null
  status: string
  botActive: boolean
  automationPaused?: boolean
  labels?: any
  lastMessageAt: string | null
  lastMessageText: string | null
  unreadCount: number
  intent: string | null
  sentiment: string | null
  assignedStaffId?: string | null
  channel?: string
  customer: {
    id?: string
    name: string | null
    email?: string | null
    loyaltyTier: string
    totalBookings: number
    totalSpent: number
    tags?: any
    customFields?: any
    preferredLang?: string
    whatsappOptIn?: boolean
  } | null
}

/** One small icon per channel — used on the avatar badge, the chat header, and the filter chips. */
function ChannelIcon({ channel, className }: { channel?: string; className?: string }) {
  if (channel === "all") return <Layers className={className} />
  if (channel === "GROUPS") return <Users className={className} />
  if (channel === "FACEBOOK") return <Facebook className={className} />
  if (channel === "INSTAGRAM") return <Instagram className={className} />
  if (channel === "LIVE_CHAT" || channel === "WEBSITE") return <MessagesSquare className={className} />
  return <WhatsAppIcon className={className} />
}

function channelLabel(channel?: string): string {
  if (channel === "FACEBOOK") return "Messenger"
  if (channel === "INSTAGRAM") return "Instagram"
  if (channel === "LIVE_CHAT" || channel === "WEBSITE") return "Web Live Chat"
  return "WhatsApp"
}

function formatPhoneDisplay(phone: string): string {
  const digits = (phone || "").replace(/[^0-9]/g, "")
  if (digits.startsWith("968") && digits.length === 11) {
    return `+968 ${digits.slice(3, 7)} ${digits.slice(7)}`
  }
  if (digits.startsWith("1") && digits.length === 11) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`
  }
  if (digits.startsWith("44") && digits.length >= 11) {
    return `+44 ${digits.slice(2, 6)} ${digits.slice(6)}`
  }
  return digits ? `+${digits}` : phone
}

/** A conversation's "display phone" is a synthetic social:facebook:<psid> placeholder for non-WhatsApp channels — never shown as if it were a real number. */
function displayIdentity(c: Conversation, canView = true): string {
  if (c.customerName && c.customerName !== "Unknown") return c.customerName
  if (c.channel === "LIVE_CHAT" || c.channel === "WEBSITE") return "Website Visitor"
  if (c.channel && c.channel !== "WHATSAPP") return "A customer"
  return canView ? formatPhoneDisplay(c.customerPhone) : maskPhoneNumber(c.customerPhone, false)
}

function avatarInitial(nameOrPhone: string): string {
  const clean = (nameOrPhone || "").replace(/^[+]/, "").trim()
  return (clean[0] || "#").toUpperCase()
}

interface Message {
  id: string
  direction: string
  type: string
  content: string
  isAiGenerated: boolean
  createdAt: string
  status?: string | null
  mediaUrl?: string | null
  templateName?: string | null
  interactiveData?: any
  caption?: string | null
  aiSuggestions?: string[] | null
}

function FormattedMessageText({ text, isOutgoing }: { text: string; isOutgoing?: boolean }) {
  if (!text) return null

  // WhatsApp markdown formatting inside regular segments
  const renderFormattedInline = (str: string, keyPrefix: string) => {
    // URL matching
    const urlRegex = /(https?:\/\/[^\s]+)/g
    const chunks = str.split(urlRegex)
    return chunks.map((chunk, ci) => {
      if (chunk.match(/^https?:\/\//i)) {
        return (
          <a
            key={`${keyPrefix}-u-${ci}`}
            href={chunk}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline font-semibold hover:opacity-80 break-all inline-flex items-center gap-0.5 ${
              isOutgoing ? "text-emerald-100 hover:text-white" : "text-emerald-700 hover:text-emerald-900"
            }`}
            onClick={e => e.stopPropagation()}
          >
            {chunk}
            <ExternalLink className="h-3 w-3 inline shrink-0" />
          </a>
        )
      }

      // Parse WhatsApp formatting: *bold*, _italic_, ~strikethrough~
      const formatRegex = /(\*[^*]+\*|_[^_]+_|~[^~]+~)/g
      const subParts = chunk.split(formatRegex)
      return subParts.map((sub, si) => {
        if (sub.startsWith("*") && sub.endsWith("*") && sub.length > 2) {
          return <strong key={`${keyPrefix}-b-${ci}-${si}`} className="font-bold">{sub.slice(1, -1)}</strong>
        }
        if (sub.startsWith("_") && sub.endsWith("_") && sub.length > 2) {
          return <em key={`${keyPrefix}-i-${ci}-${si}`} className="italic">{sub.slice(1, -1)}</em>
        }
        if (sub.startsWith("~") && sub.endsWith("~") && sub.length > 2) {
          return <del key={`${keyPrefix}-d-${ci}-${si}`} className="line-through opacity-80">{sub.slice(1, -1)}</del>
        }
        return sub
      })
    })
  }

  // Handle triple-backtick code blocks
  const codeBlockRegex = /```([\s\S]*?)```/g
  const parts = text.split(codeBlockRegex)
  if (parts.length === 1) {
    return <>{renderFormattedInline(text, "root")}</>
  }

  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 1) {
          return (
            <pre key={i} className={`p-1.5 rounded font-mono text-[11px] my-1 overflow-x-auto whitespace-pre-wrap ${
              isOutgoing ? "bg-emerald-950/70 text-emerald-100" : "bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200"
            }`}>
              {part}
            </pre>
          )
        }
        return <span key={i}>{renderFormattedInline(part, `block-${i}`)}</span>
      })}
    </>
  )
}

/** Authentic WhatsApp Outgoing Bubble Preview before sending */
function WhatsAppComposerPreview({
  text,
  attachment,
  onSend,
  onClose,
  customerName,
  customerPhone,
}: {
  text: string
  attachment: Attachment | null
  onSend: () => void
  onClose: () => void
  customerName?: string | null
  customerPhone?: string
}) {
  const charCount = text.length
  const quickButtonMatches = useMemo(() => {
    const lines = text.split("\n").map(l => l.trim()).filter(Boolean)
    const buttonList: string[] = []
    for (const line of lines) {
      const btnMatch = line.match(/^\[(.*?)\]$/)
      if (btnMatch && btnMatch[1]) {
        buttonList.push(btnMatch[1].trim())
      }
    }
    return buttonList
  }, [text])

  const currentTime = useMemo(() => {
    return new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  }, [])

  return (
    <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 overflow-hidden shadow-md animate-in fade-in-50 duration-200">
      {/* WhatsApp Preview Bar */}
      <div className="px-3 py-2 bg-stone-100 dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700/80 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-full bg-emerald-600 flex items-center justify-center text-white shadow-2xs">
            <WhatsAppIcon className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <span>WhatsApp Message Preview</span>
              <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-100/70 dark:bg-emerald-950/60 px-1.5 py-0.2 rounded-full">
                Interactive Bubble
              </span>
            </div>
            <div className="text-[10px] text-stone-500 font-mono">
              To: {customerName || (customerPhone ? formatPhoneDisplay(customerPhone) : "Customer")}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-stone-400 font-mono">
            {charCount} chars {attachment ? "· 1 media" : ""}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            onClick={onClose}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* WhatsApp Wallpaper Canvas */}
      <div className="p-3 sm:p-4 bg-[#e5ddd5]/60 dark:bg-[#0c1317] bg-[radial-gradient(#0000000a_1px,transparent_1px)] dark:bg-[radial-gradient(#ffffff0a_1px,transparent_1px)] [background-size:16px_16px]">
        {/* Outgoing Bubble */}
        <div className="ms-auto max-w-[92%] sm:max-w-[78%]">
          <div className="bg-[#d9fdd3] dark:bg-[#005c4b] text-stone-900 dark:text-stone-100 rounded-2xl rounded-tr-xs p-3 shadow-xs border border-emerald-300/40 dark:border-emerald-600/40 space-y-2">
            {/* Attachment Preview inside bubble */}
            {attachment && (
              <div className="rounded-xl overflow-hidden bg-black/5 dark:bg-black/20">
                {attachment.kind === "media" && attachment.preview && (
                  <img src={attachment.preview} alt="Attachment" className="max-h-52 w-full object-cover rounded-lg" />
                )}
                {attachment.kind === "media" && attachment.type === "audio" && (
                  <div className="p-2">
                    <MessageMedia url={attachment.url} type="audio" outgoing={true} />
                  </div>
                )}
                {attachment.kind === "location" && (
                  <div className="p-2 flex items-center gap-2 bg-emerald-800/10 rounded-lg">
                    <MapPin className="h-4 w-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                    <span className="text-xs font-semibold truncate">
                      {attachment.name || "Pinned Location"} ({attachment.latitude}, {attachment.longitude})
                    </span>
                  </div>
                )}
                {attachment.kind === "media" && attachment.type !== "audio" && !attachment.preview && (
                  <div className="p-2 flex items-center gap-2 bg-emerald-800/10 rounded-lg text-xs font-semibold">
                    <FileText className="h-4 w-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                    <span className="truncate">{attachment.filename || "Attached document"}</span>
                  </div>
                )}
              </div>
            )}

            {/* Bubble Message Text */}
            {text.trim() ? (
              <div className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                <FormattedMessageText text={text} isOutgoing={true} />
              </div>
            ) : attachment ? null : (
              <div className="text-xs italic text-stone-400">
                (Type a reply below to preview how it will appear to customer…)
              </div>
            )}

            {/* Simulated Interactive Quick Reply Buttons */}
            {quickButtonMatches.length > 0 && (
              <div className="pt-1.5 space-y-1.5 border-t border-emerald-900/10 dark:border-emerald-100/10">
                {quickButtonMatches.map((btn, idx) => (
                  <div
                    key={idx}
                    className="w-full text-center py-1.5 px-3 rounded-lg bg-white/90 dark:bg-emerald-950/70 border border-emerald-300/60 dark:border-emerald-600/50 text-xs font-bold text-emerald-800 dark:text-emerald-200 shadow-2xs"
                  >
                    {btn}
                  </div>
                ))}
              </div>
            )}

            {/* WhatsApp Timestamp & Blue Read Checkmark */}
            <div className="flex items-center justify-end gap-1 text-[10px] text-stone-500 dark:text-emerald-200/80 font-mono mt-1 select-none">
              <span>{currentTime}</span>
              <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
            </div>
          </div>
        </div>
      </div>

      {/* Preview Footer Direct Actions */}
      <div className="px-3 py-2 bg-white dark:bg-stone-900 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between">
        <span className="text-[11px] text-stone-500">
          Looks good? Send directly or continue editing below.
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-7 text-xs text-stone-600 hover:text-stone-900 font-medium"
          >
            Close Preview
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onSend}
            disabled={!text.trim() && !attachment}
            className="h-7 px-3 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-2xs gap-1.5"
          >
            <Send className="h-3 w-3" />
            <span>Send Now</span>
          </Button>
        </div>
      </div>
    </div>
  )
}

/** The webhook stores these when media arrives with no caption. */
function previewText(text: string | null) {
  if (!text) return "No messages"
  const clean = text.trim().toLowerCase()
  if (clean === "[image]" || clean.includes("media_placeholder")) return "📷 Photo"
  if (clean === "[audio]" || clean === "[voice]") return "🎤 Voice note"
  if (clean === "[video]") return "🎬 Video"
  if (clean === "[document]") return "📄 Document"
  if (clean === "[sticker]") return "✨ Sticker"
  if (clean === "[location]") return "📍 Location"
  if (clean === "[unsupported]") return "ℹ️ Unsupported format"
  if (clean === "[errors]") return "⚠️ System notice"
  if (clean.startsWith("[reaction")) return "👍 Reaction"
  if (clean.startsWith("[contact")) return "👤 Contact"
  return text
}

function isMediaPlaceholder(text: string) {
  const clean = text.trim().toLowerCase()
  return (
    clean === "[image]" ||
    clean === "[audio]" ||
    clean === "[video]" ||
    clean === "[document]" ||
    clean === "[sticker]" ||
    clean === "[location]" ||
    clean === "[voice]" ||
    clean === "[unsupported]" ||
    clean === "[errors]" ||
    clean.startsWith("[reaction") ||
    clean.startsWith("[contact") ||
    clean.includes("media_placeholder")
  )
}

export default function InboxView() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const messageLoadSequence = useRef(0)
  const inboxLoadSequence = useRef(0)
  const [text, setText] = useState("")
  const [loading, setLoading] = useState(true)
  const [botTyping, setBotTyping] = useState(false)
  const { currentStaffId, staffUser } = useApp()
  const canViewPhoneNumbers = staffUser?.canViewPhoneNumbers ?? hasPermission(staffUser, "view_phone_numbers")
  const scrollRef = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState("all")
  const [channelFilter, setChannelFilter] = useState("all")
  const [labelFilter, setLabelFilter] = useState("all")
  const [search, setSearch] = useState("")
  const [showPreview, setShowPreview] = useState(false)
  const [typingMap, setTypingMap] = useState<Record<string, { who: "bot" | "customer"; expiresAt: number }>>({})

  const allInboxLabels = useMemo(() => {
    const fromConvos = conversations.flatMap(c => {
      const convLabels = parseLabels(c.labels)
      const custTags = parseLabels(c.customer?.tags)
      return [...convLabels, ...custTags]
    })
    return Array.from(new Set([...AVAILABLE_LABELS, ...fromConvos])).filter(Boolean).sort()
  }, [conversations])
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [session, setSession] = useState<{ open: boolean; expiresAt: string | null; hoursLeft: number } | null>(null)
  const [assistantName, setAssistantName] = useState("AI")
  const [notes, setNotes] = useState<any[]>([])
  const [composerMode, setComposerMode] = useState<"reply" | "note">("reply")
  const [noteSending, setNoteSending] = useState(false)
  const [aiDrafting, setAiDrafting] = useState(false)
  const [cannedList, setCannedList] = useState<{ id: string; title: string; content: string; category?: string | null; shortcut?: string | null }[]>([])
  const [slashActiveIdx, setSlashActiveIdx] = useState(0)
  const [rephrasing, setRephrasing] = useState(false)
  const [showRephraseMenu, setShowRephraseMenu] = useState(false)
  const [transcribingId, setTranscribingId] = useState<string | null>(null)
  const [transcripts, setTranscripts] = useState<Record<string, string>>({})
  const [translatingId, setTranslatingId] = useState<string | null>(null)
  const [translations, setTranslations] = useState<Record<string, { text: string; lang: string }>>({})
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedConvos, setSelectedConvos] = useState<Set<string>>(new Set())
  const [bulkActionBusy, setBulkActionBusy] = useState(false)
  const [manageLabelsOpen, setManageLabelsOpen] = useState(false)
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false)


  const loadConvos = async () => {
    const sequence = ++inboxLoadSequence.current
    try {
      const response = await fetch("/api/conversations")
      if (sequence !== inboxLoadSequence.current) return
      if (response.status === 401 || response.status === 403) {
        setConversations([])
        setSelectedId(null)
        setMessages([])
        setNotes([])
        setSession(null)
        return
      }
      if (!response.ok) return
      const data = await response.json()
      if (sequence === inboxLoadSequence.current && Array.isArray(data.conversations)) {
        setConversations(data.conversations)
      }
    } catch {
      // A temporary connection failure must not clear the cached inbox.
    } finally {
      if (sequence === inboxLoadSequence.current) setLoading(false)
    }
  }

  useEffect(() => {
    loadConvos()
    fetch("/api/canned-responses")
      .then(r => r.json())
      .then(d => setCannedList(d.responses || d.cannedResponses || []))
      .catch(() => {})
    fetch("/api/settings")
      .then(r => r.json())
      .then(d => {
        const name = String(d?.settings?.assistant_name ?? "").trim()
        if (name) setAssistantName(name)
      })
      .catch(() => {})
    const i = setInterval(loadConvos, 60000)
    return () => clearInterval(i)
  }, [])

  const loadMessages = async (id: string) => {
    const sequence = ++messageLoadSequence.current
    try {
      const res = await fetch(`/api/conversations/${id}/messages`)
      if (sequence !== messageLoadSequence.current || selectedIdRef.current !== id) return
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        setSelectedId(null)
        setMessages([])
        setNotes([])
        setSession(null)
        return
      }
      if (!res.ok) return
      const data = await res.json()
      if (sequence !== messageLoadSequence.current || selectedIdRef.current !== id) return
      if (!Array.isArray(data.conversation?.messages)) return
      setMessages(data.conversation.messages)
      setNotes(data.conversation.notes || [])
      setSession(data.session ?? null)
    } catch {
      // Keep the visible history while offline; the next ready frame retries.
    }
  }

  const addInternalNote = async () => {
    if (!selectedId || !text.trim()) return
    setNoteSending(true)
    try {
      const res = await fetch(`/api/conversations/${selectedId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Could not add internal note")
        return
      }
      toast.success("Private staff note saved")
      setText("")
      loadMessages(selectedId)
    } catch {
      toast.error("Failed to add internal note")
    } finally {
      setNoteSending(false)
    }
  }

  const handleAiSuggestReply = async () => {
    if (!selectedId || messages.length === 0) return
    setAiDrafting(true)
    try {
      const recent = messages.slice(-6).map(m => ({
        role: m.direction === "INBOUND" ? "user" : "assistant",
        content: m.content || m.caption || "",
      }))
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            ...recent,
            {
              role: "user",
              content: "Draft a concise, courteous, helpful reply for the customer in the same language they spoke (Arabic or English). Return ONLY the message text without quotes or explanations.",
            },
          ],
        }),
      })
      const data = await res.json()
      if (data.response) {
        setText(data.response.trim())
        toast.success("AI suggested reply drafted!")
      } else {
        toast.error("Could not generate suggestion")
      }
    } catch {
      toast.error("AI service temporarily unavailable")
    } finally {
      setAiDrafting(false)
    }
  }

  const handleRephrase = async (tone: "professional" | "friendly" | "concise" | "translate_ar" | "translate_en") => {
    if (!text.trim()) {
      toast.info("Please type a message first to rephrase")
      return
    }
    setRephrasing(true)
    setShowRephraseMenu(false)
    try {
      const res = await fetch("/api/ai/rephrase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, tone }),
      })
      const data = await res.json()
      if (data.rephrased) {
        setText(data.rephrased)
        const toneLabels: Record<string, string> = {
          professional: "Polite & Professional",
          friendly: "Warm & Friendly",
          concise: "Short & Punchy",
          translate_ar: "Arabic (العربية)",
          translate_en: "English",
        }
        toast.success(`Rewritten as ${toneLabels[tone] || tone}`)
      } else {
        toast.error("Could not rephrase message")
      }
    } catch {
      toast.error("AI service temporarily unavailable")
    } finally {
      setRephrasing(false)
    }
  }

  const handleTranscribe = async (messageId: string) => {
    setTranscribingId(messageId)
    try {
      const res = await fetch("/api/ai/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId }),
      })
      const data = await res.json()
      if (data.success && data.text) {
        setTranscripts(prev => ({ ...prev, [messageId]: data.text }))
        setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, caption: `Transcript: ${data.text}` } : m)))
        toast.success("Voice note transcribed successfully")
      } else {
        toast.error(data.error || "Could not transcribe audio")
      }
    } catch {
      toast.error("Audio transcription service unavailable")
    } finally {
      setTranscribingId(null)
    }
  }

  const handleTranslate = async (messageId: string, msgText: string) => {
    if (translations[messageId]) {
      setTranslations(prev => {
        const next = { ...prev }
        delete next[messageId]
        return next
      })
      return
    }
    setTranslatingId(messageId)
    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: msgText }),
      })
      const data = await res.json()
      if (data.success && data.translatedText) {
        setTranslations(prev => ({
          ...prev,
          [messageId]: { text: data.translatedText, lang: data.targetLang || "en" },
        }))
        toast.success(`Translated to ${data.targetLang?.toUpperCase() || "English"}`)
      } else {
        toast.error(data.error || "Translation failed")
      }
    } catch {
      toast.error("Translation service temporarily unavailable")
    } finally {
      setTranslatingId(null)
    }
  }

  const handleBulkAction = async (action: string, payload?: any) => {
    if (selectedConvos.size === 0) return
    setBulkActionBusy(true)
    try {
      const res = await fetch("/api/conversations/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationIds: Array.from(selectedConvos),
          action,
          ...payload,
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(`Updated ${data.count} conversations`)
        setSelectedConvos(new Set())
        setSelectionMode(false)
        loadConvos()
      } else {
        toast.error(data.error || "Bulk update failed")
      }
    } catch {
      toast.error("Bulk update failed")
    } finally {
      setBulkActionBusy(false)
    }
  }

  useEffect(() => {
    setMessages([])
    setNotes([])
    setSession(null)
    if (selectedId) void loadMessages(selectedId)
  }, [selectedId])

  const { focus, setFocus } = useApp()
  useEffect(() => {
    if (focus?.kind !== "conversation") return
    setSelectedId(focus.id)
    setFocus(null)
  }, [focus, setFocus])

  useRealtime(event => {
    if (event.type === "typing") {
      setTypingMap(prev => ({
        ...prev,
        [event.conversationId]: {
          who: event.who,
          expiresAt: Date.now() + 15000,
        },
      }))
      if (event.conversationId === selectedId) {
        if (event.who === "bot") {
          setBotTyping(true)
          window.setTimeout(() => setBotTyping(false), 20000)
        }
      }
      return
    }
    if (event.type === "message") {
      setBotTyping(false)
      setTypingMap(prev => {
        if (!prev[event.conversationId]) return prev
        const next = { ...prev }
        delete next[event.conversationId]
        return next
      })
    }

    loadConvos()
    if ("conversationId" in event && event.conversationId === selectedId) void loadMessages(selectedId)
  }, true, () => {
    loadConvos()
    if (selectedId) void loadMessages(selectedId)
  })

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages, botTyping])

  const openConversation = (conversation: Conversation) => {
    setSelectedId(conversation.id)
    if (conversation.unreadCount > 0) {
      setConversations(prev => prev.map(c => (c.id === conversation.id ? { ...c, unreadCount: 0 } : c)))
    }
  }

  const send = async (content: string, direction: string) => {
    if (!selectedId) return
    if (!content.trim() && !(direction === "OUTBOUND" && attachment)) return

    const body: any = { content, direction, senderId: direction === "OUTBOUND" ? currentStaffId : undefined }
    if (direction === "OUTBOUND" && attachment) {
      if (attachment.kind === "location") {
        body.location = { latitude: attachment.latitude, longitude: attachment.longitude, name: attachment.name }
        body.type = "LOCATION"
      } else {
        body.type = attachment.type
        body.mediaUrl = attachment.url
        body.filename = attachment.filename
      }
    }
    const res = await fetch(`/api/conversations/${selectedId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (selectedIdRef.current !== selectedId) {
      void loadConvos()
      return
    }
    if (data.message) {
      // A history request started before the send must not remove this reply.
      messageLoadSequence.current++
      setMessages(prev => prev.some(message => message.id === data.message.id) ? prev : [...prev, data.message])
    }
    if (data.delivered === false) toast.error(data.error || "WhatsApp did not accept the message")
    if (data.aiResponse) {
      setBotTyping(true)
      setTimeout(() => {
        if (selectedIdRef.current !== selectedId) return
        messageLoadSequence.current++
        setMessages(prev => prev.some(message => message.id === data.aiResponse.id) ? prev : [...prev, data.aiResponse])
        setBotTyping(false)
      }, 500)
    }
    setText(current => current === content ? "" : current)
    setAttachment(current => current === attachment ? null : current)
    loadConvos()
  }

  const query = search.trim().toLowerCase()
  const filtered = conversations.filter(c => {
    const statusMatch =
      filter === "all" ||
      (filter === "my_chats" && currentStaffId && c.assignedStaffId === currentStaffId) ||
      (filter === "unassigned" && !c.assignedStaffId) ||
      (filter === "bot" && c.botActive) ||
      (filter === "unread" && c.unreadCount > 0) ||
      c.status === filter

    if (!statusMatch) return false

    if (channelFilter !== "all" && (c.channel || "WHATSAPP") !== channelFilter) return false

    const convLabels = parseLabels(c.labels)
    const custTags = parseLabels(c.customer?.tags)
    const combinedLabels = Array.from(new Set([...convLabels, ...custTags]))

    if (labelFilter !== "all") {
      const matchLabel = combinedLabels.some(l => l.toLowerCase() === labelFilter.toLowerCase())
      if (!matchLabel) return false
    }

    if (query) {
      const matchIdentity = (c.customerName || "").toLowerCase().includes(query)
      const matchPhone = (c.customerPhone || "").includes(query)
      const matchMsg = (c.lastMessageText || "").toLowerCase().includes(query)
      const matchTag = combinedLabels.some(l => l.toLowerCase().includes(query))
      if (!matchIdentity && !matchPhone && !matchMsg && !matchTag) return false
    }

    return true
  })
  const selected = conversations.find(c => c.id === selectedId)

  const isSlash = text.startsWith("/")
  const slashQuery = isSlash ? text.slice(1).toLowerCase().trim() : ""
  const filteredCanned = isSlash
    ? cannedList.filter(
        c =>
          !slashQuery ||
          c.title.toLowerCase().includes(slashQuery) ||
          (c.shortcut && c.shortcut.toLowerCase().includes(slashQuery)) ||
          c.content.toLowerCase().includes(slashQuery) ||
          (c.category && c.category.toLowerCase().includes(slashQuery))
      )
    : []

  const timelineItems = useMemo(() => {
    const messageItems = messages.map(m => ({ ...m, _itemType: "message" as const }))
    const noteItems = (notes || []).map(n => ({ ...n, _itemType: "note" as const }))
    return [...messageItems, ...noteItems].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )
  }, [messages, notes])

  return (
    <div className="flex h-full w-full overflow-hidden bg-stone-100/50">
      {/* ── Left Conversation List (Fixed header, scrollable contact numbers) ── */}
      <div className={`w-full md:w-84 lg:w-96 border-r border-stone-200/90 bg-white flex flex-col h-full overflow-hidden shrink-0 ${
        selected ? "hidden md:flex" : "flex"
      }`}>
        {/* Header & Search */}
        <div data-tour="inbox-filter-chips" className="p-3.5 border-b border-stone-200/80 bg-stone-50/50 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-stone-900 flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg flex items-center justify-center">
                <MessagesSquare className="h-5 w-5 text-emerald-600" />
              </div>
              <span>Inbox</span>
            </h2>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectionMode(!selectionMode)
                  if (selectionMode) setSelectedConvos(new Set())
                }}
                className={`h-6 px-2 text-[11px] font-semibold rounded-lg ${
                  selectionMode ? "bg-emerald-100 text-emerald-800" : "text-stone-500 hover:text-stone-800"
                }`}
              >
                {selectionMode ? "Cancel" : "Select"}
              </Button>
              <span className="text-[11px] font-bold text-stone-500 bg-stone-200/60 px-2 py-0.5 rounded-full font-mono">
                {filtered.length} chats
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              <Input
                placeholder="Search name, phone, tag, or message..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 pr-8 h-8.5 text-xs bg-white border-stone-200 rounded-xl shadow-2xs focus-visible:ring-emerald-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-0.5 rounded-full"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <select
                value={labelFilter}
                onChange={e => {
                  if (e.target.value === "__manage__") {
                    setManageLabelsOpen(true)
                  } else {
                    setLabelFilter(e.target.value)
                  }
                }}
                className="text-xs border border-stone-200 rounded-xl px-2.5 py-1 bg-white font-medium text-stone-700 h-8.5 max-w-[130px] truncate shadow-2xs"
              >
                <option value="all">All Labels</option>
                {allInboxLabels.map(l => (
                  <option key={l} value={l}>{l}</option>
                ))}
                <option value="__manage__">⚙️ Manage Labels...</option>
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setManageLabelsOpen(true)}
                className="h-8.5 px-2.5 text-xs text-stone-700 hover:text-stone-900 border-stone-200 bg-white hover:bg-stone-50 shadow-2xs font-semibold rounded-xl flex items-center gap-1.5"
                title="Manage workspace labels (create, modify, delete)"
              >
                <Tag className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Manage Labels</span>
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pb-0.5">
            {[
              ["all", "All channels"],
              ["WHATSAPP", "WhatsApp"],
              ["FACEBOOK", "Messenger"],
              ["INSTAGRAM", "Instagram"],
              ["LIVE_CHAT", "Live Web Chat"],
              ["GROUPS", "Groups"],
            ].map(([f, l]) => (
              <button
                key={f}
                type="button"
                title={l}
                aria-label={l}
                onClick={() => setChannelFilter(f)}
                className={`flex-1 h-8 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                  channelFilter === f
                    ? "bg-stone-900 text-white shadow-xs"
                    : "bg-stone-100/90 text-stone-600 hover:bg-stone-200/70"
                }`}
              >
                <ChannelIcon channel={f} className="h-4 w-4" />
              </button>
            ))}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {[
              ["all", "All"],
              ["unread", "Unread"],
              ["OPEN", "Open"],
              ["my_chats", "Assigned to Me"],
              ["unassigned", "Unassigned"],
              ["RESOLVED", "Resolved"],
              ["SNOOZED", "Snoozed ⏰"],
              ["bot", "Bot Active"],
              ["PENDING", "Pending"],
            ].map(([f, l]) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  filter === f
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-stone-100/90 text-stone-600 hover:bg-stone-200/70"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Conversation List */}
        <div data-tour="inbox-list" className="flex-1 min-h-0 overflow-y-auto">
          {loading ? (
            <div className="p-3 space-y-2.5">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center px-4">
              <MessagesSquare className="h-10 w-10 mx-auto mb-2 opacity-40 text-stone-400" />
              <p className="text-sm font-semibold text-stone-700">No conversations found</p>
              <p className="text-xs text-stone-400 mt-0.5">Incoming WhatsApp, Messenger and Instagram messages will appear here</p>
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {filtered.map(c => {
                const labels = Array.from(new Set([...parseLabels(c.labels), ...parseLabels(c.customer?.tags)])).filter(Boolean)
                const isSelected = selectedId === c.id
                const isChecked = selectedConvos.has(c.id)
                const isSnoozed = c.status === "SNOOZED"
                const isTyping = typingMap[c.id] && typingMap[c.id].expiresAt > Date.now()
                return (
                  <div
                    key={c.id}
                    className={`w-full p-3.5 transition-colors relative flex items-start gap-2.5 hover:bg-stone-50/90 ${
                      isSelected ? "bg-emerald-50/80 border-r-3 border-emerald-600" : ""
                    }`}
                  >
                    {selectionMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedConvos(prev => {
                            const next = new Set(prev)
                            if (next.has(c.id)) next.delete(c.id)
                            else next.add(c.id)
                            return next
                          })
                        }}
                        className="mt-2.5 shrink-0 text-stone-400 hover:text-emerald-600 cursor-pointer"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-4.5 w-4.5 text-emerald-600" />
                        ) : (
                          <Square className="h-4.5 w-4.5 text-stone-300" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (selectionMode) {
                          setSelectedConvos(prev => {
                            const next = new Set(prev)
                            if (next.has(c.id)) next.delete(c.id)
                            else next.add(c.id)
                            return next
                          })
                        } else {
                          openConversation(c)
                        }
                      }}
                      className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer"
                    >
                      <div className="relative shrink-0 mt-0.5">
                        <Avatar className="h-11 w-11 rounded-2xl border border-stone-200/70 shadow-2xs">
                          <AvatarFallback className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-sm">
                            {avatarInitial(displayIdentity(c, canViewPhoneNumbers))}
                          </AvatarFallback>
                        </Avatar>
                        <div
                          className="absolute -top-1 -left-1 h-4.5 w-4.5 rounded-full bg-white border border-stone-200 flex items-center justify-center shadow-xs"
                          title={channelLabel(c.channel)}
                        >
                          <ChannelIcon channel={c.channel} className="h-2.5 w-2.5" />
                        </div>
                        {c.botActive && (
                          <div
                            className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center shadow-xs"
                            title="Bot Automation Active"
                          >
                            <Bot className="h-2.5 w-2.5 text-white" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className={`text-xs font-bold truncate ${isSelected ? "text-emerald-950" : "text-stone-900"}`}>
                            {displayIdentity(c, canViewPhoneNumbers)}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSnoozed && (
                              <span className="text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded border border-amber-300">
                                ⏰ Snoozed
                              </span>
                            )}
                            {c.lastMessageAt && (
                              <span className="text-[10px] font-medium text-stone-400 font-mono">
                                {timeAgo(c.lastMessageAt)}
                              </span>
                            )}
                          </div>
                        </div>

                        {isTyping ? (
                          <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 animate-pulse">
                            <span className="flex gap-0.5 items-center">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "0ms" }} />
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "300ms" }} />
                            </span>
                            <span>{typingMap[c.id].who === "customer" ? "Typing…" : "AI typing…"}</span>
                          </div>
                        ) : (
                          <p className="text-xs text-stone-500 truncate leading-relaxed">
                            {previewText(c.lastMessageText)}
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-1 mt-1.5">
                          <div className="flex items-center gap-1 overflow-hidden">
                            {labels.slice(0, 2).map((l: string) => (
                              <Badge key={l} className={`text-[9px] font-semibold h-4 px-1.5 rounded ${labelClass(l)}`}>
                                {l}
                              </Badge>
                            ))}
                          </div>
                          {c.unreadCount > 0 && (
                            <Badge className="bg-emerald-600 text-white text-[10px] font-black h-4.5 min-w-4.5 px-1.5 rounded-full shadow-xs">
                              {c.unreadCount}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Floating Bulk Actions Bar */}
        {selectedConvos.size > 0 && (
          <div className="p-3 bg-stone-900 text-white border-t border-stone-800 flex items-center justify-between gap-2 text-xs shadow-xl shrink-0 z-20">
            <div className="flex items-center gap-2">
              <span className="font-bold text-emerald-400">{selectedConvos.size} selected</span>
              <button
                type="button"
                onClick={() => {
                  if (selectedConvos.size === filtered.length) setSelectedConvos(new Set())
                  else setSelectedConvos(new Set(filtered.map(c => c.id)))
                }}
                className="text-[11px] text-stone-400 hover:text-white underline cursor-pointer"
              >
                {selectedConvos.size === filtered.length ? "Deselect All" : "Select All"}
              </button>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                size="sm"
                disabled={bulkActionBusy}
                onClick={() => handleBulkAction("resolve")}
                className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                Resolve
              </Button>
              <Button
                size="sm"
                disabled={bulkActionBusy}
                variant="secondary"
                onClick={() => handleBulkAction("open")}
                className="h-7 px-2.5 text-xs font-semibold"
              >
                Open
              </Button>
              <select
                onChange={e => {
                  if (e.target.value) {
                    handleBulkAction("add_label", { label: e.target.value })
                    e.target.value = ""
                  }
                }}
                className="h-7 text-xs bg-stone-800 text-white border border-stone-700 rounded px-2"
                defaultValue=""
              >
                <option value="" disabled>+ Add Label...</option>
                {allInboxLabels.map(l => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setSelectedConvos(new Set())
                  setSelectionMode(false)
                }}
                className="p-1 hover:text-rose-400 text-stone-400 ml-1 cursor-pointer"
                title="Cancel selection"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Center Chat Pane (Screen stays stuck, messages scroll) ── */}
      <div className={`${
        selected || channelFilter === "GROUPS" ? "flex" : "hidden md:flex"
      } flex-1 flex-col h-full min-w-0 overflow-hidden bg-white`}>
        {channelFilter === "GROUPS" ? (
          <WhatsAppGroupsView embedded />
        ) : !selected ? (
          <div className="flex-1 flex items-center justify-center bg-stone-50/50 p-6">
            <div className="text-center max-w-sm">
              <div className="h-16 w-16 rounded-3xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-emerald-500/10">
                <WhatsAppIcon className="h-10 w-10" />
              </div>
              <h3 className="text-base font-bold text-stone-900">Select a Conversation</h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Choose a customer from the left sidebar to view messages, send replies, or assign human operators.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Chat Top Header */}
            <div className="px-3 sm:px-5 py-3 border-b border-stone-200/80 bg-white flex items-center justify-between shadow-2xs z-10 shrink-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                {/* Back button for mobile viewports */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden h-8 w-8 rounded-lg shrink-0 text-stone-600 hover:text-stone-900 hover:bg-stone-100"
                  onClick={() => setSelectedId(null)}
                  title="Back to conversation list"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>

                <div className="relative shrink-0">
                  <Avatar className="h-9 w-9 sm:h-10 sm:w-10 rounded-2xl border border-stone-200 shadow-2xs">
                    <AvatarFallback className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-sm">
                      {avatarInitial(displayIdentity(selected, canViewPhoneNumbers))}
                    </AvatarFallback>
                  </Avatar>
                  <div
                    className="absolute -top-1 -left-1 h-4.5 w-4.5 rounded-full bg-white border border-stone-200 flex items-center justify-center shadow-xs"
                    title={channelLabel(selected.channel)}
                  >
                    <ChannelIcon channel={selected.channel} className="h-2.5 w-2.5" />
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-stone-900 leading-tight">
                      {displayIdentity(selected, canViewPhoneNumbers)}
                    </span>
                    <Badge variant="outline" className="text-[9px] font-bold px-1.5 py-0">{channelLabel(selected.channel)}</Badge>
                    {selected.customer?.loyaltyTier && (
                      <Badge variant="outline" className="text-[9px] font-bold px-1.5 py-0 bg-emerald-50 text-emerald-800 border-emerald-200">
                        {selected.customer.loyaltyTier}
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-500 flex items-center gap-2 mt-0.5">
                    {(!selected.channel || selected.channel === "WHATSAPP") && (
                      <span className="flex items-center gap-1 font-mono">
                        <Phone className="h-3 w-3 text-stone-400" />
                        {canViewPhoneNumbers ? (
                          selected.customerPhone
                        ) : (
                          <span className="flex items-center gap-1">
                            {maskPhoneNumber(selected.customerPhone, false)}
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200">
                              <Lock className="h-2.5 w-2.5" /> Masked
                            </span>
                          </span>
                        )}
                      </span>
                    )}
                    {(!selected.channel || selected.channel === "WHATSAPP") && (() => {
                      const cd = formatSessionCountdown(session?.expiresAt ?? (selected as any).sessionExpiresAt)
                      const open = cd.open || Boolean(session?.open)
                      return open ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.2 rounded border ${
                            cd.urgent
                              ? "text-amber-800 bg-amber-50 border-amber-300"
                              : "text-emerald-700 bg-emerald-50 border-emerald-200/70"
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${cd.urgent ? "bg-amber-500" : "bg-emerald-500"}`} />
                          24h window open ({cd.open ? cd.label : `${session?.hoursLeft ?? 0}h left`})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200/70">
                          Template window required
                        </span>
                      )
                    })()}
                  </div>
                  {(() => {
                    const activeLabels = Array.from(new Set([
                      ...parseLabels(selected.labels),
                      ...parseLabels(selected.customer?.tags),
                    ])).filter(Boolean)
                    if (activeLabels.length === 0) return null
                    return (
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        {activeLabels.map(l => (
                          <span
                            key={l}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-medium border ${labelClass(l)}`}
                          >
                            {l}
                          </span>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              </div>

              {/* Chat Header Actions */}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const nextStatus = selected.status === "RESOLVED" ? "OPEN" : "RESOLVED"
                    await fetch(`/api/conversations/${selected.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ status: nextStatus }),
                    })
                    toast.success(nextStatus === "RESOLVED" ? "Conversation marked resolved" : "Conversation reopened")
                    loadConvos()
                  }}
                  className={`h-7 text-xs font-semibold gap-1.5 transition-all shadow-2xs ${
                    selected.status === "RESOLVED"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                      : "bg-white text-stone-700 border-stone-200 hover:text-emerald-700 hover:bg-emerald-50/70"
                  }`}
                  title={selected.status === "RESOLVED" ? "Reopen conversation" : "Mark conversation as resolved"}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{selected.status === "RESOLVED" ? "Resolved" : "Resolve"}</span>
                </Button>

                <LabelPicker
                  conversationId={selected.id}
                  labels={Array.from(new Set([
                    ...parseLabels(selected.labels),
                    ...parseLabels(selected.customer?.tags),
                  ]))}
                  onChanged={loadConvos}
                />
                <AssignPicker conversationId={selected.id} assignedStaffId={selected.assignedStaffId ?? null} onChanged={loadConvos} />
                <SnoozePicker conversationId={selected.id} status={selected.status} onChanged={loadConvos} />
                <ChatTrainingModal conversationId={selected.id} />

                {/* Details Sheet Trigger for tablets & mobile (<lg) */}
                <Button
                  size="sm"
                  variant="outline"
                  className="lg:hidden h-7 px-2 text-xs font-semibold gap-1 text-stone-700 border-stone-200 hover:bg-stone-50"
                  onClick={() => setMobileDetailsOpen(true)}
                  title="View customer details and CRM notes"
                >
                  <Info className="h-3.5 w-3.5 text-stone-500" />
                  <span className="hidden sm:inline">Details</span>
                </Button>

                <div data-tour="inbox-bot-toggle" className="flex items-center gap-1.5 ps-2 border-s border-stone-200 ms-1">
                  <span className="text-xs font-semibold text-stone-600">AI</span>
                  <Switch
                    checked={selected.botActive && !selected.automationPaused}
                    onCheckedChange={async v => {
                      await fetch(`/api/conversations/${selected.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ botActive: v }),
                      })
                      setConversations(prev => prev.map(c => c.id === selected.id ? { ...c, botActive: v, automationPaused: !v, status: v ? "OPEN" : c.status } : c))
                      loadConvos()
                      toast.success(v ? "AI Assistant enabled for this customer" : "AI Assistant paused")
                    }}
                  />
                </div>
              </div>
            </div>

            {/* AI Assistant Paused Notice when tenant replied */}
            {(!selected.botActive || selected.automationPaused) && (
              <div className="bg-amber-50/90 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-900 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                  </span>
                  <span className="font-medium">AI Assistant is paused for this customer (manual tenant reply).</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 text-xs bg-white border-amber-300 text-amber-900 hover:bg-amber-100 font-medium shadow-2xs"
                  onClick={async () => {
                    await fetch(`/api/conversations/${selected.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ botActive: true }),
                    })
                    setConversations(prev => prev.map(c => c.id === selected.id ? { ...c, botActive: true, automationPaused: false, status: "OPEN" } : c))
                    loadConvos()
                    toast.success("AI Assistant resumed for this customer")
                  }}
                >
                  Resume AI Assistant
                </Button>
              </div>
            )}

            {/* Chat Messages Body with WhatsApp Texture Background */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-[#e5ddd5]/25 bg-[radial-gradient(#0000000a_1px,transparent_1px)] [background-size:16px_16px]"
            >
              {timelineItems.map((item, idx) => {
                const dayKey = messageDayKey(item.createdAt)
                const prevDayKey = idx > 0 ? messageDayKey(timelineItems[idx - 1].createdAt) : ""
                const showDayDivider = Boolean(dayKey && dayKey !== prevDayKey)
                const dayDivider = showDayDivider ? (
                  <div key={`day-${dayKey}-${idx}`} className="flex justify-center my-2.5">
                    <span className="px-3 py-1 rounded-full bg-white/95 border border-stone-200/80 text-[11px] font-semibold text-stone-600 shadow-2xs">
                      {formatChatDateDivider(item.createdAt)}
                    </span>
                  </div>
                ) : null

                if (item._itemType === "note") {
                  return (
                    <div key={`note-${item.id}`}>
                      {dayDivider}
                      <div className="flex justify-center my-2 animate-in fade-in-50 duration-150">
                        <div className="max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-2.5 bg-amber-50/95 border border-amber-300 text-amber-950 shadow-xs">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 mb-1">
                            <Lock className="h-3 w-3 text-amber-600 shrink-0" />
                            <span>Internal Staff Note</span>
                            <span className="text-amber-600/80 font-normal">· {item.staff?.name || "Staff"}</span>
                          </div>
                          <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap font-sans text-stone-800">{item.content}</p>
                          <div
                            title={formatMessageFullDateTime(item.createdAt)}
                            className="text-[10px] text-amber-700/70 text-right mt-1 font-mono"
                          >
                            {formatMessageDateTime(item.createdAt)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                }

                const m = item
                const outgoing = m.direction !== "INBOUND"
                const isBot = m.direction === "BOT" && !m.senderId // staff replies carry their sender
                const isTemplate = m.type === "TEMPLATE" || Boolean(m.templateName)
                const isCatalog = m.type === "CATALOG"

                let displayText = m.content || m.caption || ""
                const isPlaceholder = isMediaPlaceholder(displayText)

                if (!displayText.trim() && !isPlaceholder) {
                  if (isTemplate) displayText = `[Template: ${m.templateName || "Meta Template"}]`
                  else if (isCatalog) displayText = "🛍️ Meta Catalog & Product Showcase"
                  else if (m.type === "INTERACTIVE") displayText = "[Interactive Bot Response]"
                  else if (m.type === "CALL") displayText = "📞 Call Event"
                  else if (m.mediaUrl) displayText = ""
                  else displayText = "[Message]"
                }

                let interactiveItems: string[] = []
                let carouselCards: any[] = []
                let catalogData: any = null

                if (m.interactiveData) {
                  try {
                    const parsed = typeof m.interactiveData === "string" ? JSON.parse(m.interactiveData) : m.interactiveData
                    if (Array.isArray(parsed?.buttons)) {
                      interactiveItems = parsed.buttons.map((b: any) => b.title || b.text || b.id || "Option")
                    } else if (Array.isArray(parsed?.rows)) {
                      interactiveItems = parsed.rows.map((r: any) => r.title || r.id || "Option")
                    }
                    if (Array.isArray(parsed?.cards)) {
                      carouselCards = parsed.cards
                    }
                    if (parsed?.catalog) {
                      catalogData = parsed
                    }
                  } catch {}
                }

                return (
                  <div key={m.id}>
                    {dayDivider}
                    <div className={`flex ${outgoing ? "justify-end" : "justify-start"} animate-in fade-in-50 duration-150`}>
                    <div
                      className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-4 py-2.5 shadow-xs relative transition-all ${
                        outgoing
                          ? isBot
                            ? "bg-gradient-to-br from-teal-800 to-emerald-900 text-white rounded-tr-xs"
                            : "bg-gradient-to-br from-emerald-700 to-emerald-800 text-white rounded-tr-xs"
                          : "bg-white text-stone-900 border border-stone-200/80 rounded-tl-xs"
                      }`}
                    >
                      {/* Sender Meta Badges */}
                      {Boolean(m.interactiveData?.deletedOnWhatsApp) && (
                        <div
                          className={`flex items-center gap-1.5 text-[10px] font-bold mb-1.5 px-2 py-1 rounded-md border ${
                            outgoing
                              ? "bg-amber-950/80 border-amber-500/50 text-amber-200"
                              : "bg-amber-50 border-amber-300 text-amber-900"
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                          <span>Deleted on WhatsApp · Preserved in Fizmoh CRM</span>
                        </div>
                      )}
                      {m.isAiGenerated ? (
                        <div className={`flex items-center gap-1 text-[10px] font-bold mb-1 ${outgoing ? "text-emerald-200" : "text-amber-600"}`}>
                          <Sparkles className="h-3 w-3" /> {assistantName} AI Assistant
                        </div>
                      ) : isBot ? (
                        <div className={`flex items-center gap-1 text-[10px] font-bold mb-1 ${outgoing ? "text-teal-200" : "text-blue-600"}`}>
                          <Bot className="h-3 w-3" /> Automated Bot Reply
                        </div>
                      ) : null}

                      {isTemplate && (
                        <div
                          className={`flex items-center gap-1 text-[10px] font-mono mb-1 px-2 py-0.5 rounded-lg ${
                            outgoing ? "bg-emerald-900/60 text-emerald-200" : "bg-stone-100 text-stone-700 border border-stone-200"
                          }`}
                        >
                          <span>📋 Meta Template:</span> <span className="font-bold">{m.templateName || "Approved Template"}</span>
                        </div>
                      )}

                      {isCatalog && (
                        <div
                          className={`flex items-center gap-1 text-[10px] font-bold mb-1 px-2 py-0.5 rounded-lg ${
                            outgoing ? "bg-purple-900/60 text-purple-200" : "bg-purple-100 text-purple-800"
                          }`}
                        >
                          <span>🛍️ Meta Catalog Showcase</span>
                        </div>
                      )}

                      {/* Media Rendering */}
                      {m.mediaUrl ? (
                        <div className="mb-1.5 space-y-1.5">
                          <div className="rounded-xl overflow-hidden">
                            <MessageMedia url={m.mediaUrl} type={m.type} outgoing={outgoing} />
                          </div>
                          {(m.type === "AUDIO" || m.type === "VOICE") && (
                            (m.interactiveData as any)?.transcript ? (
                              <div
                                className={`text-[11px] leading-snug rounded-lg px-2.5 py-1.5 border ${
                                  outgoing
                                    ? "bg-white/10 border-white/20 text-emerald-50"
                                    : "bg-stone-50 border-stone-200 text-stone-700"
                                }`}
                              >
                                <span className="font-semibold">AI Transcript: </span>
                                <span>{(m.interactiveData as any).transcript}</span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!selected) return
                                  toast.loading("Transcribing voice note...", { id: `tr-${m.id}` })
                                  try {
                                    const res = await fetch(`/api/conversations/${selected.id}/transcribe`, {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ messageId: m.id }),
                                    })
                                    const data = await res.json().catch(() => ({}))
                                    if (!res.ok || !data.transcript) {
                                      toast.error(data.error || "Could not transcribe", { id: `tr-${m.id}` })
                                      return
                                    }
                                    toast.success("Transcribed", { id: `tr-${m.id}` })
                                    setMessages(prev =>
                                      prev.map(row =>
                                        row.id === m.id
                                          ? { ...row, interactiveData: { ...(row.interactiveData || {}), transcript: data.transcript } }
                                          : row,
                                      ),
                                    )
                                  } catch {
                                    toast.error("Transcription failed", { id: `tr-${m.id}` })
                                  }
                                }}
                                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full cursor-pointer ${
                                  outgoing
                                    ? "bg-white/15 text-white hover:bg-white/25"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                                }`}
                              >
                                <Sparkles className="h-2.5 w-2.5" />
                                <span>Transcribe (AI)</span>
                              </button>
                            )
                          )}
                        </div>
                      ) : displayText.trim().toLowerCase() === "[unsupported]" || m.type === "UNSUPPORTED" ? (
                        <div className="flex items-start gap-2.5 py-1 px-1 my-0.5 text-xs text-stone-600">
                          <div className="p-1.5 rounded-lg bg-stone-100 text-stone-500 shrink-0 mt-0.5 border border-stone-200/80">
                            <AlertCircle className="h-4 w-4 text-stone-500" />
                          </div>
                          <div>
                            <p className="font-semibold text-stone-800 text-[12px]">Unsupported message format</p>
                            <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                              This message format (such as a WhatsApp poll, live location, or sticker reaction) is not supported by WhatsApp Cloud API.
                            </p>
                          </div>
                        </div>
                      ) : displayText.trim().toLowerCase() === "[errors]" || m.type === "ERRORS" ? (
                        <div className="flex items-start gap-2.5 py-1 px-1 my-0.5 text-xs text-stone-600">
                          <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 shrink-0 mt-0.5 border border-amber-200/80">
                            <AlertCircle className="h-4 w-4 text-amber-500" />
                          </div>
                          <div>
                            <p className="font-semibold text-stone-800 text-[12px]">System message event</p>
                            <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                              A system notification or unsupported message event was received.
                            </p>
                          </div>
                        </div>
                      ) : isPlaceholder ? (
                        <div className={`flex items-center gap-2.5 py-1 px-2.5 rounded-xl mb-1 ${outgoing ? "bg-black/15" : "bg-stone-100"}`}>
                          <ImageIcon className="h-4 w-4 shrink-0" />
                          <span className="text-xs font-semibold">{previewText(displayText)}</span>
                        </div>
                      ) : null}

                      {/* Voice Note AI Transcription */}
                      {(() => {
                        const isAudio = m.type === "AUDIO" || m.type === "VOICE" || (m.mediaUrl && /\.(mp3|ogg|wav|m4a|aac)($|\?)/i.test(m.mediaUrl))
                        if (!isAudio) return null
                        const currentTranscript = transcripts[m.id] || (m.caption?.startsWith("Transcript: ") ? m.caption.replace(/^Transcript:\s*/, "") : null)
                        return (
                          <div className="mt-1.5 space-y-1">
                            {currentTranscript ? (
                              <div className={`p-2.5 rounded-xl text-xs border ${outgoing ? "bg-emerald-950/60 border-emerald-500/30 text-emerald-100" : "bg-stone-50 border-stone-200/80 text-stone-800"}`}>
                                <div className="flex items-center justify-between text-[10px] font-bold text-stone-400 mb-1">
                                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                    <Sparkles className="h-3 w-3" /> Voice Note Transcript
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(currentTranscript)
                                        toast.success("Transcript copied to clipboard")
                                      }}
                                      className="hover:text-stone-700 flex items-center gap-0.5 cursor-pointer"
                                      title="Copy transcript"
                                    >
                                      <Copy className="h-3 w-3" />
                                      <span>Copy</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setText(prev => (prev ? `${prev}\n"${currentTranscript}"` : `"${currentTranscript}"`))
                                        toast.success("Transcript inserted into reply")
                                      }}
                                      className="hover:text-stone-700 flex items-center gap-0.5 cursor-pointer"
                                      title="Quote in reply"
                                    >
                                      <CornerDownLeft className="h-3 w-3" />
                                      <span>Quote</span>
                                    </button>
                                  </div>
                                </div>
                                <p className="whitespace-pre-wrap leading-relaxed select-text">{currentTranscript}</p>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleTranscribe(m.id)}
                                disabled={transcribingId === m.id}
                                className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-all shadow-2xs cursor-pointer ${
                                  outgoing
                                    ? "bg-emerald-900/60 border-emerald-600/50 text-emerald-100 hover:bg-emerald-800/80"
                                    : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50 hover:text-emerald-700 hover:border-emerald-200"
                                }`}
                              >
                                <Sparkles className={`h-3 w-3 text-emerald-600 ${transcribingId === m.id ? "animate-spin" : ""}`} />
                                <span>{transcribingId === m.id ? "Transcribing Voice Note..." : "⚡ Transcribe Voice Note"}</span>
                              </button>
                            )}
                          </div>
                        )
                      })()}

                      {/* Message Text Content & Real-time Translation */}
                      {displayText && !isPlaceholder && (
                        <div className="space-y-1">
                          <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            <FormattedMessageText text={displayText} isOutgoing={outgoing} />
                          </p>

                          {/* Inline Translation Display */}
                          {translations[m.id] ? (
                            <div className={`mt-1.5 p-2 rounded-lg text-xs border break-words [overflow-wrap:anywhere] ${
                              outgoing
                                ? "bg-emerald-950/60 border-emerald-600/40 text-emerald-100"
                                : "bg-stone-50 border-stone-200 text-stone-800"
                            }`}>
                              <div className="flex items-center justify-between text-[10px] text-stone-400 mb-1">
                                <span className="flex items-center gap-1 font-semibold text-indigo-600">
                                  <Languages className="h-3 w-3" /> Translated ({translations[m.id].lang.toUpperCase()})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleTranslate(m.id, displayText)}
                                  className="text-[10px] hover:text-stone-700 underline cursor-pointer"
                                >
                                  Hide
                                </button>
                              </div>
                              <p className="whitespace-pre-wrap leading-relaxed select-text">{translations[m.id].text}</p>
                            </div>
                          ) : null}

                          {/* Translate Action Trigger */}
                          {!translations[m.id] && !outgoing && (
                            <div className="pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleTranslate(m.id, displayText)}
                                disabled={translatingId === m.id}
                                className="text-[10px] text-stone-400 hover:text-indigo-600 transition-colors flex items-center gap-1 cursor-pointer"
                                title="Translate message with AI"
                              >
                                <Languages className={`h-3 w-3 ${translatingId === m.id ? "animate-spin" : ""}`} />
                                <span>{translatingId === m.id ? "Translating..." : "Translate"}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Carousel Cards */}
                      {carouselCards.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-white/20">
                          <div className="text-[10px] font-bold uppercase tracking-wider mb-1.5 opacity-90">
                            🎠 Carousel ({carouselCards.length} cards)
                          </div>
                          <div className="flex gap-2.5 overflow-x-auto pb-1 max-w-full">
                            {carouselCards.map((card: any, idx: number) => (
                              <div
                                key={idx}
                                className={`shrink-0 w-48 rounded-xl overflow-hidden border p-2 flex flex-col justify-between ${
                                  outgoing
                                    ? "bg-emerald-900/80 border-emerald-600/50 text-white"
                                    : "bg-stone-50 border-stone-200 text-stone-900"
                                }`}
                              >
                                {card.imageUrl && (
                                  <img
                                    src={card.imageUrl}
                                    alt={`Card ${idx + 1}`}
                                    className="w-full h-24 object-cover rounded-lg mb-1.5 bg-stone-200"
                                  />
                                )}
                                <div className="flex-1 min-w-0 mb-1">
                                  <div className="text-xs font-bold line-clamp-1">{card.body || card.title || `Card ${idx + 1}`}</div>
                                  {card.variables?.length > 0 && (
                                    <div className="text-[10px] opacity-80 truncate">{card.variables.join(", ")}</div>
                                  )}
                                </div>
                                {(card.buttonUrl || card.buttons?.length > 0) && (
                                  <div
                                    className={`text-[10px] py-1 text-center font-bold rounded-lg ${
                                      outgoing ? "bg-emerald-800 text-white" : "bg-emerald-600 text-white"
                                    }`}
                                  >
                                    {card.buttons?.[0]?.text || "Select"}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Interactive Buttons / Lists */}
                      {interactiveItems.length > 0 && (
                        <div className="mt-2 space-y-1 border-t border-white/20 pt-2">
                          {interactiveItems.map((item, i) => (
                            <div
                              key={i}
                              className={`text-xs px-3 py-1.5 rounded-lg text-center font-semibold ${
                                outgoing
                                  ? "bg-emerald-800/80 text-white border border-emerald-600/40"
                                  : "bg-stone-100 text-stone-900 border border-stone-200"
                              }`}
                            >
                              {item}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Timestamp & Read Receipts */}
                      <div
                        title={formatMessageFullDateTime(m.createdAt)}
                        className={`text-[10px] mt-1.5 flex items-center gap-1.5 justify-end font-mono ${
                          outgoing ? "text-emerald-200/90" : "text-stone-400"
                        }`}
                      >
                        <span>
                          {formatMessageDateTime(m.createdAt)}
                        </span>
                        {outgoing && (
                          m.status === "READ" ? (
                            <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
                          ) : m.status === "DELIVERED" ? (
                            <CheckCheck className="h-3.5 w-3.5 opacity-80" />
                          ) : m.status === "FAILED" ? (
                            <AlertCircle className="h-3.5 w-3.5 text-rose-300" />
                          ) : (
                            <Check className="h-3.5 w-3.5 opacity-70" />
                          )
                        )}
                      </div>
                    </div>
                  </div>
                  </div>
                )
              })}

              {(() => {
                const currentTyping = selectedId ? typingMap[selectedId] : null
                const isCustomerTyping = currentTyping && currentTyping.who === "customer" && currentTyping.expiresAt > Date.now()
                const isAiTyping = botTyping || (currentTyping && currentTyping.who === "bot" && currentTyping.expiresAt > Date.now())

                if (isCustomerTyping) {
                  return (
                    <div className="flex justify-start">
                      <div className="bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-2xl px-3.5 py-2 flex items-center gap-2 shadow-xs">
                        <Avatar className="h-5 w-5 rounded-full border border-stone-200">
                          <AvatarFallback className="text-[9px] font-bold bg-stone-200 text-stone-700">
                            {avatarInitial(displayIdentity(selected, canViewPhoneNumbers))}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                          {displayIdentity(selected, canViewPhoneNumbers)} is typing
                        </span>
                        <span className="flex items-center gap-0.5 ms-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "0ms" }} />
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "300ms" }} />
                        </span>
                      </div>
                    </div>
                  )
                }

                if (isAiTyping) {
                  return (
                    <div className="flex justify-start">
                      <div className="bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-2xl px-4 py-2.5 flex items-center gap-1.5 shadow-xs">
                        <Bot className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-xs font-semibold text-stone-500 dark:text-stone-400 mr-1">{assistantName} is typing</span>
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "0ms" }} />
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: "300ms" }} />
                      </div>
                    </div>
                  )
                }

                return null
              })()}
            </div>

            {/* Agent Message Composer */}
            <div className="p-3.5 border-t border-stone-200/80 bg-white shrink-0 space-y-2.5">
              {attachment && <AttachmentChip attachment={attachment} onClear={() => setAttachment(null)} />}

              {/* Mode Toggle & AI Suggest Reply */}
              <div className="flex items-center justify-between gap-2 pb-0.5">
                <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setComposerMode("reply")}
                    className={`px-3 py-1 rounded-md font-medium transition-all ${
                      composerMode === "reply"
                        ? "bg-white text-emerald-900 shadow-2xs font-semibold"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Reply to Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode("note")}
                    className={`flex items-center gap-1 px-3 py-1 rounded-md font-medium transition-all ${
                      composerMode === "note"
                        ? "bg-amber-100 text-amber-900 shadow-2xs font-semibold"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    <Lock className="h-3 w-3 text-amber-600" />
                    Internal Note
                  </button>
                </div>

                {composerMode === "reply" && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowPreview(!showPreview)}
                      className={`h-7 text-xs font-medium shrink-0 transition-all ${
                        showPreview
                          ? "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-2xs"
                          : "border-stone-200 text-stone-700 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300"
                      }`}
                      title={showPreview ? "Hide WhatsApp message preview" : "Live preview in WhatsApp bubble layout"}
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5 me-1" />
                      <span>{showPreview ? "Hide Preview" : "WhatsApp Preview"}</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAiSuggestReply}
                      disabled={aiDrafting || messages.length === 0}
                      className="h-7 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 shrink-0 font-medium"
                    >
                      <Sparkles className={`h-3.5 w-3.5 mr-1 text-emerald-600 ${aiDrafting ? "animate-spin" : ""}`} />
                      {aiDrafting ? "Drafting..." : "AI Suggest Reply"}
                    </Button>

                    {text.trim().length > 0 && (
                      <div className="relative">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setShowRephraseMenu(!showRephraseMenu)}
                          disabled={rephrasing}
                          className="h-7 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 hover:text-indigo-800 shrink-0 font-medium"
                        >
                          <Sparkles className={`h-3.5 w-3.5 mr-1 text-indigo-600 ${rephrasing ? "animate-spin" : ""}`} />
                          {rephrasing ? "Rewriting..." : "AI Rephrase ▾"}
                        </Button>
                        {showRephraseMenu && (
                          <div className="absolute right-0 bottom-full mb-1 w-48 bg-white rounded-xl border border-stone-200 shadow-xl py-1 z-30 text-xs">
                            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                              Adjust Tone
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRephrase("professional")}
                              className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 text-stone-700 hover:text-indigo-900 flex items-center gap-2"
                            >
                              <span>💼</span>
                              <span>Polite & Professional</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRephrase("friendly")}
                              className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 text-stone-700 hover:text-indigo-900 flex items-center gap-2"
                            >
                              <span>🤝</span>
                              <span>Warm & Friendly</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRephrase("concise")}
                              className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 text-stone-700 hover:text-indigo-900 flex items-center gap-2"
                            >
                              <span>⚡</span>
                              <span>Short & Punchy</span>
                            </button>
                            <div className="my-1 border-t border-stone-100" />
                            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                              Translate
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRephrase("translate_ar")}
                              className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 text-stone-700 hover:text-indigo-900 flex items-center gap-2"
                            >
                              <span>🇸🇦</span>
                              <span>Arabic (العربية)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRephrase("translate_en")}
                              className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 text-stone-700 hover:text-indigo-900 flex items-center gap-2"
                            >
                              <span>🇬🇧</span>
                              <span>English</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>


              {/* WhatsApp 24h Window Closed Banner with 1-Click Approved Template Fallback */}
              {composerMode === "reply" && (!selected.channel || selected.channel === "WHATSAPP") && session && !session.open && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-xs">
                    <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-semibold text-amber-900">24-hour WhatsApp Window Closed.</span>{" "}
                      <span className="text-amber-800">Free-form messages cannot be delivered. Send an approved Meta template to reopen the customer chat window.</span>
                    </div>
                  </div>
                  <TemplatePicker
                    conversationId={selected.id}
                    customerName={selected.customerName || selected.customer?.name}
                    onSent={() => loadMessages(selected.id)}
                    trigger={
                      <Button size="sm" className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white shrink-0 font-medium shadow-2xs">
                        <FileText className="h-3.5 w-3.5 mr-1" />
                        Send Approved Template
                      </Button>
                    }
                  />
                </div>
              )}

              {/* AI Smart Reply Suggestions */}
              {composerMode === "reply" && (() => {
                const latestInbound = [...messages].reverse().find(m => m.direction === "INBOUND")
                const smartSuggestions: string[] = (latestInbound as any)?.aiSuggestions || (
                  (selected.channel === "LIVE_CHAT" || selected.channel === "WEBSITE") && messages.length > 0
                    ? [
                        "Hello! How can I assist you with your inquiry today?",
                        "I'd be happy to help you with that! Could you please provide more details?",
                        "Thank you for reaching out! Let me check this for you right away.",
                      ]
                    : []
                )
                if (!smartSuggestions || smartSuggestions.length === 0) return null
                return (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-amber-700 shrink-0 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200/80 shadow-2xs">
                      <Sparkles className="h-3 w-3 text-amber-600 animate-pulse" />
                      <span>AI Smart Reply</span>
                    </div>
                    {smartSuggestions.map((suggestion, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setText(suggestion)}
                        className="text-xs bg-stone-50 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 border border-stone-200/90 rounded-lg px-2.5 py-1 text-stone-700 transition-colors whitespace-nowrap shadow-2xs"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )
              })()}

              {/* WhatsApp Live Bubble Preview */}
              {showPreview && composerMode === "reply" && (
                <div className="mb-2">
                  <WhatsAppComposerPreview
                    text={text}
                    attachment={attachment}
                    onSend={() => {
                      send(text, "OUTBOUND")
                      setShowPreview(false)
                    }}
                    onClose={() => setShowPreview(false)}
                    customerName={selected.customerName || selected.customer?.name}
                    customerPhone={selected.customerPhone}
                  />
                </div>
              )}

              {composerMode === "note" ? (
                /* Internal Note Composer */
                <div className="flex items-center gap-2">
                  <div className="flex-1 relative">
                    <Input
                      value={text}
                      onChange={e => setText(e.target.value)}
                      placeholder="Type internal staff note (visible to team only)..."
                      className="h-10 text-xs sm:text-sm bg-amber-50/50 border-amber-200 rounded-xl pl-3.5 pr-10 focus-visible:ring-amber-500 text-amber-950 placeholder:text-amber-600/60"
                      onKeyDown={e => {
                        if (e.key === "Enter" && !e.shiftKey && text.trim()) {
                          e.preventDefault()
                          addInternalNote()
                        }
                      }}
                    />
                  </div>
                  <Button
                    onClick={addInternalNote}
                    disabled={!text.trim() || noteSending}
                    className="h-10 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white shrink-0 shadow-sm shadow-amber-600/30 disabled:opacity-40 font-medium text-xs sm:text-sm"
                  >
                    <Lock className="h-4 w-4 mr-1.5" />
                    {noteSending ? "Saving..." : "Save Note"}
                  </Button>
                </div>
              ) : (
                /* Standard Outbound Reply Composer */
                <div data-tour="inbox-composer-tools" className="flex items-center gap-2">
                  <div className="flex items-center gap-1 bg-stone-100/80 p-1 rounded-xl border border-stone-200/60">
                    <CannedPicker onPick={value => setText(value)} />
                    <ComposerAttachments onAttach={setAttachment} />
                    <VoiceRecorder onRecorded={setAttachment} />
                    <AiVoiceReplyButton text={text} onGenerated={setAttachment} />
                    {(!selected.channel || selected.channel === "WHATSAPP") && (
                      <>
                        <TemplatePicker
                          conversationId={selected.id}
                          customerName={selected.customerName || selected.customer?.name}
                          onSent={() => loadMessages(selected.id)}
                        />
                        <CatalogPicker conversationId={selected.id} onSent={() => loadMessages(selected.id)} />
                      </>
                    )}
                  </div>

                  <div className="flex-1 relative">
                    {/* Floating Slash Quick Replies Menu */}
                    {isSlash && filteredCanned.length > 0 && (
                      <div className="absolute bottom-full left-0 right-0 mb-2 bg-white rounded-2xl border border-stone-200/90 shadow-2xl overflow-hidden z-30">
                        <div className="px-3 py-1.5 bg-stone-50 border-b border-stone-200/70 flex items-center justify-between text-[11px] font-bold text-stone-600">
                          <span className="flex items-center gap-1.5">
                            <Sparkles className="h-3 w-3 text-emerald-600" />
                            <span>Quick Replies ({filteredCanned.length})</span>
                          </span>
                          <span className="text-[10px] text-stone-400 font-normal">↑↓ to navigate · Enter to select · Esc to close</span>
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-stone-100 p-1">
                          {filteredCanned.map((item, idx) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setText(item.content)
                                setSlashActiveIdx(0)
                              }}
                              className={`w-full p-2 text-left rounded-xl transition-all flex items-start justify-between gap-2 ${
                                slashActiveIdx === idx ? "bg-emerald-50 text-emerald-950 font-medium" : "hover:bg-stone-50 text-stone-800"
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 mb-0.5">
                                  <span className="text-xs font-bold text-stone-900">{item.title}</span>
                                  {item.category && (
                                    <span className="text-[9px] uppercase font-bold px-1.5 py-0.2 rounded bg-stone-100 text-stone-600 border border-stone-200">
                                      {item.category}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-stone-500 truncate">{item.content}</p>
                              </div>
                              <span className="text-[10px] text-emerald-600 font-semibold shrink-0 mt-0.5">Insert ↵</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <Input
                      value={text}
                      onChange={e => {
                        setText(e.target.value)
                        setSlashActiveIdx(0)
                      }}
                      placeholder={attachment ? "Add a caption, or send directly…" : "Type a reply, or type / for quick replies..."}
                      className="h-10 text-base sm:text-sm bg-stone-50/70 border-stone-200 rounded-xl ps-3.5 pe-10 focus-visible:ring-emerald-500"
                      onKeyDown={e => {
                        if (isSlash && filteredCanned.length > 0) {
                          if (e.key === "ArrowDown") {
                            e.preventDefault()
                            setSlashActiveIdx(prev => (prev + 1) % filteredCanned.length)
                            return
                          }
                          if (e.key === "ArrowUp") {
                            e.preventDefault()
                            setSlashActiveIdx(prev => (prev - 1 + filteredCanned.length) % filteredCanned.length)
                            return
                          }
                          if (e.key === "Enter" || e.key === "Tab") {
                            e.preventDefault()
                            const chosen = filteredCanned[slashActiveIdx] || filteredCanned[0]
                            if (chosen) {
                              setText(chosen.content)
                              setSlashActiveIdx(0)
                            }
                            return
                          }
                          if (e.key === "Escape") {
                            e.preventDefault()
                            setText("")
                            return
                          }
                        }
                        if (e.key === "Enter" && !e.shiftKey && (text.trim() || attachment)) {
                          e.preventDefault()
                          send(text, "OUTBOUND")
                        }
                      }}
                    />
                  </div>

                  <Button
                    onClick={() => (text.trim() || attachment) && send(text, "OUTBOUND")}
                    disabled={!text.trim() && !attachment}
                    className="h-10 w-10 p-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 shadow-sm shadow-emerald-600/30 disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Right Customer Details & CRM Panel (Details & notes scroll) ── */}
      {selected && (
        <>
          <div data-tour="inbox-customer-drawer" className="hidden lg:flex w-80 lg:w-88 shrink-0 border-s border-stone-200/80 bg-white flex-col h-full overflow-hidden">
            <ConversationDetails
              conversation={selected as never}
              session={session}
              onChanged={() => {
                loadConvos()
                if (selectedId) loadMessages(selectedId)
              }}
            />
          </div>

          {/* Off-canvas Sheet for screens < lg (mobile & tablet) */}
          <Sheet open={mobileDetailsOpen} onOpenChange={setMobileDetailsOpen}>
            <SheetContent side="right" className="w-full sm:max-w-md p-0 h-full overflow-hidden bg-white">
              <div className="h-full flex flex-col pt-6">
                <ConversationDetails
                  conversation={selected as never}
                  session={session}
                  onChanged={() => {
                    loadConvos()
                    if (selectedId) loadMessages(selectedId)
                  }}
                />
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}

      {/* Workspace Label Management Dialog */}
      <LabelManagerDialog
        open={manageLabelsOpen}
        onOpenChange={setManageLabelsOpen}
        onLabelsChanged={() => {
          loadConvos()
          if (selectedId) loadMessages(selectedId)
        }}
      />
    </div>
  )
}
