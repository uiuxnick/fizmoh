import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getWhatsAppConfig, isWhatsAppConfigured, GRAPH_API_VERSION } from "@/lib/whatsapp"
import { isAIConfigured } from "@/lib/ai"
import { getAIConfig } from "@/lib/ai-provider"
import { withErrors } from "@/lib/api-handler"
import { currentTenant } from "@/lib/tenant"
import { sessionFromRequest } from "@/lib/auth"
import { getConfigValue } from "@/lib/app-config"
import { amwalPaySource } from "@/lib/amwalpay"

/**
 * Configuration health for the admin WhatsApp Setup screen.
 * Reports whether each moving part is live, never the credential values.
 */

// Templates the platform sends automatically. A missing or unapproved one here
// means those messages silently fail to reach customers.
/**
 * The webhook fields this platform actually reads.
 *
 * A field that is not subscribed in the app's own Webhooks configuration
 * simply never arrives — Meta does not warn anybody, and the symptom is a
 * feature that appears to be broken here. `messages` is the inbox itself; the
 * other three are what a business's existing WhatsApp Business app sends when
 * their number is connected while staying live on their phone.
 */
const REQUIRED_WEBHOOK_FIELDS = [
  { field: "messages", why: "Incoming messages and delivery receipts" },
  { field: "history", why: "Chat history imported when a number in use is connected" },
  { field: "smb_app_state_sync", why: "Contacts imported from the owner's phone" },
  { field: "smb_message_echoes", why: "Replies the owner types on their own phone" },
]

/**
 * Which fields the app is subscribed to, asked of Meta directly.
 *
 * Uses an app access token — the app id and secret joined by a pipe — which is
 * the only credential that can read an app's own subscriptions. Never returns
 * the token or the secret, only field names.
 */
const APP_CACHE_TTL_MS = 15 * 60 * 1000
const PHONE_CACHE_TTL_MS = 5 * 60 * 1000

let webhookFieldsCache: { expiresAt: number; value: { subscribed: string[]; error?: string } } | null = null
let embeddedConfigCache: { expiresAt: number; value: Record<string, unknown> } | null = null
const phoneHealthCache = new Map<string, { expiresAt: number; value: Record<string, unknown> }>()

async function webhookFields(force = false): Promise<{ subscribed: string[]; error?: string }> {
  if (!force && webhookFieldsCache && webhookFieldsCache.expiresAt > Date.now()) {
    return webhookFieldsCache.value
  }
  const [appId, appSecret] = await Promise.all([
    getConfigValue("meta_app_id"),
    getConfigValue("meta_app_secret"),
  ])
  if (!appId || !appSecret) return { subscribed: [], error: "The Meta app id and secret are not set" }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(appId)}/subscriptions` +
        `?access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
      { cache: "no-store" },
    )
    const data = await response.json()
    if (!response.ok) return { subscribed: [], error: data?.error?.message || `Meta returned ${response.status}` }

    const whatsapp = (data?.data ?? []).find((o: any) => o?.object === "whatsapp_business_account")
    if (!whatsapp) return { subscribed: [], error: "This app is not subscribed to WhatsApp webhooks at all" }
    const result = { subscribed: (whatsapp.fields ?? []).map((f: any) => f?.name).filter(Boolean) }
    webhookFieldsCache = { expiresAt: Date.now() + APP_CACHE_TTL_MS, value: result }
    return result
  } catch {
    return { subscribed: [], error: "Could not reach Meta" }
  }
}

/**
 * What Meta says about the login configuration Embedded Signup is launched
 * with.
 *
 * Note: Meta's Login for Business Configuration ID is not a Graph API node
 * (querying /{configId} returns InvalidID and burns app rate limit), so we
 * validate it locally and only query /{appId} with a 15-minute cache.
 */
