import { db } from "@/lib/db"
import { getAIConfig } from "@/lib/ai-provider"
import { readMedia } from "@/lib/media-store"

/**
 * Transcribes an audio/voice-note message with OpenAI Whisper (auto-detects
 * Arabic, English, and 50+ languages) and caches the transcript on
 * `message.interactiveData.transcript` so repeated clicks never re-bill.
 */
export async function transcribeMessageAudio(params: {
  messageId: string
  conversationId: string
}): Promise<{ ok: boolean; transcript?: string; cached?: boolean; error?: string }> {
  const msg = await db.message.findFirst({
    where: { id: params.messageId, conversationId: params.conversationId },
  })
  if (!msg) return { ok: false, error: "Message not found" }

  const existingData =
    msg.interactiveData && typeof msg.interactiveData === "object" && !Array.isArray(msg.interactiveData)
      ? (msg.interactiveData as Record<string, unknown>)
      : {}

  if (typeof existingData.transcript === "string" && existingData.transcript.trim()) {
    return { ok: true, transcript: existingData.transcript.trim(), cached: true }
  }

  if (!msg.mediaUrl) return { ok: false, error: "No audio attachment on this message" }

  const aiConfig = await getAIConfig()
  if (!aiConfig.openaiKey) {
    return { ok: false, error: "OpenAI API key is required for AI voice transcription (Settings → AI)" }
  }

  let audioBytes: Buffer | null = null
  let mimeType = "audio/ogg"
  let filename = "voice-note.ogg"

  const mediaMatch = msg.mediaUrl.match(/\/api\/media\/([^/?#]+)/)
  if (mediaMatch?.[1]) {
    const file = await readMedia(mediaMatch[1])
    if (file) {
      audioBytes = file.body
      mimeType = file.mimeType || mimeType
      filename = mediaMatch[1]
    }
  }

  if (!audioBytes) {
    try {
      const base = process.env.NEXT_PUBLIC_APP_URL || "https://app.fizmoh.cloud"
      const url = msg.mediaUrl.startsWith("http") ? msg.mediaUrl : `${base.replace(/\/$/, "")}${msg.mediaUrl}`
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!res.ok) return { ok: false, error: `Could not load audio file (HTTP ${res.status})` }
      mimeType = res.headers.get("content-type")?.split(";")[0]?.trim() || mimeType
      audioBytes = Buffer.from(await res.arrayBuffer())
    } catch (e) {
      return { ok: false, error: `Could not fetch audio: ${e instanceof Error ? e.message : "failed"}` }
    }
  }

  const form = new FormData()
  form.append("file", new Blob([new Uint8Array(audioBytes)], { type: mimeType }), filename)
  form.append("model", "whisper-1")

  const whisperRes = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${aiConfig.openaiKey}` },
    body: form,
    signal: AbortSignal.timeout(45_000),
  })
  const whisperData = await whisperRes.json().catch(() => ({}))
  if (!whisperRes.ok || typeof whisperData.text !== "string") {
    return { ok: false, error: whisperData?.error?.message || `Transcription failed (HTTP ${whisperRes.status})` }
  }

  const transcript = whisperData.text.trim()
  await db.message.update({
    where: { id: msg.id },
    data: {
      interactiveData: {
        ...existingData,
        transcript,
        transcribedAt: new Date().toISOString(),
      },
    },
  })

  return { ok: true, transcript, cached: false }
}
