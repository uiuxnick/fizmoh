"use client"

import { MessageSquareText, Sparkles } from "lucide-react"

interface PwaSplashProps {
  visible: boolean
}

export function PwaSplash({ visible }: PwaSplashProps) {
  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-[#061210] via-[#064e3b] to-[#047857] text-white transition-all duration-500 ease-out ${
        visible ? "opacity-100 scale-100 pointer-events-auto" : "opacity-0 scale-105 pointer-events-none"
      }`}
    >
      {/* Ambient background glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl animate-pulse" />
        <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-teal-300/15 blur-3xl animate-pulse" />
      </div>

      {/* Center Emblem */}
      <div className="relative flex items-center justify-center mb-6">
        <span className="absolute h-28 w-28 rounded-full border border-emerald-300/30 animate-ping [animation-duration:2.2s]" />
        <span className="absolute h-24 w-24 rounded-full bg-emerald-400/20 animate-pulse" />
        <div className="relative h-20 w-20 rounded-3xl bg-white/15 backdrop-blur-md border border-white/25 shadow-2xl flex items-center justify-center p-3">
          <img src="/fizmoh-icon.png" alt="Fizmoh" className="h-full w-full object-contain drop-shadow" />
        </div>
      </div>

      {/* Brand Title */}
      <div className="relative text-center space-y-2.5">
        <div className="inline-flex items-center rounded-2xl bg-white px-4 py-2 shadow-xl mx-auto">
          <img src="/brand/fizmoh-mascot-logo.webp" alt="Fizmoh" className="h-12 w-auto object-contain" />
        </div>
        <div className="block">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold tracking-wide text-emerald-100">
            <Sparkles className="h-3 w-3 text-emerald-300" />
            <span>Omnichannel Team Inbox</span>
          </div>
        </div>
        <p className="text-xs text-emerald-100/80 font-medium">WhatsApp · Instagram · Messenger · Web</p>
      </div>

      {/* Animated Loading Bar */}
      <div className="relative mt-8 w-44 h-1.5 rounded-full bg-white/15 overflow-hidden">
        <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-300 via-white to-teal-200 animate-[splashSlide_1.1s_ease-in-out_infinite]" />
      </div>

      <style jsx>{`
        @keyframes splashSlide {
          0% {
            transform: translateX(-100%);
          }
          100% {
            transform: translateX(220%);
          }
        }
      `}</style>
    </div>
  )
}
