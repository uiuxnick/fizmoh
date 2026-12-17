import { NextRequest, NextResponse } from "next/server"
import { compare } from "bcryptjs"
import { raw } from "@/lib/db"
import { checkSharedRateLimit, requestIp } from "@/lib/rate-limit"
import { signMobileAccessToken, createRefreshToken } from "@/lib/mobile-auth"
import { z } from "zod"

const loginSchema = z.object({
  email: z.string().trim().optional(),
  identifier: z.string().trim().optional(),
  password: z.string().min(1),
  deviceId: z.string().optional(),
  platform: z.enum(["IOS", "ANDROID", "WEB"]).optional().default("IOS"),
})

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-fizmoh-workspace",
    },
  })
}

export async function POST(request: NextRequest) {
  const ip = requestIp(request.headers)
  const rate = await checkSharedRateLimit(`mobile-login:${ip}`, 10, 15 * 60 * 1000)
  if (!rate.allowed) {
    return NextResponse.json(
      { error: { code: "RATE_LIMITED", message: "Too many login attempts. Please try again later." } },
      { status: 429, headers: { "Retry-After": String(rate.retryAfter) } }
    )
  }

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_JSON", message: "Malformed JSON body." } },
      { status: 400 }
    )
  }

  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Valid email/phone and password are required." } },
      { status: 400 }
    )
  }

  const rawIdent = (parsed.data.identifier || parsed.data.email || "").trim()
  if (!rawIdent) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Email or phone number is required." } },
      { status: 400 }
    )
  }

  const normalizedEmail = rawIdent.toLowerCase()
  const isEmailInput = rawIdent.includes("@")
  const cleanDigits = isEmailInput ? "" : rawIdent.replace(/\D/g, "")

  const candidates = await raw.staff.findMany({
    where: {
      isActive: true,
      OR: [
        { email: { equals: normalizedEmail, mode: "insensitive" } },
        ...(cleanDigits.length >= 6
          ? [
              { phone: { contains: cleanDigits } },
              { phone: `+${cleanDigits}` },
              { phone: cleanDigits },
            ]
          : []),
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      avatar: true,
      isActive: true,
      passwordHash: true,
      memberships: {
        include: {
          tenant: {
            select: { id: true, slug: true, name: true, status: true, logoUrl: true, currency: true },
          },
        },
      },
    },
  })

  let staff: (typeof candidates)[number] | null = null
  for (const candidate of candidates) {
    if (!candidate.passwordHash?.startsWith("$2")) continue
    const ok = await compare(parsed.data.password, candidate.passwordHash).catch(() => false)
    if (ok) {
      staff = candidate
      break
    }
  }

  if (!staff) {
    return NextResponse.json(
      { error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password." } },
      { status: 401 }
    )
  }

  if (!staff.isActive) {
    return NextResponse.json(
      { error: { code: "ACCOUNT_DISABLED", message: "This account has been deactivated." } },
      { status: 403 }
    )
  }

  // Generate short-lived access token + long-lived rotated refresh token
  const accessToken = await signMobileAccessToken({
    staffId: staff.id,
    email: staff.email,
    role: staff.role,
  }, "15m")

  const { refreshToken, expiresAt: refreshExpiresAt } = await createRefreshToken(staff.id, {
    deviceId: parsed.data.deviceId,
    platform: parsed.data.platform,
    userAgent: request.headers.get("user-agent") || undefined,
  })

  // Format workspaces
  const availableWorkspaces = staff.memberships.map((m) => ({
    id: m.tenant.id,
    slug: m.tenant.slug,
    name: m.tenant.name,
    role: m.role,
    status: m.tenant.status,
    logoUrl: m.tenant.logoUrl,
    currency: m.tenant.currency,
  }))

  const primaryWorkspace = availableWorkspaces[0] || null

  const userObj = {
    id: staff.id,
    name: staff.name,
    email: staff.email,
    phone: staff.phone,
    role: staff.role,
    avatar: staff.avatar,
  }

  return NextResponse.json({
    // Standard v1 data wrapper
    data: {
      accessToken,
      tokenType: "Bearer",
      expiresIn: 900, // 15 mins in seconds
      refreshToken,
      refreshExpiresAt: refreshExpiresAt.toISOString(),
      user: userObj,
      currentWorkspace: primaryWorkspace,
      availableWorkspaces,
    },
    // Top-level aliases for direct client backward compatibility
    token: accessToken,
    accessToken,
    refreshToken,
    staff: userObj,
  })
}
