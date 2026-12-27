import { bad, checkSecret, json } from "@/lib/http";
import { healthCheck } from "@/lib/ingest/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Daily: curl -H "Authorization: Bearer $CRON_SECRET" https://your.site/api/cron/healthcheck */
export async function GET(req: Request) {
  if (!checkSecret(req, "CRON_SECRET") && !checkSecret(req, "ADMIN_TOKEN")) return bad("Unauthorized", 401);
  return json(await healthCheck(Number(new URL(req.url).searchParams.get("limit")) || 100));
}
export const POST = GET;
