"use client"

import { useState } from "react"
import { Eye, EyeOff, KeyRound, Loader2, Lock, Mail, MessageSquareText, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import type { PwaStaffProfile } from "./types"

interface PwaLoginProps {
  onSuccess: (staff: PwaStaffProfile) => void
}

export function PwaLogin({ onSuccess }: PwaLoginProps) {
  const [mode, setMode] = useState<"password" | "otp">("password")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState("")
  const [busy, setBusy] = useState(false)

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) return
    setBusy(true)
    try {
      const res = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.staff) {
        toast.error(data.error || "Invalid credentials")
        return
      }
      onSuccess(data.staff)
    } catch {
      toast.error("Could not reach the server")
    } finally {
      setBusy(false)
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setBusy(true)
    try {
      const res = await fetch("/api/auth/staff-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email.trim(), channel: "email" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not send code")
        return
      }
      setOtpSent(true)
      toast.success("If that account exists, a code has been sent")
    } catch {
      toast.error("Could not reach the server")
    } finally {
      setBusy(false)
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || !otp.trim()) return
    setBusy(true)
    try {
      const res = await fetch("/api/auth/staff-verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email.trim(), otp: otp.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.staff) {
        toast.error(data.error || "Invalid verification code")
        return
      }
      onSuccess(data.staff)
    } catch {
      toast.error("Could not reach the server")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-center">
        {/* Hero Card */}
        <div className="rounded-3xl bg-gradient-to-br from-[#064e3b] via-emerald-700 to-teal-800 p-6 text-white shadow-lg shadow-emerald-900/15 mb-5">
          <div className="flex items-center justify-between gap-3 mb-3.5">
            <div className="inline-flex items-center rounded-2xl bg-white px-3.5 py-1.5 shadow-sm">
              <img src="/brand/fizmoh-mascot-logo.webp" alt="Fizmoh" className="h-11 w-auto object-contain" />
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white/15 backdrop-blur border border-white/20 text-[11px] font-semibold tracking-wide text-emerald-50">
              Inbox
            </span>
          </div>
          <p className="text-sm text-emerald-50/95 leading-relaxed">
            Sign in to your Fizmoh workspace to manage live WhatsApp, Instagram, Messenger &amp; Web conversations anywhere.
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 mb-5">
            <button
              type="button"
              onClick={() => { setMode("password"); setOtpSent(false) }}
              className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === "password" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
              }`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => setMode("otp")}
              className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === "otp" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
              }`}
            >
              OTP Code
            </button>
          </div>

          {mode === "password" ? (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email or Phone</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@yourcompany.com"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Sign In</span>
              </button>
            </form>
          ) : !otpSent ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Work Email</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@yourcompany.com"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Send 6-Digit Code</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Verification Code</label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="123456"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm tracking-widest font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setOtpSent(false); setOtp("") }}
                  className="h-11 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Verify & Sign In</span>
                </button>
              </div>
            </form>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-center">
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Secured by Fizmoh Cloud • Role &amp; Privacy Protected</span>
            </div>
            <div className="flex items-center justify-center gap-3 text-[11px] text-slate-400">
              <a href="/terms" target="_blank" rel="noreferrer" className="hover:text-emerald-700 underline underline-offset-2">Terms</a>
              <span>•</span>
              <a href="/privacy" target="_blank" rel="noreferrer" className="hover:text-emerald-700 underline underline-offset-2">Privacy</a>
              <span>•</span>
              <a href="/data-deletion" target="_blank" rel="noreferrer" className="hover:text-emerald-700 underline underline-offset-2">Data Deletion</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
