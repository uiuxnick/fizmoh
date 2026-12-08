"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Bell, BellRing, CheckCheck, Download, Globe, Instagram, Layers, Loader2,
  Lock, LogOut, MessageCircle, MessageSquare, MessageSquareText, Search, Settings, ShieldCheck,
  Smartphone, Users, Volume2, Wifi,
} from "lucide-react"
import { toast } from "sonner"
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon"
import { hasPermission, maskPhoneNumber } from "@/lib/permissions"
import {
  parseLabelList,
  type PwaConversation,
  type PwaCustomer,
  type PwaLabel,
  type PwaNotification,
  type PwaStaffMember,
  type PwaStaffProfile,
  type PwaTab,
} from "./types"
import { PwaLogin } from "./pwa-login"
import { PwaChatThread } from "./pwa-chat-thread"
import { PwaSplash } from "./pwa-splash"
import { PwaRightPanel } from "./pwa-right-panel"

function timeShort(iso: string | null | undefined) {
  if (!iso) return ""
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "now"
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h`
  return `${Math.floor(hrs / 24)}d`
}

function ChannelMicro({ channel }: { channel?: string | null }) {
  switch (channel) {
    case "INSTAGRAM":
      return <Instagram className="h-2.5 w-2.5 text-pink-600" />
    case "FACEBOOK":
    case "MESSENGER":
      return <MessageCircle className="h-2.5 w-2.5 text-blue-600" />
    case "LIVE_CHAT":
    case "WEBSITE":
      return <Globe className="h-2.5 w-2.5 text-teal-600" />
    case "GROUPS":
      return <Users className="h-2.5 w-2.5 text-indigo-600" />
    default:
      return <WhatsAppIcon className="h-2.5 w-2.5 text-[#25D366]" />
  }
}

export function PwaApp() {
  const [booting, setBooting] = useState(true)
  const [splashMinDone, setSplashMinDone] = useState(false)
  const [splashRemoved, setSplashRemoved] = useState(false)
  const [staff, setStaff] = useState<PwaStaffProfile | null>(null)
  const [workspaceName, setWorkspaceName] = useState<string>("Workspace")
  const [tab, setTab] = useState<PwaTab>("chats")

  const [conversations, setConversations] = useState<PwaConversation[]>([])
  const [customers, setCustomers] = useState<PwaCustomer[]>([])
  const [notifications, setNotifications] = useState<PwaNotification[]>([])
  const [labels, setLabels] = useState<PwaLabel[]>([])
  const [staffList, setStaffList] = useState<PwaStaffMember[]>([])

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [threadRefresh, setThreadRefresh] = useState(0)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [channelFilter, setChannelFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState("all")
  const [contactSearch, setContactSearch] = useState("")
  const [sseConnected, setSseConnected] = useState(false)

  // Notification & PWA Install state
  const [pushPermission, setPushPermission] = useState<NotificationPermission | "unsupported">("default")
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [assignedOnlyAlerts, setAssignedOnlyAlerts] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [isStandalone, setIsStandalone] = useState(false)
  const audioCtxRef = useRef<AudioContext | null>(null)

  const canViewPhoneNumbers = staff
    ? (staff.canViewPhoneNumbers ?? hasPermission(staff, "view_phone_numbers"))
    : false

  const playChime = useCallback(() => {
    if (!soundEnabled) return
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctx) return
      const ctx = audioCtxRef.current || new Ctx()
      audioCtxRef.current = ctx
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(880, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.08)
      gain.gain.setValueAtTime(0.08, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.22)
      if (navigator.vibrate) navigator.vibrate(120)
    } catch {}
  }, [soundEnabled])

  const loadAll = useCallback(async () => {
    try {
      const [wsRes, convRes, custRes, notifRes, lblRes, stfRes] = await Promise.all([
        fetch("/api/workspaces", { cache: "no-store" }),
        fetch("/api/conversations", { cache: "no-store" }),
        fetch("/api/customers?limit=100", { cache: "no-store" }),
        fetch("/api/notifications", { cache: "no-store" }),
        fetch("/api/labels", { cache: "no-store" }),
        fetch("/api/staff?assignable=1", { cache: "no-store" }),
      ])
      if (wsRes.ok) {
        const d = await wsRes.json()
        if (d.current?.name) setWorkspaceName(d.current.name)
      }
      if (convRes.ok) {
        const d = await convRes.json()
        if (Array.isArray(d.conversations)) setConversations(d.conversations)
      }
      if (custRes.ok) {
        const d = await custRes.json()
        if (Array.isArray(d.customers)) setCustomers(d.customers)
      }
      if (notifRes.ok) {
        const d = await notifRes.json()
        if (Array.isArray(d.notifications)) setNotifications(d.notifications)
      }
      if (lblRes.ok) {
        const d = await lblRes.json()
        if (Array.isArray(d.labels)) setLabels(d.labels)
      }
      if (stfRes.ok) {
        const d = await stfRes.json()
        if (Array.isArray(d.staff)) setStaffList(d.staff)
      }
    } catch {}
  }, [])

  // Register Service Worker, check standalone & notification state
  useEffect(() => {
    if (typeof window === "undefined") return
    setIsStandalone(
      window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true,
    )
    if ("Notification" in window) {
      setPushPermission(Notification.permission)
    } else {
      setPushPermission("unsupported")
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e)
    }
    window.addEventListener("beforeinstallprompt", onPrompt)
    return () => window.removeEventListener("beforeinstallprompt", onPrompt)
  }, [])

  // Splash screen minimum display & smooth fade-out
  useEffect(() => {
    const t = setTimeout(() => setSplashMinDone(true), 950)
    return () => clearTimeout(t)
  }, [])

  const showSplash = booting || !splashMinDone

  useEffect(() => {
    if (showSplash) return
    const t = setTimeout(() => setSplashRemoved(true), 520)
    return () => clearTimeout(t)
  }, [showSplash])

  // Restore session on mount
  useEffect(() => {
    fetch("/api/staff/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.staff) {
          setStaff(d.staff)
          loadAll()
        }
      })
      .catch(() => {})
      .finally(() => setBooting(false))
  }, [loadAll])

  // Real-time SSE stream for instant updates & native push alerts
  useEffect(() => {
    if (!staff) return
    const es = new EventSource("/api/realtime/stream")
    es.onopen = () => setSseConnected(true)
    es.onerror = () => setSseConnected(false)
    es.onmessage = async (ev) => {
      try {
        const data = JSON.parse(ev.data)
        if (data.type === "message" || data.type === "conversation") {
          const convRes = await fetch("/api/conversations", { cache: "no-store" })
          if (convRes.ok) {
            const d = await convRes.json()
            if (Array.isArray(d.conversations)) setConversations(d.conversations)
          }
          if (selectedId && data.conversationId === selectedId) {
            setThreadRefresh((v) => v + 1)
          }
          if (data.type === "message" && data.direction === "INBOUND") {
            playChime()
            const preview = data.preview || "New customer message"
            if (document.hidden && "Notification" in window && Notification.permission === "granted") {
              navigator.serviceWorker?.ready
                .then((reg) =>
                  reg.showNotification(`${workspaceName} · New Message`, {
                    body: preview,
                    icon: "/icon-192.png",
                    badge: "/icon-192.png",
                    tag: `msg-${data.conversationId || "inbox"}`,
                    renotify: true,
                    data: { url: "/m" },
                  } as any),
                )
                .catch(() => {})
            } else {
              toast.info(preview)
            }
          }
        }
      } catch {}
    }
    return () => {
      es.close()
      setSseConnected(false)
    }
  }, [staff, selectedId, playChime, workspaceName])

  async function requestPushPermission() {
    if (!("Notification" in window)) {
      toast.error("Push notifications are not supported on this browser")
      return
    }
    const perm = await Notification.requestPermission()
    setPushPermission(perm)
    if (perm === "granted") {
      toast.success("Real-time notifications enabled")
    } else {
      toast.info("Notification permission was not granted")
    }
  }

  async function handleInstall() {
    if (installPrompt) {
      installPrompt.prompt()
      await installPrompt.userChoice.catch(() => {})
      setInstallPrompt(null)
    } else {
      toast.info("On iPhone/iPad: tap Share → Add to Home Screen. On Android: tap browser menu → Install app.")
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {})
    setStaff(null)
    setSelectedId(null)
    setConversations([])
    setCustomers([])
    setNotifications([])
  }

  async function openChatForCustomer(customer: PwaCustomer) {
    const existing = conversations.find((c) => c.customerId === customer.id)
    if (existing) {
      setSelectedId(existing.id)
      setTab("chats")
      return
    }
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        customerPhone: customer.phone,
        customerName: customer.name,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.conversation) {
      await loadAll()
      setSelectedId(data.conversation.id)
      setTab("chats")
    } else {
      toast.error("Could not open chat")
    }
  }

  async function markAllAlertsRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    })
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
  }

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return conversations.filter((c) => {
      if (channelFilter !== "all" && (c.channel || "WHATSAPP") !== channelFilter) return false
      if (statusFilter === "unread" && c.unreadCount <= 0) return false
      if (statusFilter === "open" && c.status !== "OPEN") return false
      if (statusFilter === "mine" && c.assignedStaffId !== staff?.id) return false
      if (statusFilter === "unassigned" && c.assignedStaffId) return false
      if (!q) return true
      const name = (c.customerName || "").toLowerCase()
      const msg = (c.lastMessageText || "").toLowerCase()
      const phone = canViewPhoneNumbers ? (c.customerPhone || "").toLowerCase() : ""
      return name.includes(q) || msg.includes(q) || phone.includes(q)
    })
  }, [conversations, channelFilter, statusFilter, searchQuery, staff?.id, canViewPhoneNumbers])

  const filteredCustomers = useMemo(() => {
    const q = contactSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => {
      const name = (c.name || "").toLowerCase()
      const email = (c.email || "").toLowerCase()
      const phone = canViewPhoneNumbers ? (c.phone || "").toLowerCase() : ""
      return name.includes(q) || email.includes(q) || phone.includes(q)
    })
  }, [customers, contactSearch, canViewPhoneNumbers])

  const unreadChatsCount = useMemo(
    () => conversations.filter((c) => c.unreadCount > 0).length,
    [conversations],
  )
  const unreadAlertsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  )

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId],
  )

  if (booting) {
    return (
      <>
        {!splashRemoved && <PwaSplash visible={showSplash} />}
        <div className="min-h-dvh flex items-center justify-center bg-slate-50">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        </div>
      </>
    )
  }

  if (!staff) {
    return (
      <>
        {!splashRemoved && <PwaSplash visible={showSplash} />}
        <PwaLogin
          onSuccess={(s) => {
            setStaff(s)
            loadAll()
          }}
        />
      </>
    )
  }

  const channels = [
    { key: "all", label: "All channels", icon: Layers },
    { key: "WHATSAPP", label: "WhatsApp", icon: WhatsAppIcon },
    { key: "FACEBOOK", label: "Messenger", icon: MessageCircle },
    { key: "INSTAGRAM", label: "Instagram", icon: Instagram },
    { key: "LIVE_CHAT", label: "Web Chat", icon: Globe },
    { key: "GROUPS", label: "Groups", icon: Users },
  ]

  const navItems = [
    { key: "chats" as PwaTab, label: "Chats", icon: MessageSquare, badge: unreadChatsCount },
    { key: "contacts" as PwaTab, label: "Contacts", icon: Users, badge: 0 },
    { key: "alerts" as PwaTab, label: "Alerts", icon: Bell, badge: unreadAlertsCount },
    { key: "settings" as PwaTab, label: "Settings", icon: Settings, badge: 0 },
  ]

  return (
    <>
      {!splashRemoved && <PwaSplash visible={showSplash} />}

      {/* Mobile full-screen thread overlay (< md) */}
      {selectedConversation && (
        <div className="md:hidden">
          <PwaChatThread
            conversation={selectedConversation}
            staff={staff}
            canViewPhoneNumbers={canViewPhoneNumbers}
            labels={labels}
            staffList={staffList}
            onBack={() => setSelectedId(null)}
            onConversationUpdated={(id, patch) => {
              setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
            }}
            onLabelCreated={(lbl) => setLabels((prev) => [lbl, ...prev])}
            refreshSignal={threadRefresh}
          />
        </div>
      )}

      <div className="min-h-dvh md:h-dvh md:overflow-hidden flex flex-col md:flex-row bg-slate-50 text-slate-900 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Desktop / Laptop / Tablet Left Navigation Rail */}
        <aside className="hidden md:flex md:w-[76px] xl:w-[230px] flex-col justify-between py-4 px-2 xl:px-3 bg-[#071511] text-slate-300 border-r border-emerald-950/60 shrink-0">
          <div className="flex flex-col items-center xl:items-stretch gap-5 w-full">
            <div className="flex items-center justify-center xl:justify-start gap-2.5 px-1">
              <div
                className="h-10 w-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shadow-lg shadow-emerald-950/40 shrink-0 p-1.5"
                title={`${workspaceName} · Fizmoh`}
              >
                <img src="/fizmoh-icon.png" alt="Fizmoh" className="h-full w-full object-contain" />
              </div>
              <div className="hidden xl:block min-w-0">
                <div className="text-sm font-bold text-white truncate">Fizmoh</div>
                <div className="text-[11px] text-emerald-300/80 truncate">{workspaceName}</div>
              </div>
            </div>

            <nav className="flex flex-col items-center xl:items-stretch gap-1.5 w-full">
              {navItems.map((item) => {
                const Icon = item.icon
                const active = tab === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className={`relative w-full py-2.5 xl:px-3 rounded-2xl flex flex-col xl:flex-row items-center justify-center xl:justify-between gap-1 xl:gap-2.5 transition-all duration-150 cursor-pointer ${
                      active
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-950/40"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <div className="flex flex-col xl:flex-row items-center gap-1 xl:gap-2.5">
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="text-[10px] xl:text-xs font-semibold">{item.label}</span>
                    </div>
                    {item.badge > 0 && (
                      <span className="md:absolute md:top-1.5 md:right-2.5 xl:static min-w-4 h-4 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="flex flex-col items-center xl:items-stretch gap-2.5">
            <div
              className="flex items-center justify-center xl:justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10"
              title={sseConnected ? "Real-time SSE Connected" : "Syncing"}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className={`h-2 w-2 rounded-full shrink-0 ${sseConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
                <span className="hidden xl:inline text-xs font-semibold text-white truncate">{staff.name}</span>
              </div>
              <span className="hidden xl:inline text-[10px] font-semibold text-emerald-300">
                {sseConnected ? "Live" : "Sync"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="h-10 w-full rounded-xl text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 flex items-center justify-center xl:justify-start xl:px-3 gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="hidden xl:inline text-xs font-semibold">Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Content Area (Responsive: Split Pane on Tablet/PC for Chats, Centered Cards for Other Tabs) */}
        <div className="flex-1 flex flex-col md:flex-row min-w-0 md:h-full md:overflow-hidden">
          {/* Left / Middle Column (List + Mobile Header) */}
          <div
            className={`flex flex-col min-w-0 bg-slate-50 ${
              tab === "chats"
                ? "w-full md:w-[340px] lg:w-[390px] md:border-r md:border-slate-200 md:h-full md:bg-white shrink-0"
                : "flex-1 md:h-full md:overflow-y-auto"
            }`}
          >
            {/* Top Native Header */}
            <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 pt-[env(safe-area-inset-top)] md:pt-0 shrink-0">
              <div className="h-14 px-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold truncate">
                    {workspaceName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                    <span className={`h-2 w-2 rounded-full ${sseConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-400"}`} />
                    {sseConnected ? "Live" : "Syncing"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {tab === "chats" && (
                    <button
                      type="button"
                      onClick={() => setSearchOpen((v) => !v)}
                      className="h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                      aria-label="Search chats"
                    >
                      <Search className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab("alerts")}
                    className="md:hidden relative h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                    aria-label="Alerts"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadAlertsCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadAlertsCount > 9 ? "9+" : unreadAlertsCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Chats Filter Bar */}
              {tab === "chats" && (
                <div className="px-4 pb-2.5 space-y-2">
                  {searchOpen && (
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={canViewPhoneNumbers ? "Search name, message, or phone..." : "Search name or message..."}
                      className="w-full h-9 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white animate-in fade-in duration-150"
                    />
                  )}
                  <div className="flex items-center gap-1.5">
                    {channels.map((ch) => {
                      const Icon = ch.icon
                      const active = channelFilter === ch.key
                      return (
                        <button
                          key={ch.key}
                          type="button"
                          title={ch.label}
                          aria-label={ch.label}
                          onClick={() => setChannelFilter(ch.key)}
                          className={`flex-1 h-8 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                            active
                              ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[
                      { key: "all", label: `All ${conversations.length}` },
                      { key: "unread", label: `Unread ${unreadChatsCount}` },
                      { key: "open", label: "Open" },
                      { key: "mine", label: "Mine" },
                      { key: "unassigned", label: "Unassigned" },
                    ].map((st) => (
                      <button
                        key={st.key}
                        type="button"
                        onClick={() => setStatusFilter(st.key)}
                        className={`h-7 px-3 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                          statusFilter === st.key
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </header>

            {/* Tab Content */}
            <main className={`flex-1 ${tab === "chats" ? "md:overflow-y-auto" : "md:max-w-4xl md:mx-auto md:w-full"}`}>
              {tab === "chats" && (
                <div className="divide-y divide-slate-100 bg-white">
                  {filteredConversations.length === 0 ? (
                    <div className="text-center py-16 px-6 text-sm text-slate-400">No conversations found</div>
                  ) : (
                    filteredConversations.map((c) => {
                      const name =
                        c.customerName && c.customerName !== "Unknown"
                          ? c.customerName
                          : canViewPhoneNumbers
                            ? c.customerPhone
                            : maskPhoneNumber(c.customerPhone, false)
                      const initial = (name.replace(/^[+]/, "")[0] || "#").toUpperCase()
                      const rowLabels = parseLabelList(c.labels).slice(0, 2)
                      const isSelected = selectedId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedId(c.id)}
                          className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-emerald-50/70 md:border-l-4 md:border-l-emerald-600"
                              : "hover:bg-slate-50 active:bg-slate-100"
                          }`}
                        >
                          <div className="relative h-11 w-11 rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
                            {initial}
                            <span className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-white border border-slate-200 flex items-center justify-center">
                              <ChannelMicro channel={c.channel} />
                            </span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 truncate">{name}</span>
                              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                {timeShort(c.lastMessageAt)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <span className="text-xs text-slate-500 truncate">{c.lastMessageText || "No messages"}</span>
                              {c.unreadCount > 0 && (
                                <span className="min-w-5 h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                                  {c.unreadCount}
                                </span>
                              )}
                            </div>
                            {rowLabels.length > 0 && (
                              <div className="flex items-center gap-1 mt-1">
                                {rowLabels.map((lbl) => (
                                  <span
                                    key={lbl}
                                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                                  >
                                    {lbl}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              )}

              {tab === "contacts" && (
                <div className="p-4 md:p-6 space-y-3 animate-in fade-in duration-200">
                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      placeholder={canViewPhoneNumbers ? "Search name, phone, or email..." : "Search name or email..."}
                      className="w-full h-10 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filteredCustomers.map((c) => {
                      const phone = canViewPhoneNumbers ? c.phone : maskPhoneNumber(c.phone, false)
                      const initial = ((c.name || phone).replace(/^[+]/, "")[0] || "#").toUpperCase()
                      return (
                        <div
                          key={c.id}
                          className="rounded-2xl bg-white border border-slate-200 p-3 flex items-center gap-3 hover:border-emerald-300 transition-colors"
                        >
                          <div className="h-10 w-10 rounded-full bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                            {initial}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-slate-900 truncate">{c.name || "Unknown"}</span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                {c.loyaltyTier}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                              {!canViewPhoneNumbers && <Lock className="h-3 w-3 text-amber-600 shrink-0" />}
                              <span>{phone}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openChatForCustomer(c)}
                            className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Chat</span>
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {tab === "alerts" && (
                <div className="p-4 md:p-6 space-y-3 animate-in fade-in duration-200">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <BellRing className="h-5 w-5 text-emerald-700 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-emerald-900">
                          {pushPermission === "granted" ? "Real-Time Push Active" : "Enable Push Alerts"}
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          Instant alerts for new chats & assignments
                        </div>
                      </div>
                    </div>
                    {pushPermission !== "granted" ? (
                      <button
                        type="button"
                        onClick={requestPushPermission}
                        className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Enable
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={markAllAlertsRead}
                        className="text-xs font-semibold text-emerald-800 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {notifications.length === 0 ? (
                      <div className="text-center py-12 text-xs text-slate-400">No alerts yet</div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-2xl border p-3.5 bg-white ${n.isRead ? "border-slate-200" : "border-emerald-300 bg-emerald-50/30"}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">{n.title}</span>
                            <span className="text-[10px] text-slate-400">{timeShort(n.createdAt)}</span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1">{n.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === "settings" && (
                <div className="p-4 md:p-6 space-y-4 animate-in fade-in duration-200">
                  <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center gap-3.5">
                    <div className="h-12 w-12 rounded-2xl bg-emerald-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
                      {(staff.name[0] || "A").toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{staff.name}</div>
                      <div className="text-xs text-slate-500 truncate">{workspaceName} · {staff.role.replace("_", " ")}</div>
                      {!canViewPhoneNumbers && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          <Lock className="h-2.5 w-2.5" /> Phone Masking Active
                        </span>
                      )}
                    </div>
                  </div>

                  {!isStandalone && (
                    <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Smartphone className="h-6 w-6 shrink-0" />
                        <div>
                          <div className="text-sm font-bold">Install Fizmoh</div>
                          <div className="text-[11px] text-emerald-100">Install on Phone, Tablet, Laptop or Desktop</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleInstall}
                        className="h-9 px-3.5 rounded-xl bg-white text-emerald-700 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Install</span>
                      </button>
                    </div>
                  )}

                  <div className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100">
                    <div className="p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Bell className="h-4 w-4 text-emerald-600" />
                        <div>
                          <div className="text-sm font-semibold text-slate-900">Push Notifications</div>
                          <div className="text-[11px] text-slate-500">Status: {pushPermission}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={requestPushPermission}
                        className="h-8 px-3 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold cursor-pointer"
                      >
                        {pushPermission === "granted" ? "Active" : "Enable"}
                      </button>
                    </div>
                    <label className="p-3.5 flex items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-2.5">
                        <Volume2 className="h-4 w-4 text-emerald-600" />
                        <span className="text-sm font-semibold text-slate-900">Sound & Vibration</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => setSoundEnabled(e.target.checked)}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </label>
                    <label className="p-3.5 flex items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        <span className="text-sm font-semibold text-slate-900">Assigned to Me Only</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={assignedOnlyAlerts}
                        onChange={(e) => setAssignedOnlyAlerts(e.target.checked)}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </label>
                    <div className="p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Wifi className="h-4 w-4 text-emerald-600" />
                        <span className="text-sm font-semibold text-slate-900">Real-Time Sync</span>
                      </div>
                      <span className={`text-xs font-semibold ${sseConnected ? "text-emerald-600" : "text-amber-600"}`}>
                        {sseConnected ? "Connected" : "Reconnecting"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full h-11 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </main>
          </div>

          {/* Right Split-Pane Chat Thread + CRM Context Panel for Tablet / Laptop / PC (md+) */}
          {tab === "chats" && (
            <div className="hidden md:flex flex-1 h-full min-w-0 bg-[#f5f3ef]">
              {selectedConversation ? (
                <>
                  <div className="flex-1 min-w-0 h-full">
                    <PwaChatThread
                      embedded
                      conversation={selectedConversation}
                      staff={staff}
                      canViewPhoneNumbers={canViewPhoneNumbers}
                      labels={labels}
                      staffList={staffList}
                      onBack={() => setSelectedId(null)}
                      onConversationUpdated={(id, patch) => {
                        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
                      }}
                      onLabelCreated={(lbl) => setLabels((prev) => [lbl, ...prev])}
                      refreshSignal={threadRefresh}
                    />
                  </div>
                  <div className="hidden lg:block h-full">
                    <PwaRightPanel
                      conversation={selectedConversation}
                      canViewPhoneNumbers={canViewPhoneNumbers}
                      labels={labels}
                      staffList={staffList}
                      onUpdated={(patch) => {
                        setConversations((prev) =>
                          prev.map((c) => (c.id === selectedConversation.id ? { ...c, ...patch } : c)),
                        )
                      }}
                      onLabelCreated={(lbl) => setLabels((prev) => [lbl, ...prev])}
                    />
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center animate-in fade-in duration-300">
                  <div className="h-20 w-20 rounded-3xl bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center mb-4">
                    <MessageSquareText className="h-10 w-10 text-emerald-600" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">{workspaceName} Inbox</h2>
                  <p className="text-xs text-slate-500 max-w-xs mt-1 leading-relaxed">
                    Select a conversation on the left to reply, attach photos or documents, manage labels, assign agents, or trigger AI suggestions.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mobile Bottom Tab Bar (< md) */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
          <div className="h-14 grid grid-cols-4">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = tab === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    active ? "text-emerald-600" : "text-slate-400"
                  }`}
                >
                  <div className="relative">
                    <Icon className="h-5 w-5" />
                    {item.badge > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-4 h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-semibold">{item.label}</span>
                </button>
              )
            })}
          </div>
        </nav>
      </div>
    </>
  )
}
