import { Rate } from "antd";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { JobStatus } from "@prisma/client";
import DeleteReviewButton from "@/components/DeleteReviewButton";
import FavoritesPanel from "@/components/FavoritesPanel";
import FollowPicker from "@/components/FollowPicker";
import SignOutButton from "@/components/SignOutButton";
import { prisma } from "@/lib/db";
import { accountFavorites } from "@/lib/favorites";
import { fmt, fmtDate, getDict, ts, type Dict } from "@/lib/i18n";
import { getMember } from "@/lib/members";
import { getCategories } from "@/lib/queries";
import type { Locale } from "@/lib/site";

export const dynamic = "force-dynamic";

const TABS = ["saved", "follows", "submissions", "reviews"] as const;
type Tab = (typeof TABS)[number];
type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ tab?: string | string[] }> };
type Member = NonNullable<Awaited<ReturnType<typeof getMember>>>;

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  return { title: getDict(locale).authAccount, robots: { index: false, follow: false } };
}

export default async function AccountPage({ params, searchParams }: P) {
  const { locale } = await params;
  const member = await getMember();
  if (!member) redirect(`/${locale}/login`);
  const want = (await searchParams).tab;
  const tab: Tab = TABS.find((t) => t === want) ?? "saved";
  const d = getDict(locale);
  const names: Record<Tab, string> = { saved: d.accSaved, follows: d.accFollows, submissions: d.accSubmissions, reviews: d.accReviews };
  return (
    <div className="wm-container od-account">
      <div className="od-account-head">
        <div>
          <h1 className="wm-h1" style={{ fontSize: 26, marginBottom: 4 }}>{d.authAccount}</h1>
          <p className="wm-muted" style={{ margin: 0 }}><bdi className="od-account-mail">{member.email}</bdi> · {fmt(d.authSince, { date: fmtDate(member.createdAt, locale) })}</p>
        </div>
        <SignOutButton locale={locale} label={d.authSignOut} />
      </div>
      <nav className="od-account-tabs" aria-label={d.authAccount}>
        {TABS.map((t) => (
          <Link key={t} href={`/${locale}/account${t === "saved" ? "" : `?tab=${t}`}`} aria-current={t === tab ? "page" : undefined}>{names[t]}</Link>
        ))}
      </nav>
      <section className="wm-panel">
        {tab === "saved" && <Saved member={member} locale={locale} d={d} />}
        {tab === "follows" && <Follows locale={locale} d={d} />}
        {tab === "submissions" && <Submissions member={member} locale={locale} d={d} />}
        {tab === "reviews" && <Reviews member={member} locale={locale} d={d} />}
      </section>
    </div>
  );
}

async function Saved({ member, locale, d }: { member: Member; locale: Locale; d: Dict }) {
  const { lists, items } = await accountFavorites(member.id);
  return (
    <FavoritesPanel
      locale={locale}
      lists={lists}
      items={items}
      labels={{
        all: d.favAll, none: d.favNone, create: d.favCreate, name: d.favName, remove: d.favDelete, confirm: d.favConfirm, share: d.favShare, unshare: d.favUnshare,
        copied: d.favCopied, drop: d.favDrop, group: d.favGroup, empty: d.favEmpty, error: d.authErrMail, limit: d.meLimit, browse: d.allSites,
      }}
    />
  );
}

async function Follows({ locale, d }: { locale: Locale; d: Dict }) {
  const cats = (await getCategories()).filter((c) => c.count > 0);
  return (
    <>
      <p className="wm-muted" style={{ marginTop: 0 }}>{d.accFollowsSub}</p>
      <FollowPicker locale={locale} categories={cats.map((c) => ({ id: c.id, icon: c.icon, name: ts(c.name, locale) }))} />
    </>
  );
}

const Badge = ({ tone, children }: { tone: "ok" | "wait" | "no"; children: string }) => <span className={`od-badge od-badge-${tone}`}>{children}</span>;

async function Submissions({ member, locale, d }: { member: Member; locale: Locale; d: Dict }) {
  // the member's email is verified, so submissions sent with it before registering are theirs too
  const jobs = await prisma.ingestJob.findMany({
    where: { source: "SUBMIT", OR: [{ userId: member.id }, { submitterEmail: { equals: member.email, mode: "insensitive" } }] },
    orderBy: { id: "desc" },
    take: 100,
    select: { id: true, url: true, domain: true, status: true, createdAt: true, tool: { select: { slug: true, name: true, status: true } } },
  });
  const state = (s: JobStatus, tool: { status: string } | null): [("ok" | "wait" | "no"), string] => {
    if (tool?.status === "PUBLISHED") return ["ok", d.subLive];
    if (tool?.status === "REJECTED" || tool?.status === "DEAD" || s === "REJECTED") return ["no", d.subRejected];
    if (s === "DUPLICATE") return ["no", d.subListed];
    if (s === "FAILED") return ["no", d.subFailed];
    return ["wait", s === "NEEDS_REVIEW" || tool ? d.subReview : d.subQueued];
  };
  return (
    <>
      {jobs.length === 0 && <p className="wm-muted" style={{ marginTop: 0 }}>{d.subEmpty}</p>}
      <ul className="od-fav-list">
        {jobs.map((j) => {
          const [tone, label] = state(j.status, j.tool);
          const live = j.tool?.status === "PUBLISHED";
          return (
            <li key={j.id}>
              <span className="od-fav-name">
                <b>{live ? <Link className="wm-link" href={`/${locale}/sites/${j.tool!.slug}`}>{j.tool!.name}</Link> : j.tool?.name ?? j.domain}</b>
                <small><bdi>{j.url}</bdi> · {fmtDate(j.createdAt, locale)}</small>
              </span>
              <Badge tone={tone}>{label}</Badge>
            </li>
          );
        })}
      </ul>
      <Link href={`/${locale}/submit`} className="od-btn od-btn-ghost" style={{ marginTop: 14 }}>{d.submit} →</Link>
    </>
  );
}

async function Reviews({ member, locale, d }: { member: Member; locale: Locale; d: Dict }) {
  const rows = await prisma.review.findMany({
    where: { userId: member.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { tool: { select: { slug: true, name: true } } },
  });
  if (!rows.length) return <p className="wm-muted" style={{ margin: 0 }}>{d.revEmpty}</p>;
  return (
    <>
      <p className="wm-muted" style={{ marginTop: 0 }}>{d.revEditHint}</p>
      <ul className="od-fav-list">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="od-fav-name">
              <b><Link className="wm-link" href={`/${locale}/sites/${r.tool.slug}#reviews`}>{r.tool.name}</Link> <Rate disabled value={r.rating} style={{ fontSize: 12 }} /></b>
              <small className="od-rev-text">{r.content}</small>
              <small>{fmtDate(r.createdAt, locale)}</small>
            </span>
            <Badge tone={r.status === "APPROVED" ? "ok" : r.status === "PENDING" ? "wait" : "no"}>{r.status === "APPROVED" ? d.subLive : r.status === "PENDING" ? d.subReview : d.subRejected}</Badge>
            <DeleteReviewButton id={r.id} label={d.revDelete} />
          </li>
        ))}
      </ul>
    </>
  );
}
