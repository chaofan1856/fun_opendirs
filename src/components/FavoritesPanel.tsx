"use client";

import { App, Popconfirm, Select } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ts } from "@/lib/i18n";
import { postMe } from "@/lib/me-store";
import type { ToolCardDTO } from "@/lib/queries";
import type { Locale } from "@/lib/site";
import { ToolLogo } from "./ToolCard";

export type FavoriteLabels = Record<"all" | "none" | "create" | "name" | "remove" | "confirm" | "share" | "unshare" | "copied" | "drop" | "group" | "empty" | "error" | "limit" | "browse", string>;
type List = { id: number; name: string; shareToken: string | null };

/** Saved tools on the account page: groups and sharing a group. */
export default function FavoritesPanel({ locale, lists, items, labels: d }: { locale: Locale; lists: List[]; items: { listId: number | null; tool: ToolCardDTO }[]; labels: FavoriteLabels }) {
  const { message } = App.useApp();
  const router = useRouter();
  const [tab, setTab] = useState<number | "all" | "none">("all");
  const [name, setName] = useState("");
  const list = typeof tab === "number" ? lists.find((l) => l.id === tab) : undefined;
  const shown = items.filter((i) => tab === "all" || (tab === "none" ? i.listId === null : list ? i.listId === list.id : true));

  const run = async (body: Record<string, unknown>) => {
    const r = await postMe(body);
    if (r?.status === 401) return location.assign(`/${locale}/login`), false;
    if (!r?.ok) message.error(r?.status === 409 ? d.limit : d.error);
    router.refresh();
    return Boolean(r?.ok);
  };
  const copy = async (token: string) => {
    const url = `${location.origin}/${locale}/list/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      message.success(d.copied);
    } catch {
      message.info(url, 10);
    }
  };

  return (
    <>
      <div className="wm-chips od-fav-tabs">
        {[{ id: "all" as const, name: d.all, n: items.length }, ...lists.map((l) => ({ id: l.id, name: l.name, n: items.filter((i) => i.listId === l.id).length })), ...(lists.length ? [{ id: "none" as const, name: d.none, n: items.filter((i) => i.listId === null).length }] : [])].map((t) => (
          <button key={t.id} type="button" className={`wm-chip od-follow-chip${tab === t.id ? " on" : ""}`} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.name} {t.n}</button>
        ))}
      </div>
      <div className="od-fav-bar">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (name.trim() && (await run({ op: "createList", name: name.trim() }))) setName("");
          }}
        >
          <input value={name} maxLength={40} placeholder={d.name} aria-label={d.name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="od-save-full" disabled={!name.trim()}>+ {d.create}</button>
        </form>
        {list && (
          <>
            {list.shareToken ? (
              <>
                <button type="button" className="od-save-full on" onClick={() => copy(list.shareToken!)}>🔗 {d.share}</button>
                <button type="button" className="od-save-full" onClick={() => run({ op: "shareList", id: list.id, on: false })}>{d.unshare}</button>
              </>
            ) : (
              <button type="button" className="od-save-full" onClick={() => run({ op: "shareList", id: list.id, on: true })}>🔗 {d.share}</button>
            )}
            <Popconfirm title={d.confirm} onConfirm={async () => { if (await run({ op: "deleteList", id: list.id })) setTab("all"); }}>
              <button type="button" className="od-save-full">{d.remove}</button>
            </Popconfirm>
          </>
        )}
      </div>
      {list?.shareToken && <p className="od-fav-link" dir="ltr"><a className="wm-link" href={`/${locale}/list/${list.shareToken}`} target="_blank" rel="noopener">/{locale}/list/{list.shareToken}</a></p>}
      {shown.length === 0 ? (
        <p className="wm-muted">{d.empty} <Link className="wm-link" href={`/${locale}/browse`}>{d.browse} →</Link></p>
      ) : (
        <>
          <ul className="od-fav-list">
            {shown.map(({ tool, listId }) => (
              <li key={tool.id}>
                <ToolLogo name={tool.name} src={tool.logoUrl} size={40} />
                <Link href={`/${locale}/sites/${tool.slug}`} className="od-fav-name">
                  <b>{tool.name}</b>
                  <small>{ts(tool.tagline, locale)}</small>
                </Link>
                {lists.length > 0 && (
                  <Select
                    size="small" className="od-fav-group" aria-label={d.group} value={listId ?? 0}
                    options={[{ value: 0, label: d.none }, ...lists.map((l) => ({ value: l.id, label: l.name }))]}
                    onChange={(v) => run({ op: "move", id: tool.id, listId: v || null })}
                  />
                )}
                <button type="button" className="od-fav-x" aria-label={`${d.drop}: ${tool.name}`} title={d.drop} onClick={() => run({ op: "save", id: tool.id, on: false })}>✕</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
