import { getAIConfig, anthropicClient, openaiClient, activeKey } from "@/lib/ai-provider"
import { htmlToText } from "@/lib/knowledge"

export type OcrMethod = "text" | "pdf_text" | "vision_ocr"

export interface OcrResult {
  text: string
  method: OcrMethod
  provider?: string
}

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"])

const OCR_SYSTEM_PROMPT = `You are an expert multilingual OCR engine.
Extract ALL visible text, numbers, prices, tables, dates, headings, and key details from the provided document or image verbatim.
- Preserve both English and Arabic (or any other language) text accurately.
- Format tables cleanly using Markdown or plain aligned lines.
- Do not add commentary or explanations; output only the extracted text content.`

async function runVisionOcr(buffer: Buffer, mimeType: string): Promise<OcrResult | { error: string }> {
  const config = await getAIConfig()
  if (!activeKey(config)) {
    return { error: "AI Vision OCR requires an Anthropic or OpenAI API key in AI Settings." }
  }

  const base64 = buffer.toString("base64")

  try {
    if (config.provider === "anthropic") {
      const client = await anthropicClient()
      const contentBlock: any =
        mimeType === "application/pdf"
          ? {
              type: "document",
              source: { type: "base64", media_type: "application/pdf", data: base64 },
            }
          : {
              type: "image",
              source: {
                type: "base64",
                media_type: IMAGE_MIMES.has(mimeType) ? mimeType : "image/jpeg",
                data: base64,
              },
            }

      const res = await client.messages.create({
        model: config.model || "claude-sonnet-4-5",
        max_tokens: 4096,
        system: OCR_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              contentBlock,
              { type: "text", text: "Extract all readable text and structured data from this file." },
            ],
          },
        ],
      })

      const text = res.content
        .filter((b: any) => b.type === "text")
        .map((b: any) => b.text)
        .join("\n")
        .trim()

      if (!text) return { error: "OCR found no readable text in that file." }
      return { text, method: "vision_ocr", provider: "anthropic" }
    }

    // OpenAI Vision OCR (supports images via gpt-4o / gpt-4.1)
    if (mimeType === "application/pdf") {
      return {
        error:
          "Scanned PDF OCR currently requires an Anthropic key configured in AI Settings (or upload page images as PNG/JPG).",
      }
    }

    const client = await openaiClient()
    const safeMime = IMAGE_MIMES.has(mimeType) ? mimeType : "image/jpeg"
    const res = await client.chat.completions.create({
      model: config.model || "gpt-4o",
      max_tokens: 4096,
      messages: [
        { role: "system", content: OCR_SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "Extract all readable text and structured data from this image." },
            { type: "image_url", image_url: { url: `data:${safeMime};base64,${base64}` } },
          ],
        },
      ],
    })

    const text = res.choices?.[0]?.message?.content?.trim() || ""
    if (!text) return { error: "OCR found no readable text in that image." }
    return { text, method: "vision_ocr", provider: "openai" }
  } catch (err) {
    return { error: `OCR failed: ${err instanceof Error ? err.message : "unknown error"}` }
  }
}

/**
 * Extracts text from uploaded documents and images using selectable text parsing
 * first and falling back to inbuilt AI Vision OCR for scanned PDFs and images.
 */
export async function extractDocumentTextWithOcr(params: {
  buffer: Buffer
  mimeType?: string
  filename?: string
}): Promise<OcrResult | { error: string }> {
  const name = (params.filename || "").toLowerCase()
  const mime = (params.mimeType || "").toLowerCase()

  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/.test(name)) {
    const resolvedMime =
      mime ||
      (name.endsWith(".png")
        ? "image/png"
        : name.endsWith(".webp")
          ? "image/webp"
          : name.endsWith(".gif")
            ? "image/gif"
            : "image/jpeg")
    return runVisionOcr(params.buffer, resolvedMime)
  }

  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    try {
      const { extractText, getDocumentProxy } = await import("unpdf")
      const pdf = await getDocumentProxy(new Uint8Array(params.buffer))
      const { text } = await extractText(pdf, { mergePages: true })
      const joined = (Array.isArray(text) ? text.join("\n\n") : text || "").trim()
      if (joined.length >= 40) {
        return { text: joined, method: "pdf_text" }
      }
    } catch {
      // Fall through to Vision OCR when PDF text extraction fails
    }
    return runVisionOcr(params.buffer, "application/pdf")
  }

  if (/\.(html?|htm)$/.test(name) || mime === "text/html") {
    return { text: htmlToText(params.buffer.toString("utf8")), method: "text" }
  }

  if (/\.(txt|md|markdown|csv|tsv|json|yaml|yml)$/.test(name) || mime.startsWith("text/")) {
    return { text: params.buffer.toString("utf8"), method: "text" }
  }

  return { error: "Unsupported file type. Upload PDF, PNG/JPG/WEBP image, TXT, MD, CSV, or HTML." }
}
