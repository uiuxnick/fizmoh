"use client"

import { useEffect, useRef, useState } from "react"
import {
  ArrowLeft, Check, CheckCheck, CheckCircle2, Clock, FileText, Loader2,
  Lock, MoreVertical, Paperclip, Send, Sparkles, Tag, UserCheck, X,
} from "lucide-react"
import { toast } from "sonner"
import { maskPhoneNumber } from "@/lib/permissions"
import {
  parseLabelList,
  type PwaConversation,
  type PwaLabel,
  type PwaMessage,
  type PwaStaffMember,
  type PwaStaffProfile,
} from "./types"
import { PwaActionsSheet } from "./pwa-actions-sheet"

interface PwaChatThreadProps {
  conversation: PwaConversation
  staff: PwaStaffProfile
  canViewPhoneNumbers: boolean
  labels: PwaLabel[]
  staffList: PwaStaffMember[]
  onBack: () => void
  onConversationUpdated: (id: string, patch: Partial<PwaConversation>) => void
  onLabelCreated: (label: PwaLabel) => void
  refreshSignal: number
  embedded?: boolean
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  } catch {
    return ""
  }
}

function isMediaImage(type: string, url?: string | null) {
  if (type === "IMAGE" || type === "STICKER") return true
  return Boolean(url && /\.(png|jpe?g|gif|webp)($|\?)/i.test(url))
}

function isMediaVideo(type: string, url?: string | null) {
  if (type === "VIDEO") return true
  return Boolean(url && /\.(mp4|webm|mov)($|\?)/i.test(url))
}

function isMediaAudio(type: string, url?: string | null) {
  if (type === "AUDIO" || type === "VOICE") return true
  return Boolean(url && /\.(mp3|ogg|wav|m4a|aac)($|\?)/i.test(url))
}

