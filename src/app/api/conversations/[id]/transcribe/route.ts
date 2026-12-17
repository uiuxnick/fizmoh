import { NextRequest, NextResponse } from "next/server"
import { withErrors } from "@/lib/chat-api/legacy-guard"
import { transcribeMessageAudio } from "@/lib/voice-transcribe"

export const POST = withErrors(async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const messageId = typeof body.messageId === "string" ? body.messageId.trim() : ""
  if (!messageId) {
    return NextResponse.json({ error: "messageId is required" }, { status: 400 })
  }

  const result = await transcribeMessageAudio({ messageId, conversationId: id })
  if (!result.ok) {
    return NextResponse.json({ error: result.error || "Transcription failed" }, { status: 400 })
  }

  return NextResponse.json({
    transcript: result.transcript,
    cached: Boolean(result.cached),
  })
})
