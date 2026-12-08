"use client"

import { useEffect, useRef, useState } from "react"
import { BookOpenCheck, Check, FileScan, Loader2, Sparkles, Upload, X } from "lucide-react"
import { toast } from "sonner"

interface CandidateFact {
  question: string
  answer: string
  topic?: string
  confidence?: number
}

interface PwaTrainSheetProps {
  open: boolean
  onClose: () => void
  conversationId: string
  initialTab?: "chat" | "ocr"
  initialOcrText?: string
  initialOcrTitle?: string
}

export function PwaTrainSheet({
  open,
  onClose,
  conversationId,
  initialTab = "chat",
  initialOcrText = "",
  initialOcrTitle = "",
}: PwaTrainSheetProps) {
  const [tab, setTab] = useState<"chat" | "ocr">(initialTab)
  const [analyzing, setAnalyzing] = useState(false)
  const [candidates, setCandidates] = useState<CandidateFact[]>([])
  const [selected, setSelected] = useState<Record<number, boolean>>({})
  const [savingChat, setSavingChat] = useState(false)

  const [ocrTitle, setOcrTitle] = useState(initialOcrTitle)
  const [ocrText, setOcrText] = useState(initialOcrText)
  const [ocrMethod, setOcrMethod] = useState<string | null>(null)
  const [runningOcr, setRunningOcr] = useState(false)
  const [savingOcr, setSavingOcr] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    if (initialOcrText) setOcrText(initialOcrText)
    if (initialOcrTitle) setOcrTitle(initialOcrTitle)
  }, [open, initialTab, initialOcrText, initialOcrTitle])

  useEffect(() => {
    if (!open || tab !== "chat") return
    let active = true
    setAnalyzing(true)
    fetch(`/api/conversations/${conversationId}/train`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return
        const list: CandidateFact[] = Array.isArray(d.candidates) ? d.candidates : []
        setCandidates(list)
        const nextSel: Record<number, boolean> = {}
        list.forEach((_, idx) => { nextSel[idx] = true })
        setSelected(nextSel)
      })
      .catch(() => {})
      .finally(() => { if (active) setAnalyzing(false) })
    return () => { active = false }
  }, [open, tab, conversationId])

  if (!open) return null

  async function saveChatLearnings() {
    const chosen = candidates.filter((_, idx) => selected[idx])
    if (chosen.length === 0) {
      toast.info("Select at least one Q&A fact to train")
      return
    }
    setSavingChat(true)
    try {
      const res = await fetch(`/api/conversations/${conversationId}/train`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnings: chosen }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not save training")
        return
      }
      toast.success(`Trained AI with ${chosen.length} facts (${data.chunkCount || chosen.length} chunks)`)
      onClose()
    } finally {
      setSavingChat(false)
    }
  }

  async function handleOcrUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setRunningOcr(true)
    setOcrTitle(file.name)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/ocr/extract", { method: "POST", body: form })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.text) {
        toast.error(data.error || "OCR could not read that file")
        return
      }
      setOcrText(data.text)
      setOcrMethod(data.method || "ocr")
      toast.success("Document text extracted via inbuilt OCR")
    } finally {
      setRunningOcr(false)
    }
  }

  async function saveOcrTraining() {
    if (ocrText.trim().length < 20) {
      toast.error("Please extract or enter at least 20 characters to train")
      return
    }
    setSavingOcr(true)
    try {
      const blob = new Blob([ocrText], { type: "text/plain" })
      const file = new File([blob], `${(ocrTitle || "ocr-training").replace(/\.[^.]+$/, "")}.txt`, {
        type: "text/plain",
      })
      const form = new FormData()
      form.append("file", file)
      form.append("title", ocrTitle || "OCR Document")
      const res = await fetch("/api/knowledge/upload", { method: "POST", body: form })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not index knowledge")
        return
      }
      toast.success(`Trained AI Knowledge Base (${data.chunks || 1} chunks)`)
      onClose()
    } finally {
      setSavingOcr(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/50 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-xl bg-white rounded-t-3xl md:rounded-3xl border border-slate-200 shadow-2xl max-h-[88dvh] flex flex-col pb-[max(1rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-purple-600" />
            <h3 className="text-base font-bold text-slate-900">AI Training & Inbuilt OCR</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setTab("chat")}
              className={`h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === "chat" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
              }`}
            >
              <BookOpenCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Train from Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("ocr")}
              className={`h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === "ocr" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
              }`}
            >
              <FileScan className="h-3.5 w-3.5 text-purple-600" />
              <span>OCR & Docs (Advanced)</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {tab === "chat" ? (
            analyzing ? (
              <div className="py-12 flex flex-col items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                <span>Analyzing conversation for Q&amp;A and business facts...</span>
              </div>
            ) : candidates.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No new Q&amp;A facts detected in this chat yet. Switch to <strong>OCR &amp; Docs</strong> to upload documents or images!
              </div>
            ) : (
              candidates.map((item, idx) => {
                const isOn = Boolean(selected[idx])
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelected((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                    className={`w-full text-left rounded-2xl border p-3.5 transition-all cursor-pointer ${
                      isOn ? "border-emerald-500 bg-emerald-50/40" : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{item.question}</span>
                      <span
                        className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 ${
                          isOn ? "bg-emerald-600 text-white" : "border border-slate-300"
                        }`}
                      >
                        {isOn && <Check className="h-3 w-3" />}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5">{item.answer}</p>
                  </button>
                )
              })
            )
          ) : (
            <div className="space-y-3">
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,image/*,.txt,.md,.csv,.html"
                onChange={handleOcrUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={runningOcr}
                onClick={() => fileRef.current?.click()}
                className="w-full py-4 px-4 rounded-2xl border-2 border-dashed border-purple-200 bg-purple-50/40 hover:bg-purple-50 flex flex-col items-center gap-1.5 text-center cursor-pointer"
              >
                {runningOcr ? (
                  <Loader2 className="h-6 w-6 animate-spin text-purple-600" />
                ) : (
                  <Upload className="h-6 w-6 text-purple-600" />
                )}
                <span className="text-xs font-bold text-slate-800">
                  {runningOcr ? "Running Inbuilt OCR..." : "Upload Scanned PDF, Image, Price List or Doc"}
                </span>
                <span className="text-[11px] text-slate-500">
                  Supports English &amp; Arabic OCR · PDF, PNG, JPG, WEBP, TXT, CSV
                </span>
              </button>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-600">Document Title</label>
                  {ocrMethod && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                      Method: {ocrMethod}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={ocrTitle}
                  onChange={(e) => setOcrTitle(e.target.value)}
                  placeholder="e.g. 2026 Price Catalog"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Extracted Text (Editable before training)
                </label>
                <textarea
                  rows={6}
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  placeholder="Extracted OCR text will appear here..."
                  className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 pt-2">
          {tab === "chat" ? (
            <button
              type="button"
              disabled={savingChat || analyzing || candidates.length === 0}
              onClick={saveChatLearnings}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {savingChat && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save Selected to AI Knowledge Base</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={savingOcr || runningOcr || ocrText.trim().length < 20}
              onClick={saveOcrTraining}
              className="w-full h-11 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {savingOcr && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Train AI with Extracted Document</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
