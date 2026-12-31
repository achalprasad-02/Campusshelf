import { NextResponse } from "next/server"
import { syncKnowledgeFromGNews } from "@/server/knowledge-sync"

export const dynamic = "force-dynamic"

/**
 * Scheduled daily Knowledge Corner sync endpoint.
 * Triggered by Vercel Cron at 00:30 UTC (06:00 AM Asia/Kolkata) daily.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (secret) {
    const auth = req.headers.get("authorization")
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
  }

  const result = await syncKnowledgeFromGNews()
  const statusCode = !result.configured || result.ok ? 200 : 500
  return NextResponse.json(result, { status: statusCode })
}
