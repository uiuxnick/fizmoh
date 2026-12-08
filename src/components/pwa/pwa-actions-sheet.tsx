"use client"

import { useState } from "react"
import { Bot, Check, CheckCircle2, Clock, Plus, Tag, UserCheck, X } from "lucide-react"
import { toast } from "sonner"
import { parseLabelList, type PwaConversation, type PwaLabel, type PwaStaffMember } from "./types"

interface PwaActionsSheetProps {
  open: boolean
  onClose: () => void
  conversation: PwaConversation
  labels: PwaLabel[]
  staffList: PwaStaffMember[]
  onUpdated: (patch: Partial<PwaConversation>) => void
  onLabelCreated: (label: PwaLabel) => void
}

export function PwaActionsSheet({
  open,
  onClose,
  conversation,
  labels,
  staffList,
  onUpdated,
  onLabelCreated,
}: PwaActionsSheetProps) {
  const [busy, setBusy] = useState(false)
  const [newLabel, setNewLabel] = useState("")
  const [creatingLabel, setCreatingLabel] = useState(false)

  if (!open) return null

  const activeLabels = parseLabelList(conversation.labels)
  const allLabelNames = Array.from(new Set([...labels.map((l) => l.name), ...activeLabels]))

  async function patchConversation(payload: Record<string, unknown>, successMsg?: string) {
    setBusy(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not update conversation")
        return
      }
      onUpdated(data.conversation || (payload as Partial<PwaConversation>))
      if (successMsg) toast.success(successMsg)
    } catch {
      toast.error("Network error")
    } finally {
      setBusy(false)
    }
  }

  async function toggleLabel(labelName: string) {
    const next = activeLabels.includes(labelName)
      ? activeLabels.filter((l) => l !== labelName)
      : [...activeLabels, labelName]
    await patchConversation({ labels: next })
  }

  async function createAndAttachLabel() {
    const name = newLabel.trim()
    if (!name) return
    setCreatingLabel(true)
    try {
      const res = await fetch("/api/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color: "#059669" }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.label) {
        onLabelCreated(data.label)
      }
      if (!activeLabels.includes(name)) {
        await patchConversation({ labels: [...activeLabels, name] }, `Added "${name}"`)
      }
      setNewLabel("")
    } finally {
      setCreatingLabel(false)
    }
  }

  async function snooze(duration: "1h" | "3h" | "tomorrow_9am") {
    setBusy(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/snooze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duration }),
      })
      if (!res.ok) {
        toast.error("Could not snooze chat")
        return
      }
      onUpdated({ status: "SNOOZED" })
      toast.success("Conversation snoozed")
      onClose()
    } finally {
      setBusy(false)
    }
  }

  async function unsnooze() {
    setBusy(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/snooze`, { method: "DELETE" })
      if (!res.ok) return
      onUpdated({ status: "OPEN", snoozedUntil: null })
      toast.success("Conversation reopened")
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const isResolved = conversation.status === "RESOLVED"

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl max-h-[85dvh] flex flex-col pb-[max(1rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-1 flex justify-center">
          <div className="h-1 w-9 rounded-full bg-slate-300" />
        </div>
        <div className="flex items-center justify-between px-5 py-2.5 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">Conversation Actions</h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-5">
          {/* Labels */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              <Tag className="h-3.5 w-3.5 text-emerald-600" />
              <span>Labels</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {allLabelNames.map((name) => {
                const selected = activeLabels.includes(name)
                return (
                  <button
                    key={name}
                    type="button"
                    disabled={busy}
                    onClick={() => toggleLabel(name)}
                    className={`h-8 px-3 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
                      selected
                        ? "bg-emerald-50 text-emerald-700 border-emerald-500"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {selected && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                    <span>{name}</span>
                  </button>
                )
              })}
            </div>
            <div className="flex gap-2 mt-2.5">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); createAndAttachLabel() } }}
                placeholder="New label name..."
                className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
              />
              <button
                type="button"
                disabled={creatingLabel || !newLabel.trim()}
                onClick={createAndAttachLabel}
                className="h-9 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Assign Agent */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Assign Agent</span>
            </div>
            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              <button
                type="button"
                disabled={busy}
                onClick={() => patchConversation({ assignedStaffId: null }, "Moved to Team Pool")}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800">Unassigned (Team Pool)</div>
                  <div className="text-[11px] text-slate-400">Visible to all workspace agents</div>
                </div>
                {!conversation.assignedStaffId && <Check className="h-4 w-4 text-emerald-600" />}
              </button>
              {staffList.map((member) => {
                const selected = conversation.assignedStaffId === member.id
                return (
                  <button
                    key={member.id}
                    type="button"
                    disabled={busy}
                    onClick={() => patchConversation({ assignedStaffId: member.id }, `Assigned to ${member.name}`)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{member.name}</div>
                      <div className="text-[11px] text-slate-400">{member.role.replace("_", " ")}</div>
                    </div>
                    {selected && <Check className="h-4 w-4 text-emerald-600" />}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Snooze */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              <span>Snooze Reminder</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => snooze("1h")}
                className="h-9 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                1 Hour
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => snooze("3h")}
                className="h-9 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                3 Hours
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => snooze("tomorrow_9am")}
                className="h-9 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tomorrow 9 AM
              </button>
            </div>
            {conversation.status === "SNOOZED" && (
              <button
                type="button"
                disabled={busy}
                onClick={unsnooze}
                className="mt-2 w-full h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold cursor-pointer"
              >
                Wake Up / Unsnooze Now
              </button>
            )}
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await patchConversation(
                  { status: isResolved ? "OPEN" : "RESOLVED" },
                  isResolved ? "Conversation reopened" : "Marked as resolved",
                )
                onClose()
              }}
              className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isResolved ? "Reopen Chat" : "Mark Resolved"}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                patchConversation(
                  { botActive: !conversation.botActive },
                  conversation.botActive ? "AI Assistant paused" : "AI Assistant resumed",
                )
              }
              className="h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bot className="h-4 w-4 text-emerald-600" />
              <span>{conversation.botActive ? "Pause AI Bot" : "Resume AI Bot"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
