import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { withErrors } from "@/lib/api-handler"
import { sessionFromRequest } from "@/lib/auth"
import { readMedia } from "@/lib/media-store"
import { extractDocumentTextWithOcr } from "@/lib/ocr"
import { indexSource } from "@/lib/knowledge"
import { createAuditLog } from "@/lib/slots-server"

const MAX_BYTES = 12 * 1024 * 1024

export const POST = withErrors(async (request: NextRequest) => {
  const session = await sessionFromRequest(request)
  if (session?.kind !== "staff") {
    return NextResponse.json({ error: "Sign in first" }, { status: 401 })
  }

  const contentType = request.headers.get("content-type") || ""
  let buffer: Buffer | null = null
  let mimeType = "application/octet-stream"
  let filename = "document"
  let trainToKnowledge = false
  let customTitle = ""

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null)
    const file = form?.get("file")
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 })
    }
    if (file.size === 0) return NextResponse.json({ error: "File is empty" }, { status: 400 })
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "File exceeds 12 MB limit" }, { status: 413 })
    buffer = Buffer.from(await file.arrayBuffer())
    mimeType = file.type || mimeType
    filename = file.name || filename
    trainToKnowledge = String(form?.get("trainToKnowledge") || "") === "true"
    customTitle = String(form?.get("title") || "").trim()
  } else {
    const body = await request.json().catch(() => null)
    const mediaUrl = String(body?.mediaUrl || "").trim()
    filename = String(body?.filename || "attachment").trim()
    trainToKnowledge = Boolean(body?.trainToKnowledge)
    customTitle = String(body?.title || "").trim()

    if (!mediaUrl) {
      return NextResponse.json({ error: "mediaUrl or file is required" }, { status: 400 })
    }

    // Read local /api/media/<uuid.ext> directly from disk
    const mediaMatch = /^\/api\/media\/([a-f0-9-]{36}\.[a-z0-9]{1,5})$/i.exec(mediaUrl)
    if (mediaMatch) {
      const stored = await readMedia(mediaMatch[1])
      if (!stored) return NextResponse.json({ error: "Attachment file not found" }, { status: 404 })
      buffer = stored.body
      mimeType = stored.mimeType
      filename = filename || mediaMatch[1]
    } else if (/^https?:\/\//i.test(mediaUrl)) {
      const res = await fetch(mediaUrl).catch(() => null)
      if (!res || !res.ok) return NextResponse.json({ error: "Could not fetch attachment URL" }, { status: 400 })
      const arr = await res.arrayBuffer()
      if (arr.byteLength > MAX_BYTES) return NextResponse.json({ error: "File exceeds 12 MB limit" }, { status: 413 })
      buffer = Buffer.from(arr)
      mimeType = res.headers.get("content-type")?.split(";")[0] || mimeType
    } else {
      return NextResponse.json({ error: "Unsupported mediaUrl" }, { status: 400 })
    }
  }

  const extracted = await extractDocumentTextWithOcr({ buffer, mimeType, filename })
  if ("error" in extracted) {
    return NextResponse.json({ error: extracted.error }, { status: 400 })
  }

  let indexed: { sourceId: string; chunks: number } | null = null
  if (trainToKnowledge && extracted.text.trim().length >= 20) {
    const title = (customTitle || filename || "OCR Document").slice(0, 200)
    const source = await db.knowledgeSource.create({
      data: { title, type: "FILE", status: "INDEXING", createdById: session.staffId },
    })
    const res = await indexSource({ sourceId: source.id, text: extracted.text, heading: title })
    indexed = { sourceId: source.id, chunks: res.chunks }
    await createAuditLog({
      staffId: session.staffId,
      action: "ADD_KNOWLEDGE",
      entity: "KNOWLEDGE",
      entityId: source.id,
      details: JSON.stringify({ title, type: "OCR_FILE", method: extracted.method, chunks: res.chunks }),
    })
  }

  return NextResponse.json({
    text: extracted.text,
    method: extracted.method,
    provider: extracted.provider || null,
    indexed,
  })
})
