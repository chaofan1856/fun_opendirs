import { prisma } from "@/lib/db";
import { bad, checkSecret, json } from "@/lib/http";
import { getMailConfig } from "@/lib/mail";
import { createWeeklyDraft, sendIssue } from "@/lib/newsletter";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Weekly digest. Call once a week (e.g. Monday 09:00) from any scheduler:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://your.site/api/cron/weekly
 * Creates this week's digest from new and popular tools and recent posts. When "每周自动发送" is on in the admin,
 * it is sent to all active subscribers; otherwise it waits as a draft for review.
 */
export async function GET(req: Request) {
  if (!checkSecret(req, "CRON_SECRET") && !checkSecret(req, "ADMIN_TOKEN")) return bad("Unauthorized", 401);
  const recent = await prisma.newsletter.findFirst({ where: { kind: "WEEKLY", createdAt: { gt: new Date(Date.now() - 6 * 864e5) } } });
  if (recent) return json({ skipped: "a weekly digest was already created in the last 6 days", id: recent.id });
  const issue = await createWeeklyDraft();
  const cfg = await getMailConfig();
  if (!cfg?.weeklyAuto) return json({ created: issue.id, sent: false, reason: cfg ? "weekly auto-send is off" : "mail not configured" });
  const done = await sendIssue(issue.id);
  return json({ created: issue.id, sent: true, status: done.status, delivered: done.sent, failed: done.failed });
}
export const POST = GET;
