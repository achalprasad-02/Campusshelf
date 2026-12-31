import { ok, fail } from "../helpers"

/**
 * GET reader/proxy?url=...
 * Streams a verified, allow-listed public PDF through CampusShelf so the in-app
 * document viewer can render documents whose host blocks third-party framing
 * (e.g. vtu.ac.in sets X-Frame-Options: SAMEORIGIN).
 *
 * Safety rules:
 *  - Only https URLs on the allow-list are proxied (official VTU host).
 *  - Only responses with content-type application/pdf are streamed.
 *  - Nothing is stored server-side; the bytes are streamed straight through.
 */
const ALLOWED_HOSTS = ["vtu.ac.in", "www.vtu.ac.in"]

export async function proxyDocument(q: URLSearchParams) {
  const raw = q.get("url") || ""
  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return fail("Invalid document URL", 400)
  }
  if (target.protocol !== "https:" || !ALLOWED_HOSTS.includes(target.hostname)) {
    return fail("This document host is not on the CampusShelf allow-list. Use the Open Original Source button instead.", 403)
  }
  try {
    const upstream = await fetch(target.toString(), {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (CampusShelf reader)" },
      signal: AbortSignal.timeout(20000),
    })
    const contentType = upstream.headers.get("content-type") || ""
    if (!upstream.ok) {
      return fail(`The original server responded with HTTP ${upstream.status}. The document may have been moved — use Open Original Source to check.`, 502)
    }
    if (!contentType.toLowerCase().includes("pdf")) {
      return fail("The original server did not return a PDF document. Use Open Original Source to view it on the publisher site.", 415)
    }
    const reader = upstream.body?.getReader()
    if (!reader) return fail("The original server returned an empty response.", 502)
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            controller.enqueue(value)
          }
          controller.close()
        } catch {
          controller.close()
        }
      },
      cancel() {
        reader.cancel().catch(() => undefined)
      },
    })
    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename="${target.pathname.split("/").pop() || "document.pdf"}"`,
      },
    })
  } catch {
    return fail("Could not reach the original server from CampusShelf. Use Open Original Source, or try again later.", 504)
  }
}
