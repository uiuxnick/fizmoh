"use client"

import { useState } from "react"
import { Bot, Check, CheckCircle2, Clock, Lock, Plus, ShieldCheck, Tag, UserCheck } from "lucide-react"
import { toast } from "sonner"
import { maskPhoneNumber } from "@/lib/permissions"
import {
  parseLabelList,
  type PwaConversation,
  type PwaLabel,
  type PwaStaffMember,
} from "./types"

interface PwaRightPanelProps {
  conversation: PwaConversation
  canViewPhoneNumbers: boolean
  labels: PwaLabel[]
  staffList: PwaStaffMember[]
  onUpdated: (patch: Partial<PwaConversation>) => void
  onLabelCreated: (label: PwaLabel) => void
}

export function PwaRightPanel({
  conversation,
  canViewPhoneNumbers,
  labels,
  staffList,
  onUpdated,
  onLabelCreated,
}: PwaRightPanelProps) {
  const [busy, setBusy] = useState(false)
  const [newLabel, setNewLabel] = useState("")

  const displayName =
    conversation.customerName && conversation.customerName !== "Unknown"
      ? conversation.customerName
      : canViewPhoneNumbers
        ? conversation.customerPhone
        : maskPhoneNumber(conversation.customerPhone, false)

  const phoneText = canViewPhoneNumbers
    ? conversation.customerPhone
    : maskPhoneNumber(conversation.customerPhone, false)

  const activeLabels = parseLabelList(conversation.labels)
  const allLabels = Array.from(new Set([...labels.map((l) => l.name), ...activeLabels]))

  async function patch(payload: Record<string, unknown>, msg?: string) {
    setBusy(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Update failed")
        return
      }
      onUpdated(data.conversation || (payload as Partial<PwaConversation>))
      if (msg) toast.success(msg)
    } finally {
      setBusy(false)
    }
  }

  async function addLabel() {
    const name = newLabel.trim()
    if (!name) return
    const res = await fetch("/api/labels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color: "#059669" }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.label) onLabelCreated(data.label)
    if (!activeLabels.includes(name)) {
      await patch({ labels: [...activeLabels, name] }, `Added "${name}"`)
    }
    setNewLabel("")
  }

  async function snooze(duration: "1h" | "3h" | "tomorrow_9am") {
    setBusy(true)
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/snooze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duration }),
      })
      if (res.ok) {
        onUpdated({ status: "SNOOZED" })
        toast.success("Conversation snoozed")
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <aside className="w-[300px] xl:w-[320px] border-l border-slate-200 bg-white h-full overflow-y-auto p-4 space-y-4 shrink-0 animate-in fade-in duration-200">
      {/* Customer Profile Card */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-emerald-50/40 border border-slate-200/80 p-4 text-center">
        <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-lg flex items-center justify-center mx-auto mb-2.5 shadow-sm">
          {(displayName.replace(/^[+]/, "")[0] || "#").toUpperCase()}
        </div>
        <h3 className="text-sm font-bold text-slate-900 truncate">{displayName}</h3>
        <div className="mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-500 font-mono">
          {!canViewPhoneNumbers && <Lock className="h-3 w-3 text-amber-600" />}
          <span>{phoneText}</span>
        </div>
        <div className="mt-2.5 flex items-center justify-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
            {conversation.channel || "WHATSAPP"}
          </span>
          {conversation.customer?.loyaltyTier && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
              {conversation.customer.loyaltyTier}
            </span>
          )}
        </div>
      </div>

      {/* Status & AI Bot */}
      <div className="rounded-2xl border border-slate-200 p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>Status</span>
          </span>
          <div className="flex gap-1">
            {["OPEN", "RESOLVED"].map((st) => (
              <button
                key={st}
                type="button"
                disabled={busy}
                onClick={() => patch({ status: st }, `Marked ${st.toLowerCase()}`)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  conversation.status === st
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {st === "OPEN" ? "Open" : "Resolved"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Bot className="h-3.5 w-3.5 text-emerald-600" />
            <span>AI Auto-Reply</span>
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ botActive: !conversation.botActive }, conversation.botActive ? "AI paused" : "AI active")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
              conversation.botActive
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {conversation.botActive ? "Active" : "Paused"}
          </button>
        </div>
      </div>

      {/* Assign Agent */}
      <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2">
        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
          <span>Assigned Agent</span>
        </div>
        <select
          value={conversation.assignedStaffId || ""}
          disabled={busy}
          onChange={(e) => patch({ assignedStaffId: e.target.value || null }, "Assignment updated")}
          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
        >
          <option value="">Unassigned (Team Pool)</option>
          {staffList.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.role.replace("_", " ")})
            </option>
          ))}
        </select>
      </div>

      {/* Labels */}
      <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Tag className="h-3.5 w-3.5 text-emerald-600" />
          <span>Labels</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {allLabels.map((name) => {
            const active = activeLabels.includes(name)
            return (
              <button
                key={name}
                type="button"
                disabled={busy}
                onClick={() =>
                  patch({
                    labels: active ? activeLabels.filter((l) => l !== name) : [...activeLabels, name],
                  })
                }
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                  active
                    ? "bg-emerald-50 text-emerald-700 border-emerald-500"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {active && <Check className="h-3 w-3" />}
                <span>{name}</span>
              </button>
            )
          })}
        </div>
        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addLabel() } }}
            placeholder="New label..."
            className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <button
            type="button"
            disabled={!newLabel.trim()}
            onClick={addLabel}
            className="h-8 px-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Snooze */}
      <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2">
        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-amber-600" />
          <span>Snooze</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => snooze("1h")}
            className="h-8 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            1h
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => snooze("3h")}
            className="h-8 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            3h
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => snooze("tomorrow_9am")}
            className="h-8 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            9 AM
          </button>
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
        <span>Tenant Isolated · Real-Time Sync</span>
      </div>
    </aside>
  )
}
