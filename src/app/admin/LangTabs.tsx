"use client";

// One tab per site language (Chinese and English first) for the localized fields of an admin form.
// Form values are nested by language: { name: { zh, en, ja, ... } }. A dot on each tab shows whether that
// language has content; "AI 补全" translates the current tab into the languages that are still empty.
import { RobotOutlined } from "@ant-design/icons";
import { App, Button, Dropdown, Flex, Form, Input, Tabs, Typography } from "antd";
import { type ReactNode, useState } from "react";
import { LOCALES, LOCALE_META, type Locale } from "@/lib/site";
import { post } from "./api";

export const ADMIN_LANGS: Locale[] = ["zh", "en", ...LOCALES.filter((l) => l !== "zh" && l !== "en")];
export const langName = (l: string) => LOCALE_META[l as Locale]?.name ?? l;

export type LangField = {
  name: string;
  label: string;
  /** textarea rows; omit for a one-line input */
  rows?: number;
  /** a list of strings, edited one item per line */
  list?: boolean;
  /** shown under the field on the Chinese tab */
  extra?: string;
  maxLength?: number;
  mono?: boolean;
};

const filled = (v: unknown) => (typeof v === "string" ? v.trim().length > 0 : Array.isArray(v) ? v.some((x) => (typeof x === "string" ? x.trim() : x?.q?.trim())) : false);

/** Number of site languages that have content in the given localized value. */
export function langCount(v: unknown) {
  return ADMIN_LANGS.filter((l) => filled((v as Record<string, unknown>)?.[l])).length;
}

export default function LangTabs({
  fields,
  extraFields = [],
  children,
  context,
  primary,
}: {
  fields: LangField[];
  /** other localized fields rendered by `children` (e.g. a FAQ list) that should be translated too */
  extraFields?: string[];
  children?: (lang: Locale) => ReactNode;
  /** a few words about the item, passed to the translator (e.g. "category of a directory of fun websites") */
  context?: string;
  /** the field that decides whether a language counts as done (default: the first one) */
  primary?: string;
}) {
  const { message } = App.useApp();
  const form = Form.useFormInstance();
  const [active, setActive] = useState<Locale>("zh");
  const [busy, setBusy] = useState(false);
  const names = [...fields.map((f) => f.name), ...extraFields];
  const key = primary ?? names[0];
  // the whole store, so languages whose tab isn't the active one are counted too
  const values = (Form.useWatch((v) => v, { form, preserve: true }) ?? {}) as Record<string, Record<string, unknown>>;
  const has = (l: Locale) => filled(values[key]?.[l]);
  const done = ADMIN_LANGS.filter(has);

  const translate = async (mode: "missing" | "all") => {
    const from = has(active) ? active : done[0];
    if (!from) return message.warning("先填写至少一种语言的内容");
    const targets = ADMIN_LANGS.filter((l) => l !== from && (mode === "all" || !has(l)));
    if (!targets.length) return message.info("所有语言都已填写");
    const src = Object.fromEntries(names.map((n) => [n, values[n]?.[from]]).filter(([, v]) => filled(v)));
    setBusy(true);
    try {
      const out = await post<Record<string, Record<string, unknown>>>("translateFields", { from, fields: src, targets, context });
      let n = 0;
      for (const [l, vals] of Object.entries(out)) {
        for (const [f, v] of Object.entries(vals)) form.setFieldValue([f, l], v);
        n++;
      }
      message.success(`已从${langName(from)}翻译 ${n} 种语言，检查后点「保存」才会生效`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="od-langtabs">
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 4 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          多语言内容：已填写 <b style={{ color: done.length === ADMIN_LANGS.length ? "#16a34a" : "#d97706" }}>{done.length}</b> / {ADMIN_LANGS.length} 种语言。
          没填的语言前台会显示英文。
        </Typography.Text>
        <Dropdown.Button
          size="small"
          loading={busy}
          onClick={() => translate("missing")}
          menu={{ items: [{ key: "all", label: "AI 重新翻译其他全部语言（覆盖已有内容）" }], onClick: () => translate("all") }}
        >
          <RobotOutlined /> AI 补全缺失语言
        </Dropdown.Button>
      </Flex>
      <Tabs
        size="small"
        activeKey={active}
        onChange={(k) => setActive(k as Locale)}
        items={ADMIN_LANGS.map((l) => ({
          key: l,
          forceRender: true,
          label: (
            <span>
              {langName(l)}
              <span style={{ marginInlineStart: 4, color: has(l) ? "#16a34a" : "#cbd5e1" }}>●</span>
            </span>
          ),
          children: (
            <div dir={LOCALE_META[l].dir}>
              {fields.map((f) => (
                <Form.Item
                  key={f.name}
                  name={[f.name, l]}
                  label={f.label}
                  extra={l === "zh" ? f.extra : f.list ? "每行一项" : undefined}
                  {...(f.list
                    ? {
                        getValueProps: (v: unknown) => ({ value: Array.isArray(v) ? v.join("\n") : (v ?? "") }),
                        normalize: (v: string) => v.split("\n"),
                      }
                    : {})}
                >
                  {f.rows || f.list ? (
                    <Input.TextArea
                      autoSize={{ minRows: f.rows ?? 3, maxRows: Math.max(f.rows ?? 3, 24) }}
                      maxLength={f.maxLength}
                      showCount={Boolean(f.maxLength)}
                      style={f.mono ? { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13 } : undefined}
                    />
                  ) : (
                    <Input maxLength={f.maxLength} showCount={Boolean(f.maxLength)} />
                  )}
                </Form.Item>
              ))}
              {children?.(l)}
            </div>
          ),
        }))}
      />
    </div>
  );
}
