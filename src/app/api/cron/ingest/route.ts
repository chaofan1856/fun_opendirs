import { after } from "next/server";
import { bad, checkSecret, json } from "@/lib/http";
import { sendFollowDigests } from "@/lib/follows";
import { discover, runQueue } from "@/lib/ingest/pipeline";
import { translateAll } from "@/lib/ingest/translate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Scheduled ingestion. Call every 30-60 minutes from any scheduler (Vercel Cron, GitHub Actions, crontab):
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://your.site/api/cron/ingest?discover=1&limit=20
 */
export async function GET(req: Request) {
  if (!checkSecret(req, "CRON_SECRET") && !checkSecret(req, "ADMIN_TOKEN")) return bad("Unauthorized", 401);
  const sp = new URL(req.url).searchParams;
  const discovered = sp.get("discover") === "1" ? await discover(Number(sp.get("perSource")) || 30) : [];
  const processed = await runQueue(Math.min(50, Number(sp.get("limit")) || 10));
  // tools whose translation failed earlier (e.g. the AI budget ran out mid-run) get filled in a few at a time
  const budgetOut = processed.some((p) => p.status === "QUEUED" && /budget|余额不足|credit/i.test(p.error ?? ""));
  const translated = sp.get("translate") === "1" && !budgetOut ? await translateAll(Number(sp.get("translateLimit")) || 2).catch((e) => ({ error: (e as Error).message })) : null;
  // members' weekly "new in your categories" emails: whoever is due (this runs hourly)
  after(() => sendFollowDigests().then(() => {}).catch((e) => console.error("[follows]", (e as Error).message)));
  return json({ discovered, processed, translated });
}
export const POST = GET;
