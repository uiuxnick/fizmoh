import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { withErrors } from "@/lib/api-handler"
import { sessionFromRequest } from "@/lib/auth"
import { indexSource } from "@/lib/knowledge"
import { extractDocumentTextWithOcr } from "@/lib/ocr"
import { createAuditLog } from "@/lib/slots-server"

const MAX_BYTES = 12 * 1024 * 1024

export const POST = withErrors(async (request: NextRequest) => {
  const session = await sessionFromRequest(request)
  if (session?.kind !== "staff") return NextResponse.json({ error: "Sign in first" }, { status: 401 })

  const form = await request.formData().catch(() => null)
  const file = form?.get("file")
  if (!(file instanceof File)) return NextResponse.json({ error: "No file was uploaded" }, { status: 400 })
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "That file is larger than 12 MB" }, { status: 400 })
  if (file.size === 0) return NextResponse.json({ error: "That file is empty" }, { status: 400 })

  const bytes = Buffer.from(await file.arrayBuffer())
  const extracted = await extractDocumentTextWithOcr({
    buffer: bytes,
    mimeType: file.type,
    filename: file.name,
  })
  if ("error" in extracted) return NextResponse.json({ error: extracted.error }, { status: 400 })
  if (extracted.text.trim().length < 20) {
    return NextResponse.json({ error: "There is almost no readable text in that file" }, { status: 400 })
  }

  const title = (form?.get("title") as string | null)?.trim() || file.name
  const source = await db.knowledgeSource.create({
    data: { title: title.slice(0, 200), type: "FILE", status: "INDEXING", createdById: session.staffId },
  })
  const result = await indexSource({ sourceId: source.id, text: extracted.text, heading: title })

  await createAuditLog({
    staffId: session.staffId, action: "ADD_KNOWLEDGE", entity: "KNOWLEDGE", entityId: source.id,
    details: JSON.stringify({ title, type: "FILE", ocrMethod: extracted.method, chunks: result.chunks }),
  })

  return NextResponse.json({ source: await db.knowledgeSource.findUnique({ where: { id: source.id } }), ocrMethod: extracted.method, ...result }, { status: 201 })
})