async function embeddedSignupConfig(force = false) {
  if (!force && embeddedConfigCache && embeddedConfigCache.expiresAt > Date.now()) {
    return embeddedConfigCache.value
  }
  const [appId, appSecret, configId] = await Promise.all([
    getConfigValue("meta_app_id"),
    getConfigValue("meta_app_secret"),
    getConfigValue("meta_config_id"),
  ])
  if (!appId || !appSecret) return { configId: configId || null, error: "The Meta app id and secret are not set" }
  if (!configId) return { configId: null, error: "No login configuration id is set" }

  const token = `${appId}|${appSecret}`
  try {
    const appRes = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(appId)}` +
        `?fields=name,link,app_domains&access_token=${encodeURIComponent(token)}`,
      { cache: "no-store" },
    )
    const app = await appRes.json()
    const result = {
      configId,
      config: /^\d+$/.test(configId) ? { id: configId, valid: true } : { error: "Invalid configuration id format" },
      app: appRes.ok ? app : { error: app?.error?.message ?? `Meta returned ${appRes.status}` },
    }
    if (appRes.ok) {
      embeddedConfigCache = { expiresAt: Date.now() + APP_CACHE_TTL_MS, value: result }
    }
    return result
  } catch {
    return { configId, error: "Could not reach Meta" }
  }
}

const REQUIRED_TEMPLATES = [
  "order_confirmation",
  "payment_received",
  "payment_rejected",
  "tour_reminder",
  "post_tour_review",
  "abandoned_cart",
]

export const GET = withErrors(async (request: NextRequest) => {
  const session = await sessionFromRequest(request)
  const tenantId = currentTenant()?.tenantId
  if (session?.kind !== "staff" || !tenantId) return NextResponse.json({ error: "Authentication and workspace context required" }, { status: 401 })
  const { searchParams } = new URL(request.url)
  const summaryOnly = searchParams.get("summary") === "1"
  const forceRefresh = searchParams.get("refresh") === "1"
  const config = await getWhatsAppConfig()
  const configured = await isWhatsAppConfigured()

  const whatsapp: Record<string, unknown> = {
    configured,
    appSecret: !!config.appSecret,
    phoneNumber: config.phoneNumber || null,
  }

  // Live check against Meta (cached 5m per tenant unless ?refresh=1) so the
  // sidebar status badge does not hammer Meta's Graph API on every tab poll.
  if (configured) {
    const cacheKey = `${tenantId}:${config.phoneNumberId}`
    const cached = !forceRefresh ? phoneHealthCache.get(cacheKey) : null
    if (cached && cached.expiresAt > Date.now()) {
      Object.assign(whatsapp, cached.value)
    } else {
      try {
        const res = await fetch(
          `https://graph.facebook.com/${GRAPH_API_VERSION}/${config.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
          { headers: { Authorization: `Bearer ${config.accessToken}` }, cache: "no-store" },
        )
        if (res.ok) {
          const data = await res.json()
          const patch = {
            phoneNumber: data.display_phone_number,
            verifiedName: data.verified_name,
            qualityRating: data.quality_rating,
          }
          Object.assign(whatsapp, patch)
          phoneHealthCache.set(cacheKey, { expiresAt: Date.now() + PHONE_CACHE_TTL_MS, value: patch })
        } else {
          const err = await res.json().catch(() => ({}))
          whatsapp.error = err?.error?.message || `Meta API error ${res.status}`
        }
      } catch {
        whatsapp.error = "Could not reach the Meta Graph API"
      }
    }
  }

  if (summaryOnly) {
    return NextResponse.json({ whatsapp })
  }

  const templates = await db.template.findMany({
    where: { tenantId, channel: "WHATSAPP" },
    select: { name: true, status: true },
  })
  const approved = new Set(templates.filter(t => t.status === "APPROVED").map(t => t.name))

  const [abandoned, reminders, reviews, campaigns] = await Promise.all([
    db.order.count({ where: { tenantId, orderStatus: "PENDING_PAYMENT", recoverySentAt: null } }),
    db.order.count({ where: { tenantId, orderStatus: "CONFIRMED", reminderSentAt: null } }),
    db.order.count({ where: { tenantId, orderStatus: "COMPLETED", reviewRequestSentAt: null } }),
    db.campaign.count({ where: { tenantId, status: "SCHEDULED" } }),
  ])

  const aiConfig = await getAIConfig()
  const aiStatus = {
    configured: await isAIConfigured(),
    provider: aiConfig.provider,
    model: aiConfig.model,
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://app.fizmoh.cloud"

  const [fields, signup, payments] = await Promise.all([
    webhookFields(forceRefresh),
    embeddedSignupConfig(forceRefresh),
    amwalPaySource().catch(() => null),
  ])

  return NextResponse.json({
    whatsapp,
    embeddedSignup: signup,
    // Where this workspace's card payments would actually land.
    payments,
    webhooks: {
      subscribed: fields.subscribed,
      error: fields.error ?? null,
      missing: REQUIRED_WEBHOOK_FIELDS
        .filter(f => !fields.subscribed.includes(f.field))
        .map(f => ({ field: f.field, why: f.why })),
    },
    ai: aiStatus,
    cron: {
      configured: !!process.env.CRON_SECRET,
      pending: { abandoned, reminders, reviews, campaigns },
    },
    templates: {
      total: templates.length,
      approved: approved.size,
      missing: REQUIRED_TEMPLATES.filter(t => !approved.has(t)),
    },
    webhookUrl: `${baseUrl}/api/whatsapp/webhook`,
  })
})
