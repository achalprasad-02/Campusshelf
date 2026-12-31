/**
 * Standalone backend script to run the daily Knowledge Corner GNews sync.
 * Intended for 6:00 AM Asia/Kolkata scheduled execution (Windows Task Scheduler / cron).
 *
 * Usage:
 *   node scripts/fetch-knowledge-news.mjs
 */

import fs from "node:fs";
import path from "node:path";

// Load .env if present
const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      const k = m[1].trim();
      const v = m[2].trim().replace(/^"|"$/g, "");
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const baseUrl = process.env.APP_URL || "http://localhost:3001";
const headers = {};
if (process.env.CRON_SECRET) {
  headers["Authorization"] = `Bearer ${process.env.CRON_SECRET}`;
}

const res = await fetch(`${baseUrl}/api/cron/knowledge`, { headers });
const data = await res.json();
console.log(JSON.stringify(data, null, 2));
if (!res.ok) process.exit(1);
