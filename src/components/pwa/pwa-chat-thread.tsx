"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowLeft, Check, CheckCheck, CheckCircle2, Clock, FileScan, Loader2,
  Lock, MoreVertical, Send, Sparkles, Tag, UserCheck,
} from "lucide-react"
import { toast } from "sonner"
import { hasPermission, maskPhoneNumber } from "@/lib/permissions"
import { CannedPicker } from "@/components/views/conversation-tools"
import {
  AiVoiceReplyButton, AttachmentChip, ComposerAttachments, MessageMedia,
  VoiceRecorder, type Attachment,
} from "@/components/views/composer-tools"
import { TemplatePicker } from "@/components/views/template-picker"
import { CatalogPicker } from "@/components/views/catalog-picker"
import {
  parseLabelList,
  type PwaConversation,
  type PwaLabel,
  type PwaMessage,
  type PwaStaffMember,
  type PwaStaffProfile,
} from "./types"
import { PwaActionsSheet } from "./pwa-actions-sheet"
import { PwaTrainSheet } from "./pwa-train-sheet"
import {
  formatChatDateDivider,
  formatMessageDateTime,
  formatMessageFullDateTime,
  formatSessionCountdown,
  messageDayKey,
} from "@/lib/chat-datetime"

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
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [trainOpen, setTrainOpen] = useState(false)
  const [trainTab, setTrainTab] = useState<"chat" | "ocr">("chat")
  const [ocrDraftText, setOcrDraftText] = useState("")
  const [ocrDraftTitle, setOcrDraftTitle] = useState("")
  const [ocrBusyId, setOcrBusyId] = useState<string | null>(null)
  const [transcribingId, setTranscribingId] = useState<string | null>(null)
  const [serverSession, setServerSession] = useState<{ open: boolean; hoursLeft: number; expiresAt?: string | null } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const displayName =
    conversation.customerName && conversation.customerName !== "Unknown"
      ? conversation.customerName
      : canViewPhoneNumbers
        ? conversation.customerPhone
        : maskPhoneNumber(conversation.customerPhone, false)

  const phoneText = canViewPhoneNumbers
    ? conversation.customerPhone
    : maskPhoneNumber(conversation.customerPhone, false)

  const fallbackSession = (() => {
    if (conversation.channel && conversation.channel !== "WHATSAPP") return { open: true, hoursLeft: 24 }
    if (!conversation.sessionExpiresAt) return { open: false, hoursLeft: 0 }
    const ms = new Date(conversation.sessionExpiresAt).getTime() - Date.now()
    return { open: ms > 0, hoursLeft: Math.max(0, Math.round(ms / 3_600_000)) }
  })()

  const activeSession = serverSession ?? fallbackSession
  const sessionOpen = activeSession.open

  const loadMessages = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/messages`, { cache: "no-store" })
      const d = await res.json().catch(() => ({}))
      if (d.session && typeof d.session.open === "boolean") {
        setServerSession({ open: d.session.open, hoursLeft: Number(d.session.hoursLeft || 0), expiresAt: d.session.expiresAt ?? null })
      }
      const list: PwaMessage[] = Array.isArray(d.conversation?.messages)
        ? d.conversation.messages
        : Array.isArray(d.messages)
          ? d.messages
          : []
      setMessages(list)
      if (conversation.unreadCount > 0) {
        onConversationUpdated(conversation.id, { unreadCount: 0 })
      }
    } catch {
      // keep existing messages on transient error
    } finally {
      if (showSpinner) setLoading(false)
    }
  }, [conversation.id])

  useEffect(() => {
    setServerSession(null)
    void loadMessages(true)
  }, [conversation.id, loadMessages])

  useEffect(() => {
    if (refreshSignal > 0) {
      void loadMessages(false)
    }
  }, [refreshSignal, loadMessages])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages.length])

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault()
    if (sending) return
    const trimmed = text.trim()
    if (!trimmed && !( !isInternalNote && attachment )) return
    setSending(true)
    try {
      const body: Record<string, unknown> = {
        content: trimmed,
        direction: isInternalNote ? "INTERNAL_NOTE" : "OUTBOUND",
        senderId: staff.id,
      }
      if (!isInternalNote && attachment) {
        if (attachment.kind === "location") {
          body.location = {
            latitude: attachment.latitude,
            longitude: attachment.longitude,
            name: attachment.name,
          }
          body.type = "LOCATION"
          if (!trimmed) body.content = attachment.name || "Shared location"
        } else {
          body.type = attachment.type
          body.mediaUrl = attachment.url
          body.filename = attachment.filename
          if (!trimmed) body.content = attachment.filename || `[${attachment.type}]`
        }
      }

      const res = await fetch(`/api/conversations/${conversation.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not send message")
        return
      }
      if (data.delivered === false) {
        toast.error(data.error || "WhatsApp did not accept the message")
      }
      if (data.message) {
        setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]))
      } else {
        void loadMessages(false)
      }
      setText("")
      setAttachment(null)
      setSuggestions([])
      onConversationUpdated(conversation.id, {
        lastMessageText: String(body.content || ""),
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
  const isWhatsApp = !conversation.channel || conversation.channel === "WHATSAPP"
  const canTrainAi = hasPermission(staff, "manage_ai_assistant")

  async function runMessageOcr(m: PwaMessage) {
    if (!m.mediaUrl) return
    setOcrBusyId(m.id)
    try {
      const res = await fetch("/api/ocr/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaUrl: m.mediaUrl, filename: m.content || "attachment" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.text) {
        toast.error(data.error || "OCR could not read that attachment")
        return
      }
      setOcrDraftText(data.text)
      setOcrDraftTitle(m.content || "Chat Attachment")
      setTrainTab("ocr")
      setTrainOpen(true)
    } finally {
      setOcrBusyId(null)
    }
  }

  async function transcribeVoiceNote(m: PwaMessage) {
    if (!m.mediaUrl || transcribingId) return
    setTranscribingId(m.id)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: m.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.transcript) {
        toast.error(data.error || "Could not transcribe voice note")
        return
      }
      setMessages((prev) =>
        prev.map((row) =>
          row.id === m.id
            ? { ...row, interactiveData: { ...(row.interactiveData || {}), transcript: data.transcript } }
            : row,
        ),
      )
    } catch {
      toast.error("Transcription failed")
    } finally {
      setTranscribingId(null)
    }
  }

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
              {isWhatsApp && (() => {
                const cd = formatSessionCountdown(serverSession?.expiresAt ?? conversation.sessionExpiresAt)
                const open = cd.open || sessionOpen
                return (
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                      !open
                        ? "bg-amber-50 text-amber-700 border border-amber-200/80"
                        : cd.urgent
                          ? "bg-amber-50 text-amber-800 border border-amber-300"
                          : "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                    }`}
                  >
                    {open ? (
                      <>
                        <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${cd.urgent ? "bg-amber-500" : "bg-emerald-500"}`} />
                        <span>24h ({cd.open ? cd.label : `${activeSession.hoursLeft}h left`})</span>
                      </>
                    ) : (
                      <span>Template required</span>
                    )}
                  </span>
                )
              })()}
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
        <div className="px-3 md:px-4 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
          {canTrainAi && (
            <button
              type="button"
              onClick={() => {
                setTrainTab("chat")
                setTrainOpen(true)
              }}
              className="h-7 px-2.5 rounded-full border border-purple-200 bg-purple-50 text-[11px] font-semibold text-purple-700 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <FileScan className="h-3 w-3" />
              <span>Train AI / OCR</span>
            </button>
          )}
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 md:px-5 py-3 space-y-2.5">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center text-xs text-slate-400 py-12">No messages yet</div>
        ) : (
          messages.map((m, idx) => {
            const dayKey = messageDayKey(m.createdAt)
            const prevDayKey = idx > 0 ? messageDayKey(messages[idx - 1].createdAt) : ""
            const showDayDivider = Boolean(dayKey && dayKey !== prevDayKey)
            const dayDivider = showDayDivider ? (
              <div className="flex justify-center my-2.5">
                <span className="px-3 py-1 rounded-full bg-white/90 border border-slate-200 text-[11px] font-semibold text-slate-600 shadow-2xs">
                  {formatChatDateDivider(m.createdAt)}
                </span>
              </div>
            ) : null

            if (m.type === "SYSTEM_EVENT") {
              return (
                <div key={m.id}>
                  {dayDivider}
                  <div className="flex justify-center my-2">
                    <span className="text-[11px] text-slate-600 bg-white/90 border border-slate-200 rounded-full px-3 py-1 text-center max-w-[90%]">
                      {m.content}
                    </span>
                  </div>
                </div>
              )
            }
            const isNote = m.direction === "INTERNAL_NOTE"
            const outgoing = m.direction === "OUTBOUND"
            const hasMedia = Boolean(m.mediaUrl)
            const deletedOnWa = Boolean(m.interactiveData && (m.interactiveData as any).deletedOnWhatsApp)

            return (
              <div key={m.id}>
                {dayDivider}
                <div className={`flex ${outgoing || isNote ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[82%] md:max-w-[68%] rounded-2xl px-3 py-2 shadow-2xs ${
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
                      <div className="mb-1.5 space-y-1">
                        <MessageMedia url={m.mediaUrl} type={m.type} outgoing={outgoing} />
                        {(m.type === "AUDIO" || m.type === "VOICE") && (
                          (m.interactiveData as any)?.transcript ? (
                            <div
                              className={`text-[11px] leading-snug rounded-lg px-2.5 py-1.5 border ${
                                outgoing
                                  ? "bg-white/10 border-white/20 text-emerald-50"
                                  : "bg-slate-50 border-slate-200 text-slate-700"
                              }`}
                            >
                              <span className="font-semibold">Transcript: </span>
                              <span>{(m.interactiveData as any).transcript}</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={transcribingId === m.id}
                              onClick={() => transcribeVoiceNote(m)}
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full cursor-pointer ${
                                outgoing
                                  ? "bg-white/15 text-white hover:bg-white/25"
                                  : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                              }`}
                            >
                              {transcribingId === m.id ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <Sparkles className="h-2.5 w-2.5" />
                              )}
                              <span>Transcribe (AI)</span>
                            </button>
                          )
                        )}
                        {canTrainAi && (m.type === "IMAGE" || m.type === "DOCUMENT") && (
                          <button
                            type="button"
                            disabled={ocrBusyId === m.id}
                            onClick={() => runMessageOcr(m)}
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full cursor-pointer ${
                              outgoing
                                ? "bg-white/15 text-white hover:bg-white/25"
                                : "bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100"
                            }`}
                          >
                            {ocrBusyId === m.id ? (
                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                            ) : (
                              <FileScan className="h-2.5 w-2.5" />
                            )}
                            <span>OCR Read &amp; Train</span>
                          </button>
                        )}
                      </div>
                    )}

                    {(!hasMedia || (m.caption && m.caption.trim()) || (m.content && !["[Image]", "[Video]", "[Voice note]", "[sticker]"].includes(m.content))) && (
                      <p className="text-[13.5px] leading-snug whitespace-pre-wrap break-words">
                        {m.caption || m.content}
                      </p>
                    )}

                    <div
                      title={formatMessageFullDateTime(m.createdAt)}
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${outgoing ? "text-emerald-100" : "text-slate-400"}`}
                    >
                      {deletedOnWa && <span className="mr-1 font-semibold">Deleted on WA</span>}
                      <span>{formatMessageDateTime(m.createdAt)}</span>
                      {outgoing && (m.status === "READ" ? <CheckCheck className="h-3 w-3 text-sky-200" /> : <Check className="h-3 w-3" />)}
                    </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* AI Suggestions */}
      {suggestions.length > 0 && (
        <div className="px-3 md:px-4 py-1.5 bg-white/90 border-t border-slate-200 flex gap-1.5 overflow-x-auto no-scrollbar">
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

      {/* 24h Window Closed Banner */}
      {isWhatsApp && !sessionOpen && !isInternalNote && (
        <div className="px-3 md:px-4 py-1.5 bg-amber-50 border-t border-amber-200 text-[11px] font-medium text-amber-900 flex items-center justify-between gap-2">
          <span>24h WhatsApp window closed — use an approved Template to re-open.</span>
        </div>
      )}

      {/* Pending Attachment Preview */}
      {attachment && (
        <div className="px-3 md:px-4 py-2 bg-white border-t border-slate-200">
          <AttachmentChip attachment={attachment} onClear={() => setAttachment(null)} />
        </div>
      )}

      {/* Sticky Bottom Composer */}
      <form
        onSubmit={handleSend}
        className={`bg-white border-t border-slate-200 px-3 md:px-4 pt-2 shrink-0 ${
          embedded ? "pb-3" : "pb-[max(0.65rem,env(safe-area-inset-bottom))]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
          <div className="flex items-center gap-1.5">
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

          {!isInternalNote && (
            <div className="flex items-center gap-0.5 bg-slate-100 px-1 py-0.5 rounded-xl border border-slate-200/80">
              <CannedPicker onPick={(val) => setText(val)} />
              <ComposerAttachments onAttach={setAttachment} />
              <VoiceRecorder onRecorded={setAttachment} />
              <AiVoiceReplyButton text={text} onGenerated={setAttachment} />
              {isWhatsApp && (
                <>
                  <TemplatePicker
                    conversationId={conversation.id}
                    customerName={displayName}
                    onSent={() => void loadMessages(false)}
                  />
                  <CatalogPicker
                    conversationId={conversation.id}
                    onSent={() => void loadMessages(false)}
                  />
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              isInternalNote
                ? "Write a private team note..."
                : attachment
                  ? "Add a caption, or send directly..."
                  : `Message ${displayName}...`
            }
            className="flex-1 h-10 px-3.5 rounded-full border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || (!text.trim() && !(!isInternalNote && attachment))}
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

      <PwaTrainSheet
        open={trainOpen}
        onClose={() => setTrainOpen(false)}
        conversationId={conversation.id}
        initialTab={trainTab}
        initialOcrText={ocrDraftText}
        initialOcrTitle={ocrDraftTitle}
      />
    </div>
  )
}