export function PwaChatThread({
  conversation,
  staff,
  canViewPhoneNumbers,
  labels,
  staffList,
  onBack,
  onConversationUpdated,
  onLabelCreated,
  refreshSignal,
  embedded = false,
}: PwaChatThreadProps) {
  const [messages, setMessages] = useState<PwaMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [text, setText] = useState("")
  const [isInternalNote, setIsInternalNote] = useState(false)
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [attachment, setAttachment] = useState<{ url: string; type: string; name: string } | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const displayName =
    conversation.customerName && conversation.customerName !== "Unknown"
      ? conversation.customerName
      : canViewPhoneNumbers
        ? conversation.customerPhone
        : maskPhoneNumber(conversation.customerPhone, false)

  const phoneText = canViewPhoneNumbers
    ? conversation.customerPhone
    : maskPhoneNumber(conversation.customerPhone, false)

  const sessionOpen = (() => {
    if (conversation.channel && conversation.channel !== "WHATSAPP") return true
    if (!conversation.sessionExpiresAt) return false
    return new Date(conversation.sessionExpiresAt).getTime() > Date.now()
  })()

  useEffect(() => {
    let active = true
    setLoading(true)
    fetch(`/api/conversations/${conversation.id}/messages`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return
        setMessages(Array.isArray(d.messages) ? d.messages : [])
        if (conversation.unreadCount > 0) {
          onConversationUpdated(conversation.id, { unreadCount: 0 })
        }
      })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [conversation.id, refreshSignal])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages.length])

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/media/upload", { method: "POST", body: form })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.url) {
        toast.error(data.error || "Upload failed")
        return
      }
      const type = String(data.category || "DOCUMENT").toUpperCase()
      setAttachment({ url: data.url, type: type === "IMAGE" || type === "VIDEO" || type === "AUDIO" ? type : "DOCUMENT", name: file.name })
    } catch {
      toast.error("Could not upload file")
    } finally {
      setUploading(false)
    }
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault()
    if (sending) return
    const trimmed = text.trim()
    if (!trimmed && !attachment) return
    setSending(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: trimmed || (attachment ? attachment.name : ""),
          direction: isInternalNote ? "INTERNAL_NOTE" : "OUTBOUND",
          type: attachment ? attachment.type : "TEXT",
          mediaUrl: attachment?.url || undefined,
          senderId: staff.id,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not send message")
        return
      }
      if (data.message) {
        setMessages((prev) => [...prev, data.message])
      }
      setText("")
      setAttachment(null)
      setSuggestions([])
      onConversationUpdated(conversation.id, {
        lastMessageText: trimmed || attachment?.name || "",
        lastMessageAt: new Date().toISOString(),
      })
    } catch {
      toast.error("Network error")
    } finally {
      setSending(false)
    }
  }

  async function handleSuggest() {
    setLoadingSuggestions(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/smart-replies`, { method: "POST" })
      const data = await res.json().catch(() => ({}))
      if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        setSuggestions(data.suggestions.slice(0, 3))
      } else {
        toast.info("No AI suggestions available right now")
      }
    } catch {
      toast.error("Could not generate suggestions")
    } finally {
      setLoadingSuggestions(false)
    }
  }

  async function quickResolveToggle() {
    const nextStatus = conversation.status === "RESOLVED" ? "OPEN" : "RESOLVED"
    const res = await fetch(`/api/conversations/${conversation.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    })
    if (res.ok) {
      onConversationUpdated(conversation.id, { status: nextStatus })
      toast.success(nextStatus === "RESOLVED" ? "Marked resolved" : "Reopened")
    }
  }

  const activeLabels = parseLabelList(conversation.labels)

  return (
    <div
      className={
        embedded
          ? "h-full flex flex-col bg-[#f5f3ef] text-slate-900 animate-in fade-in duration-200"
          : "fixed inset-0 z-40 flex flex-col bg-[#f5f3ef] text-slate-900 animate-in fade-in slide-in-from-right-4 duration-200"
      }
    >
      {/* Native Top Header */}
      <header className={`bg-white border-b border-slate-200 shrink-0 ${embedded ? "" : "pt-[env(safe-area-inset-top)]"}`}>
        <div className="h-14 px-2 md:px-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className={`${embedded ? "md:hidden" : ""} h-10 w-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 shrink-0 cursor-pointer`}
            aria-label="Back to chats"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
            {(displayName.replace(/^[+]/, "")[0] || "#").toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-slate-900 truncate">{displayName}</span>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
                  sessionOpen ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                }`}
              >
                {sessionOpen ? "24h Open" : "Closed"}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1 truncate">
              {!canViewPhoneNumbers && <Lock className="h-2.5 w-2.5 text-amber-600 shrink-0" />}
              <span className="truncate">{phoneText}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={quickResolveToggle}
            title={conversation.status === "RESOLVED" ? "Reopen" : "Mark Resolved"}
            className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
              conversation.status === "RESOLVED"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
            aria-label="Conversation actions"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>

        {/* Compact Quick Action Bar */}
        <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="h-7 px-2.5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Tag className="h-3 w-3 text-emerald-600" />
            <span>Labels{activeLabels.length ? ` (${activeLabels.length})` : ""}</span>
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="h-7 px-2.5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <UserCheck className="h-3 w-3 text-emerald-600" />
            <span>{conversation.assignedStaff?.name || "Assign"}</span>
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="h-7 px-2.5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Clock className="h-3 w-3 text-amber-600" />
            <span>{conversation.status === "SNOOZED" ? "Snoozed" : "Snooze"}</span>
          </button>
          <button
            type="button"
            disabled={loadingSuggestions}
            onClick={handleSuggest}
            className="h-7 px-2.5 rounded-full border border-emerald-200 bg-emerald-50 text-[11px] font-semibold text-emerald-700 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            {loadingSuggestions ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
            <span>AI Suggest</span>
          </button>
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center text-xs text-slate-400 py-12">No messages yet</div>
        ) : (
          messages.map((m) => {
            if (m.type === "SYSTEM_EVENT") {
              return (
                <div key={m.id} className="flex justify-center my-2">
                  <span className="text-[11px] text-slate-600 bg-white/90 border border-slate-200 rounded-full px-3 py-1 text-center max-w-[90%]">
                    {m.content}
                  </span>
                </div>
              )
            }
            const isNote = m.direction === "INTERNAL_NOTE"
            const outgoing = m.direction === "OUTBOUND"
            const hasMedia = Boolean(m.mediaUrl && (m.mediaUrl.startsWith("http") || m.mediaUrl.startsWith("/")))
            const deletedOnWa = Boolean(m.interactiveData && (m.interactiveData as any).deletedOnWhatsApp)

            return (
              <div key={m.id} className={`flex ${outgoing || isNote ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-3 py-2 shadow-2xs ${
                    isNote
                      ? "bg-amber-50 border border-amber-200 text-amber-950 rounded-br-sm"
                      : outgoing
                        ? "bg-emerald-600 text-white rounded-br-sm"
                        : "bg-white border border-slate-200 text-slate-900 rounded-bl-sm"
                  }`}
                >
                  {isNote && (
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 mb-0.5">
                      Internal Note {m.sender?.name ? `· ${m.sender.name}` : ""}
                    </div>
                  )}

                  {hasMedia && m.mediaUrl && (
                    <div className="mb-1.5 overflow-hidden rounded-xl">
                      {isMediaImage(m.type, m.mediaUrl) ? (
                        <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer">
                          <img src={m.mediaUrl} alt="attachment" className="max-h-60 w-auto rounded-xl object-cover" />
                        </a>
                      ) : isMediaVideo(m.type, m.mediaUrl) ? (
                        <video src={m.mediaUrl} controls className="max-h-56 w-full rounded-xl bg-black" />
                      ) : isMediaAudio(m.type, m.mediaUrl) ? (
                        <audio src={m.mediaUrl} controls className="max-w-full" />
                      ) : (
                        <a
                          href={m.mediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex items-center gap-2 p-2.5 rounded-xl border ${
                            outgoing ? "bg-emerald-700/60 border-emerald-500 text-white" : "bg-slate-50 border-slate-200 text-slate-800"
                          }`}
                        >
                          <FileText className="h-5 w-5 shrink-0" />
                          <span className="text-xs font-semibold truncate">{m.content || "Download Document"}</span>
                        </a>
                      )}
                    </div>
                  )}

                  {(!hasMedia || (m.caption && m.caption.trim()) || (m.content && !["[Image]", "[Video]", "[Voice note]", "[sticker]"].includes(m.content))) && (
                    <p className="text-[13.5px] leading-snug whitespace-pre-wrap break-words">
                      {m.caption || m.content}
                    </p>
                  )}

                  <div className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${outgoing ? "text-emerald-100" : "text-slate-400"}`}>
                    {deletedOnWa && <span className="mr-1 font-semibold">Deleted on WA</span>}
                    <span>{formatTime(m.createdAt)}</span>
                    {outgoing && (m.status === "READ" ? <CheckCheck className="h-3 w-3 text-sky-200" /> : <Check className="h-3 w-3" />)}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* AI Suggestions */}
      {suggestions.length > 0 && (
        <div className="px-3 py-1.5 bg-white/90 border-t border-slate-200 flex gap-1.5 overflow-x-auto no-scrollbar">
          {suggestions.map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => { setText(s); setSuggestions([]) }}
              className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium whitespace-nowrap cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Pending Attachment Preview */}
      {attachment && (
        <div className="px-3 py-2 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="text-xs font-medium text-slate-700 truncate">{attachment.name}</span>
          </div>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            className="h-6 w-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sticky Bottom Composer */}
      <form
        onSubmit={handleSend}
        className="bg-white border-t border-slate-200 px-3 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] shrink-0"
      >
        <div className="flex items-center gap-1.5 mb-2">
          <button
            type="button"
            onClick={() => setIsInternalNote(false)}
            className={`h-6 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
              !isInternalNote ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            Reply
          </button>
          <button
            type="button"
            onClick={() => setIsInternalNote(true)}
            className={`h-6 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
              isInternalNote ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            Internal Note
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="h-10 w-10 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 shrink-0 cursor-pointer"
            aria-label="Attach file"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={isInternalNote ? "Write a private team note..." : `Message ${displayName}...`}
            className="flex-1 h-10 px-3.5 rounded-full border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || (!text.trim() && !attachment)}
            className="h-10 w-10 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Send"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      </form>

      <PwaActionsSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        conversation={conversation}
        labels={labels}
        staffList={staffList}
        onUpdated={(patch) => onConversationUpdated(conversation.id, patch)}
        onLabelCreated={onLabelCreated}
      />
    </div>
  )
}
