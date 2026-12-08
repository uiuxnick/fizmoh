import type { Metadata, Viewport } from "next"

export const metadata: Metadata = {
  title: "Fizmoh Chat",
  description: "Multi-tenant WhatsApp & Social CRM Mobile PWA",
  manifest: "/m.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Fizmoh Chat",
    statusBarStyle: "default",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#059669",
}

export default function MobilePwaLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{`#fizmoh-widget-host, #fizmoh-widget-container, .fizmoh-widget-launcher { display: none !important; }`}</style>
      {children}
    </>
  )
}
