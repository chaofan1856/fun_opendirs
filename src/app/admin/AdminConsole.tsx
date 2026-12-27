"use client";

import { CheckOutlined, CloseOutlined, EditOutlined, LogoutOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  App, Badge, Button, Card, Checkbox, Col, DatePicker, Descriptions, Flex, Form, Input, InputNumber, Layout, Modal, Popconfirm,
  Collapse, Row, Select, Space, Statistic, Switch, Table, Tabs, Tag, Tooltip, Typography,
} from "antd";
import { MINUTES, MOODS, TEXT_LANGS, TOOL_EDIT_KEYS, WARNINGS } from "@/lib/fun";
import zhDict from "@/lib/i18n/zh";

/** Only the keys updateTool / createTool accept (they refuse anything else). */
const editable = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).filter(([k]) => (TOOL_EDIT_KEYS as readonly string[]).includes(k)));
import dayjs, { type Dayjs } from "dayjs";
import Logo from "@/components/Logo";
import { useCallback, useEffect, useState } from "react";

type L = { en?: string; zh?: string };
type ToolRow = {
  id: number; slug: string; name: string; url: string; status: string; source: string; qualityScore: number; featured: boolean; verified: boolean;
  minutes: number; moods: string[]; sound: boolean; warning: string | null; textLang: string; signup: boolean;
  tagline: L; description: L; views: number; clicks: number; createdAt: string; categoryId: number; category: { slug: string; name: L };
};
export type Meta = {
  categories: { id: number; slug: string; name: L }[];
  placements: { id: number; key: string; name: string }[];
  tools: { id: number; name: string }[];
  tags: { id: number; slug: string; name: L }[];
  hubs: { id: number; slug: string; name: L }[];
};

const label = (map: Record<string, string>, k: string | number) => map[String(k)] ?? String(k);
const PLACEMENT_LABEL: Record<string, string> = { site_sponsor: "顶部横幅（全站）", browse_top: "网站列表卡片", site_detail: "网站详情卡片", list_top: "主题清单卡片" };
const PLACEMENT_COLOR: Record<string, string> = { site_sponsor: "purple", browse_top: "gold", site_detail: "cyan", list_top: "magenta" };
const CATEGORY_SLOTS = ["browse_top", "site_detail"];
const JOB_COLOR: Record<string, string> = { QUEUED: "default", RUNNING: "processing", DONE: "success", NEEDS_REVIEW: "warning", REJECTED: "error", DUPLICATE: "default", FAILED: "error" };

import { api, post } from "./api";
import { AffiliateTab, BlogTab, FaqTab, HubsTab, InquiriesTab, SeoTab, SettingsTab, TaxonomyTab } from "./AdminContent";
import PlacementsAdmin from "./PlacementsAdmin";
import { NewsletterTab } from "./NewsletterAdmin";
import { AnalyticsTab } from "./AnalyticsAdmin";
import MembersTab from "./MembersAdmin";
import LangTabs, { ADMIN_LANGS, langCount, langName } from "./LangTabs";

// ------------------------------------------------------------------ dashboard
function Dashboard({ go }: { go: (k: string) => void }) {
  const [s, setS] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    api<Record<string, unknown>>("stats").then(setS);
  }, []);
  if (!s) return <Card loading />;
  const n = (k: string) => Number(s[k] ?? 0);
  const ctr = n("impressions") ? ((n("clicks") / n("impressions")) * 100).toFixed(2) + "%" : "-";
  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Row gutter={[16, 16]}>
        {[
          ["已发布网站", "published", "tools"],
          ["待审核网站", "pending", "review"],
          ["排队中的录入任务", "queued", "ingest"],
          ["待审核评价", "reviews", "reviews"],
          ["进行中的广告", "campaigns", "ads"],
          ["新广告申请", "inquiries", "inquiries"],
          ["已下线（死链）", "dead", "tools"],
        ].map(([label, key, tab]) => (
          <Col key={key} xs={12} md={8} lg={4}>
            <Card hoverable onClick={() => go(tab)}>
              <Statistic title={label} value={n(key)} />
            </Card>
          </Col>
        ))}
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card title="广告效果（累计）">
            <Flex gap={32}>
              <Statistic title="曝光" value={n("impressions")} />
              <Statistic title="点击" value={n("clicks")} />
              <Statistic title="CTR" value={ctr} />
            </Flex>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="集成状态">
            <Descriptions
              column={1}
              size="small"
              items={[
                { key: "ai", label: "AI 接口（自动录入 / 翻译 / 写文章）", children: s.aiEnabled ? <Tag color="green">已启用：{(s.aiEnabled as { provider: string }).provider === "openrouter" ? "OpenRouter" : "Anthropic"} · {(s.aiEnabled as { model: string }).model}</Tag> : <Tag>未配置（站点设置 → AI 接口）</Tag> },
                { key: "in", label: "IndexNow（Bing 等）", children: s.indexNow ? <Tag color="green">已配置</Tag> : <Tag>未配置（SEO 设置 → 生成密钥）</Tag> },
                { key: "bd", label: "百度主动推送", children: s.baidu ? <Tag color="green">已配置</Tag> : <Tag>未配置（SEO 设置 → 百度推送 token）</Tag> },
              ]}
            />
          </Card>
        </Col>
      </Row>
      <Card title="最近的收录推送">
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={(s.indexingLogs as { id: number }[]) ?? []}
          columns={[
            { title: "时间", dataIndex: "createdAt", render: (v: string) => dayjs(v).format("MM-DD HH:mm") },
            { title: "引擎", dataIndex: "engine" },
            { title: "URL 数", dataIndex: "urls" },
            { title: "结果", dataIndex: "ok", render: (v: boolean) => (v ? <Tag color="green">成功</Tag> : <Tag color="red">失败</Tag>) },
            { title: "响应", dataIndex: "response", ellipsis: true },
          ]}
          locale={{ emptyText: "暂无（本地 localhost 环境不推送）" }}
        />
      </Card>
    </Space>
  );
}

// ------------------------------------------------------------------ tools / review
function ToolEditor({ tool, creating = false, defaultPublish = true, meta, onClose }: { tool: ToolRow | null; creating?: boolean; defaultPublish?: boolean; meta: Meta | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [ready, setReady] = useState(false);
  const [publish, setPublish] = useState(defaultPublish);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (!creating) return;
    // new tool, typed in by hand: no AI involved
    form.resetFields();
    form.setFieldsValue({ minutes: 10, moods: [], sound: false, signup: false, textLang: "en", featured: false, tagIds: [] });
    setPublish(defaultPublish);
    setReady(true);
  }, [creating, defaultPublish, form]);
  // reads the site's title, description and icon (plain HTML, no AI) and fills only the empty fields
  const readSite = async () => {
    const url = form.getFieldValue("url");
    if (!url) return message.warning("先填写网址");
    setReading(true);
    try {
      const p = await post<Record<string, unknown>>("prefillTool", { url });
      const cur = form.getFieldsValue(true) as Record<string, unknown>;
      const empty = (v: unknown) => v == null || v === "" || (typeof v === "object" && !Array.isArray(v) && !Object.values(v as object).some(Boolean));
      const patch: Record<string, unknown> = { url: p.url };
      for (const k of ["name", "logoUrl", "imageUrl", "tagline", "description"]) if (p[k] != null && empty(cur[k])) patch[k] = p[k];
      if (p.textLang) patch.textLang = p.textLang;
      form.setFieldsValue(patch);
      message.success("已从网站读取，请检查后补充");
    } catch (e) {
      message.error((e as Error).message, 6);
    } finally {
      setReading(false);
    }
  };
  useEffect(() => {
    if (!tool) return;
    setReady(false);
    form.resetFields();
    // the list row has only some fields; load the full record so every language of every text field is editable
    api<Record<string, unknown>>("tool", { id: String(tool.id) }).then((full) => {
      form.setFieldsValue({ ...tool, ...full });
      setReady(true);
    });
  }, [tool, form]);
  return (
    <Modal
      open={Boolean(tool) || creating}
      title={creating ? "新建网站（直接保存，不调用 AI）" : `编辑：${tool?.name ?? ""}`}
      okText={creating ? (publish ? "创建并发布" : "创建（待审核）") : undefined}
      width={980}
      loading={!ready}
      maskClosable={false}
      onCancel={() => onClose(false)}
      onOk={async () => {
        const v = await form.validateFields();
        try {
          if (creating) {
            const t = await post<{ slug: string; status: string }>("createTool", {
              publish,
              data: editable({ ...v, warning: v.warning ?? null }),
            });
            message.success(<>已创建：<a href={`/zh/sites/${t.slug}`} target="_blank" rel="noreferrer">/zh/sites/{t.slug}</a>{t.status === "PUBLISHED" ? "（已发布）" : "（待审核）"}</>, 6);
            onClose(true);
            return;
          }
          await post("updateTool", {
            id: tool!.id,
            data: editable({
              ...v,
              warning: v.warning ?? null,
              imageUrl: v.imageUrl || null,
              logoUrl: v.logoUrl || null,
              tagIds: v.tagIds ?? [],
            }),
          });
          message.success("已保存");
          onClose(true);
        } catch (e) {
          message.error((e as Error).message);
        }
      }}
    >
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Col span={12}><Form.Item name="name" label="名称" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={12}>
            <Form.Item label="网址" required>
              <Space.Compact style={{ width: "100%" }}>
                <Form.Item name="url" noStyle rules={[{ required: true, message: "请填写网址" }]}><Input placeholder="https://example.com" /></Form.Item>
                {creating && <Tooltip title="读取网站的标题、描述、图标和封面图填入空白项（不调用 AI）"><Button loading={reading} onClick={readSite}>从网站读取</Button></Tooltip>}
              </Space.Compact>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="logoUrl" label="Logo 图片地址（可选）" rules={[{ pattern: /^https?:\/\/\S+$/i, message: "要以 http:// 或 https:// 开头" }]}>
              <Input allowClear placeholder="https://example.com/logo.png" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="tagIds" label="标签（可选）">
              <Select mode="multiple" allowClear optionFilterProp="label" options={meta?.tags.map((t) => ({ value: t.id, label: t.name.zh || t.name.en || t.slug }))} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="categoryId" label="分类" rules={creating ? [{ required: true, message: "请选择分类" }] : undefined}>
              <Select options={meta?.categories.map((c) => ({ value: c.id, label: c.name.zh }))} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="minutes" label="大概玩多久"><Select options={MINUTES.map((m) => ({ value: m, label: label(zhDict.times, m) }))} /></Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="textLang" label="网站语言（访客要看懂的文字）"><Select options={TEXT_LANGS.map((k) => ({ value: k, label: label(zhDict.textLangs, k) }))} /></Form.Item>
          </Col>
          <Col span={16}>
            <Form.Item name="moods" label="适合什么心情（首页选心情时用）" rules={[{ required: true, message: "至少选一个" }]}>
              <Select mode="multiple" allowClear options={MOODS.map((k) => ({ value: k, label: label(zhDict.moods, k) }))} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="warning" label="内容提醒"><Select allowClear placeholder="无" options={WARNINGS.map((k) => ({ value: k, label: label(zhDict.warnings, k) }))} /></Form.Item>
          </Col>
          <Col span={16}>
            <Form.Item name="imageUrl" label="封面图地址（可选，16:9；留空时用自动插画）" rules={[{ pattern: /^https?:\/\/\S+$/i, message: "要以 http:// 或 https:// 开头" }]}>
              <Input allowClear placeholder="https://example.com/cover.jpg" />
            </Form.Item>
          </Col>
          <Col span={4}><Form.Item name="sound" label="有声音" valuePropName="checked"><Switch /></Form.Item></Col>
          <Col span={4}><Form.Item name="signup" label="需要注册" valuePropName="checked"><Switch /></Form.Item></Col>
          <Col span={4}><Form.Item name="featured" label="精选" valuePropName="checked"><Switch /></Form.Item></Col>
          {creating && (
            <Col span={8}>
              <Form.Item label="保存后">
                <Switch checked={publish} onChange={setPublish} checkedChildren="直接发布" unCheckedChildren="放进待审核" />
              </Form.Item>
            </Col>
          )}
        </Row>
        {creating && <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>至少用一种语言填写「它是什么」和「哪里有趣」。其他语言可以留空，之后在编辑里补，或由定时任务自动翻译。</Typography.Paragraph>}
        <LangTabs
          context={`Listing of the fun website "${tool?.name ?? ""}" in a directory of fun websites`}
          primary="description"
          fields={[
            { name: "tagline", label: "一句话：它是什么", maxLength: 120 },
            { name: "description", label: "哪里有趣（1-2 句）", rows: 3 },
            { name: "howto", label: "怎么玩（可选）", rows: 2 },
          ]}
        />
      </Form>
    </Modal>
  );
}

function ToolsTab({ status, meta }: { status: string; meta: Meta | null }) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<ToolRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<ToolRow | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setRows(await api<ToolRow[]>("tools", { status, q }));
    setLoading(false);
  }, [status, q]);
  useEffect(() => {
    load();
  }, [load]);
  const setStatus = async (id: number, s: string) => {
    await post("setToolStatus", { id, status: s });
    message.success("已更新");
    load();
  };
  return (
    <>
      <Flex gap={8} style={{ marginBottom: 12 }}>
        <Input.Search placeholder="按名称或网址搜索" allowClear onSearch={setQ} style={{ maxWidth: 320 }} />
        <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
        {(status === "PUBLISHED" || status === "PENDING") && <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>新建网站</Button>}
      </Flex>
      <Table<ToolRow>
        rowKey="id"
        size="middle"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 1300 }}
        expandable={{
          expandedRowRender: (r) => (
            <Descriptions size="small" column={1} items={[
              { key: "zh", label: "中文介绍", children: r.description.zh },
              { key: "en", label: "English", children: r.description.en },
            ]} />
          ),
        }}
        columns={[
          { title: "网站", dataIndex: "name", render: (_, r) => (
            <Space direction="vertical" size={0}>
              <a href={`/zh/sites/${r.slug}`} target="_blank" rel="noreferrer"><b>{r.name}</b></a>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.tagline.zh || r.tagline.en}</Typography.Text>
              <a href={r.url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>{r.url}</a>
            </Space>
          ) },
          { title: "分类", width: 120, render: (_, r) => r.category.name.zh },
          { title: "语言", width: 80, render: (_, r) => { const n = langCount(r.description); return <Tag color={n === ADMIN_LANGS.length ? "green" : n <= 2 ? "red" : "orange"}>{n}/{ADMIN_LANGS.length}</Tag>; } },
          { title: "时长", width: 100, dataIndex: "minutes", render: (v: number) => label(zhDict.times, v) },
          { title: "质量分", width: 90, dataIndex: "qualityScore", sorter: (a, b) => a.qualityScore - b.qualityScore, render: (v: number) => <Tag color={v >= 75 ? "green" : v >= 50 ? "orange" : "red"}>{v}</Tag> },
          { title: "来源", width: 90, dataIndex: "source" },
          ...(status === "PUBLISHED" ? [
            { title: "浏览/点击", width: 110, render: (_: unknown, r: ToolRow) => `${r.views} / ${r.clicks}` },
            { title: "精选", width: 70, render: (_: unknown, r: ToolRow) => <Switch size="small" checked={r.featured} onChange={async (v) => { await post("updateTool", { id: r.id, data: { featured: v } }); load(); }} /> },
            { title: <Tooltip title="付费认证收录的「已认证」标志；不影响排名">认证</Tooltip>, width: 70, render: (_: unknown, r: ToolRow) => <Switch size="small" checked={r.verified} onChange={async (v) => { await post("updateTool", { id: r.id, data: { verified: v } }); load(); }} /> },
          ] : []),
          {
            title: "操作", width: 230, fixed: "right" as const, render: (_, r) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(r)}>编辑</Button>
                {r.status !== "PUBLISHED" && <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => setStatus(r.id, "PUBLISHED")}>发布</Button>}
                {r.status === "PENDING" && <Button size="small" danger icon={<CloseOutlined />} onClick={() => setStatus(r.id, "REJECTED")}>拒绝</Button>}
                {r.status === "PUBLISHED" && (
                  <Popconfirm title="下线该网站？" onConfirm={() => setStatus(r.id, "DEAD")}><Button size="small" danger>下线</Button></Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      <ToolEditor tool={editing} meta={meta} onClose={(saved) => { setEditing(null); if (saved) load(); }} />
      <ToolEditor tool={null} creating={creating} defaultPublish={status === "PUBLISHED"} meta={meta} onClose={(saved) => { setCreating(false); if (saved) load(); }} />
    </>
  );
}

// ------------------------------------------------------------------ ingestion
function IngestTab() {
  const { message, modal } = App.useApp();
  const [jobs, setJobs] = useState<Record<string, unknown>[]>([]);
  const [sources, setSources] = useState<Record<string, unknown>[]>([]);
  const [urls, setUrls] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const [j, s] = await Promise.all([api<Record<string, unknown>[]>("jobs"), api<Record<string, unknown>[]>("sources")]);
    setJobs(j);
    setSources(s);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const act = async (op: string, body: Record<string, unknown> = {}) => {
    setBusy(op);
    try {
      const r = await post<Record<string, unknown>>(op, body);
      message.success("完成");
      if (op === "healthCheck" || op === "translate") modal.info({ title: op === "translate" ? "翻译结果" : "健康检查结果", content: <pre>{JSON.stringify(r, null, 2)}</pre> });
    } catch (e) {
      message.error((e as Error).message);
    }
    setBusy("");
    load();
  };
  const [srcForm] = Form.useForm();
  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Card title="批量录入网址" extra={<Typography.Text type="secondary">每行一个，自动去重；处理后进入审核队列或自动发布</Typography.Text>}>
        <Input.TextArea rows={5} value={urls} onChange={(e) => setUrls(e.target.value)} placeholder={"https://example.com\nhttps://another-tool.com"} />
        <Flex gap={8} wrap style={{ marginTop: 12 }}>
          <Button type="primary" loading={busy === "enqueue"} disabled={!urls.trim()} onClick={async () => { await act("enqueue", { urls }); setUrls(""); }}>加入队列</Button>
          <Button loading={busy === "runQueue"} onClick={() => act("runQueue", { limit: 10 })}>立即处理队列（10 个）</Button>
          <Button loading={busy === "discover"} onClick={() => act("discover")}>从数据源发现新网站</Button>
          <Button loading={busy === "healthCheck"} onClick={() => act("healthCheck", { limit: 50 })}>死链健康检查</Button>
          <Button loading={busy === "translate"} onClick={() => act("translate", { limit: 10 })}>翻译缺失语言（10 个网站）</Button>
        </Flex>
      </Card>
      <Card title="录入任务" extra={<Button size="small" icon={<ReloadOutlined />} onClick={load} />}>
        <Table
          size="small"
          rowKey="id"
          dataSource={jobs}
          scroll={{ x: 1100 }}
          columns={[
            { title: "ID", dataIndex: "id", width: 60 },
            { title: "网址", dataIndex: "url", ellipsis: true, render: (v: string) => <a href={v} target="_blank" rel="noreferrer">{v}</a> },
            { title: "来源", dataIndex: "source", width: 90 },
            {
              title: "收录方式", width: 150, render: (_, r) =>
                r.plan === "fast" ? (
                  <Space direction="vertical" size={0}>
                    <Tag color="gold">认证收录</Tag>
                    {r.paidAt ? <Typography.Text type="success" style={{ fontSize: 12 }}>已付款 {dayjs(String(r.paidAt)).format("MM-DD")}</Typography.Text> : <Typography.Text type="warning" style={{ fontSize: 12 }}>待确认付款 · 编号 {String(r.id)}</Typography.Text>}
                    {r.submitterEmail ? <Typography.Text type="secondary" style={{ fontSize: 12 }} copyable>{String(r.submitterEmail)}</Typography.Text> : null}
                  </Space>
                ) : <Typography.Text type="secondary">免费</Typography.Text>,
            },
            { title: "状态", dataIndex: "status", width: 120, render: (v: string) => <Badge status={JOB_COLOR[v] as never} text={v} /> },
            { title: "网站", width: 120, render: (_, r) => (r.tool ? <a href={`/zh/sites/${(r.tool as { slug: string }).slug}`} target="_blank" rel="noreferrer">查看</a> : "-") },
            { title: "错误", dataIndex: "error", ellipsis: true },
            { title: "更新", dataIndex: "updatedAt", width: 110, render: (v: string) => dayjs(v).format("MM-DD HH:mm") },
            {
              title: "", width: 150, render: (_, r) => (
                <Space direction="vertical" size={4}>
                  {r.plan === "fast" && !r.paidAt && (
                    <Popconfirm title="确认已收到这笔认证收录的付款？" description="会加上「已认证」标志；还在待审核的网站会直接上线。" okText="确认" onConfirm={() => act("markPaid", { id: r.id })}>
                      <Button size="small" type="primary">已付款，认证上线</Button>
                    </Popconfirm>
                  )}
                  {["FAILED", "REJECTED"].includes(String(r.status)) ? <Button size="small" onClick={() => act("retryJob", { id: r.id })}>重试</Button> : null}
                </Space>
              ),
            },
          ]}
        />
      </Card>
      <Card title="自动发现数据源" extra={<Typography.Text type="secondary">RSS 条目链接 / sitemap 的 loc / 纯文本网址列表</Typography.Text>}>
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={sources}
          columns={[
            { title: "名称", dataIndex: "name" },
            { title: "类型", dataIndex: "type", width: 100 },
            { title: "地址", dataIndex: "url", ellipsis: true },
            { title: "上次运行", dataIndex: "lastRunAt", width: 120, render: (v?: string) => (v ? dayjs(v).format("MM-DD HH:mm") : "-") },
            { title: "上次新增", dataIndex: "lastFound", width: 90 },
            { title: "启用", dataIndex: "enabled", width: 70, render: (v: boolean, r) => <Switch size="small" checked={v} onChange={(en) => act("saveSource", { ...r, enabled: en })} /> },
          ]}
        />
        <Form form={srcForm} layout="inline" style={{ marginTop: 12, rowGap: 8 }} onFinish={async (v) => { await act("saveSource", { ...v, enabled: true }); srcForm.resetFields(); }}>
          <Form.Item name="name" rules={[{ required: true }]}><Input placeholder="名称" /></Form.Item>
          <Form.Item name="type" initialValue="RSS"><Select style={{ width: 120 }} options={["RSS", "SITEMAP", "URL_LIST"].map((v) => ({ value: v, label: v }))} /></Form.Item>
          <Form.Item name="url" rules={[{ required: true, type: "url" }]}><Input placeholder="https://..." style={{ width: 320 }} /></Form.Item>
          <Button htmlType="submit">添加数据源</Button>
        </Form>
      </Card>
    </Space>
  );
}

// ------------------------------------------------------------------ ads
/** Language checkboxes for an ad, with "全站（全选）". Reads and writes the form's `locales` field. */
function LocalesPicker() {
  const form = Form.useFormInstance();
  const value: string[] = Form.useWatch("locales", form) ?? [];
  const all = value.length === ADMIN_LANGS.length;
  return (
    <div className="od-locales-picker">
      <Checkbox
        checked={all}
        indeterminate={value.length > 0 && !all}
        onChange={(e) => form.setFieldValue("locales", e.target.checked ? [...ADMIN_LANGS] : [])}
        style={{ fontWeight: 600, marginBottom: 8 }}
      >
        全站（全选）{all ? "" : `：已选 ${value.length} / ${ADMIN_LANGS.length}`}
      </Checkbox>
      <Form.Item name="locales" noStyle rules={[{ validator: (_, v: string[]) => (v?.length ? Promise.resolve() : Promise.reject(new Error("至少选择一种语言"))) }]}>
        <Checkbox.Group style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 6 }} options={ADMIN_LANGS.map((l) => ({ value: l, label: `${langName(l)} (${l})` }))} />
      </Form.Item>
    </div>
  );
}

function AdsTab({ meta }: { meta: Meta | null }) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const [version, setVersion] = useState(0);
  const load = useCallback(async () => { setRows(await api("campaigns")); setVersion((v) => v + 1); }, []);
  useEffect(() => {
    load();
  }, [load]);
  const running = (r: Record<string, unknown>) => r.status === "ACTIVE" && dayjs(String(r.endAt)).isAfter(dayjs()) && !dayjs(String(r.startAt)).isAfter(dayjs());
  const langsOf = (r: Record<string, unknown>) => ((r.locales as string[] | undefined)?.length ? (r.locales as string[]) : [...ADMIN_LANGS]);
  const w = (r: Record<string, unknown>) => Math.max(1, Number(r.weight) || 1);
  const slotOf = (r: Record<string, unknown>) => (r.placement as { key: string } | undefined)?.key;
  // share of page views in each language the ad runs in: its weight / the total weight of running ads in that language (same slot)
  const share = (r: Record<string, unknown>) => {
    if (!running(r)) return "-";
    const pcts = langsOf(r).map((l) => w(r) / rows.filter((x) => running(x) && slotOf(x) === slotOf(r) && langsOf(x).includes(l)).reduce((s, x) => s + w(x), 0));
    const lo = Math.round(Math.min(...pcts) * 100);
    const hi = Math.round(Math.max(...pcts) * 100);
    return lo === hi ? `${lo}%` : `${lo}–${hi}%`;
  };
  const edit = (r?: Record<string, unknown>) => {
    form.resetFields();
    form.setFieldsValue(
      r
        ? { ...r, placementKey: slotOf(r) ?? "site_sponsor", locales: langsOf(r), headline: r.headline ?? {}, body: r.body ?? {}, cta: r.cta ?? {}, range: [dayjs(String(r.startAt)), dayjs(String(r.endAt))] }
        : { placementKey: "site_sponsor", weight: 1, locales: [...ADMIN_LANGS], headline: {}, body: {}, cta: {}, range: [dayjs(), dayjs().add(7, "day")] },
    );
    setOpen(true);
  };
  return (
    <>
      <Typography.Title level={5} style={{ marginTop: 0 }}>广告位</Typography.Title>
      <PlacementsAdmin key={version} />
      <Typography.Title level={5}>投放的广告</Typography.Title>
      <Flex justify="space-between" align="start" gap={12} wrap style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary" style={{ maxWidth: 760 }}>
          网站列表卡片和网站详情卡片可以只投某个分类，留空 = 所有分类。同一广告位的多个广告按权重比例展示，每次打开页面重新抽取。
          所有广告都标明「赞助」，链接带 rel=&quot;sponsored nofollow&quot;。
        </Typography.Text>
        <Button type="primary" onClick={() => edit()}>新建广告</Button>
      </Flex>
      <Table
        rowKey="id"
        size="middle"
        dataSource={rows}
        scroll={{ x: 1360 }}
        columns={[
          {
            title: "广告", width: 300, render: (_, r) => (
              <Space direction="vertical" size={0}>
                <Space size={4} wrap><Tag color={PLACEMENT_COLOR[(r.placement as { key: string })?.key] ?? "default"}>{PLACEMENT_LABEL[(r.placement as { key: string })?.key] ?? "?"}</Tag>{(r.category as { slug: string } | null)?.slug ? <Tag>{(r.category as { slug: string }).slug}</Tag> : null}<b>Sponsored by {String(r.advertiser)}</b></Space>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>{(r.headline as L)?.zh || (r.headline as L)?.en || String(r.title || "")}</Typography.Text>
              </Space>
            ),
          },
          { title: "落地页", render: (_, r) => <Typography.Text style={{ fontSize: 12 }} ellipsis={{ tooltip: String(r.targetUrl) }}>{String(r.targetUrl)}</Typography.Text>, width: 180 },
          {
            title: "投放语言", width: 150, render: (_, r) => {
              const ls = r.locales as string[] | undefined;
              if (!ls?.length) return <Tag color="purple">全站</Tag>;
              return <Tooltip title={ls.map(langName).join("、")}><span>{ls.slice(0, 3).map((l) => <Tag key={l}>{l}</Tag>)}{ls.length > 3 ? `+${ls.length - 3}` : ""}</span></Tooltip>;
            },
          },
          { title: "文案语言", width: 90, render: (_, r) => { const n = langCount(r.headline); return <Tag color={n === ADMIN_LANGS.length ? "green" : n <= 2 ? "orange" : "blue"}>{n}/{ADMIN_LANGS.length}</Tag>; } },
          { title: "投放期", width: 130, render: (_, r) => `${dayjs(String(r.startAt)).format("YY-MM-DD")} → ${dayjs(String(r.endAt)).year() >= 2099 ? "长期" : dayjs(String(r.endAt)).format("YY-MM-DD")}` },
          { title: "权重", width: 70, dataIndex: "weight" },
          { title: <Tooltip title="当前投放中的广告里，这条广告被展示的比例（按权重计算）">展示占比</Tooltip>, width: 90, render: (_, r) => <b>{share(r)}</b> },
          { title: "曝光", width: 80, dataIndex: "impressions" },
          { title: "点击", width: 70, dataIndex: "clicks" },
          { title: "CTR", width: 80, render: (_, r) => (Number(r.impressions) ? ((Number(r.clicks) / Number(r.impressions)) * 100).toFixed(2) + "%" : "-") },
          { title: "状态", width: 100, dataIndex: "status", render: (v: string, r) => (
            <Switch checkedChildren="投放中" unCheckedChildren="暂停" checked={v === "ACTIVE" && dayjs(String(r.endAt)).isAfter(dayjs())} onChange={async (on) => { await post("setCampaignStatus", { id: r.id, status: on ? "ACTIVE" : "PAUSED" }); load(); }} />
          ) },
          {
            title: "", width: 140, fixed: "right" as const, render: (_, r) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => edit(r)}>编辑</Button>
                <Popconfirm title="删除这条广告？" description="曝光和点击统计也会一起删除，不能恢复。只想停止展示请用“暂停”。" okText="删除" okButtonProps={{ danger: true }} cancelText="取消" onConfirm={async () => { await post("deleteCampaign", { id: r.id }); message.success("已删除"); load(); }}>
                  <Button size="small" danger>删除</Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={open}
        title="广告投放"
        width={860}
        maskClosable={false}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          const v = await form.validateFields();
          const all = form.getFieldsValue(true);
          const [s, e] = v.range as [Dayjs, Dayjs];
          try {
            await post("saveCampaign", {
              ...all, ...v, range: undefined,
              headline: { ...all.headline, ...v.headline }, body: { ...all.body, ...v.body }, cta: { ...all.cta, ...v.cta },
              startAt: s.startOf("day").toISOString(), endAt: e.endOf("day").toISOString(),
            });
            message.success("已保存，前台广告已更新");
            setOpen(false);
            load();
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      >
        <Form form={form} layout="vertical" preserve>
          <Form.Item name="id" hidden><Input /></Form.Item>
          <Row gutter={12}>
            <Col xs={24} md={12}>
              <Form.Item name="placementKey" label="广告位" rules={[{ required: true }]}>
                <Select options={Object.entries(PLACEMENT_LABEL).map(([value, label]) => ({ value, label }))} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item noStyle shouldUpdate={(a, b) => a.placementKey !== b.placementKey}>
                {({ getFieldValue }) => (
                  <Form.Item name="categoryId" label="只投这个分类（可选，留空 = 所有分类）" extra={CATEGORY_SLOTS.includes(getFieldValue("placementKey")) ? undefined : "这个广告位不能按分类投放"}>
                    <Select allowClear showSearch optionFilterProp="label" disabled={!CATEGORY_SLOTS.includes(getFieldValue("placementKey"))} options={meta?.categories.map((c) => ({ value: c.id, label: c.name.zh || c.name.en || c.slug }))} />
                  </Form.Item>
                )}
              </Form.Item>
            </Col>
            <Col xs={24} md={12}><Form.Item name="advertiser" label="广告主（显示为 Sponsored by 广告主）" rules={[{ required: true }]}><Input placeholder="例如 Acme AI" maxLength={40} /></Form.Item></Col>
            <Col xs={24} md={12}>
              <Form.Item name="targetUrl" label="落地页" rules={[{ required: true }, { pattern: /^(https?:\/\/|\/)/, message: "填 https:// 开头的网址，或站内路径如 /advertise" }]} extra="站内路径（如 /advertise）会自动加上访问者的语言，如 /zh/advertise">
                <Input placeholder="https://example.com/?ref=opendirsfun" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}><Form.Item name="imageUrl" label="Logo 地址（可选）"><Input placeholder="https://… 或 /icon.svg" /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item name="toolId" label="推广站内网站（可选，自动带出 Logo 和介绍）"><Select allowClear showSearch optionFilterProp="label" options={meta?.tools.map((t) => ({ value: t.id, label: t.name }))} /></Form.Item></Col>
            <Col xs={12} md={6}>
              <Form.Item name="weight" label="权重" extra="1–100，按比例展示">
                <InputNumber min={1} max={100} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={18}><Form.Item name="range" label="投放期" rules={[{ required: true }]}><DatePicker.RangePicker style={{ width: "100%" }} /></Form.Item></Col>
            <Col xs={24}>
              <Form.Item label="投放语言" required extra="全部勾选 = 全站投放（以后新增的语言也会自动投放）">
                <LocalesPicker />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}><Form.Item name="title" label="内部备注名（可选，仅后台可见）"><Input /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item name="advertiserEmail" label="广告主邮箱（可选）"><Input /></Form.Item></Col>
          </Row>
          <LangTabs
            context="One-line text sponsor ad on a directory of fun websites: a short slogan (under 40 characters) and link text (under 16 characters)"
            primary="headline"
            fields={[
              { name: "headline", label: "广告语（一句话，建议 20 字以内；显示在「Sponsored by 广告主」后面）", maxLength: 40 },
              { name: "body", label: "一句介绍（只在卡片广告位显示，可选）", maxLength: 90 },
              { name: "cta", label: "链接文字（留空 = “了解详情”；手机上不显示）", maxLength: 16 },
            ]}
          />
        </Form>
      </Modal>
    </>
  );
}

// ------------------------------------------------------------------ reviews
function ReviewsTab() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const load = useCallback(async () => setRows(await api("reviews")), []);
  useEffect(() => {
    load();
  }, [load]);
  const mod = async (id: unknown, status: string) => {
    await post("moderateReview", { id, status });
    load();
  };
  return (
    <Table
      rowKey="id"
      dataSource={rows}
      columns={[
        { title: "网站", render: (_, r) => (r.tool as { name: string }).name },
        { title: "评分", dataIndex: "rating", width: 70 },
        { title: "作者", dataIndex: "authorName", width: 120 },
        { title: "内容", dataIndex: "content" },
        { title: "", width: 160, render: (_, r) => <Space><Button size="small" type="primary" onClick={() => mod(r.id, "APPROVED")}>通过</Button><Button size="small" danger onClick={() => mod(r.id, "REJECTED")}>拒绝</Button></Space> },
      ]}
      locale={{ emptyText: "没有待审核的评价" }}
    />
  );
}

// ------------------------------------------------------------------ shell
export default function AdminConsole() {
  const [tab, setTab] = useState("dashboard");
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    api<Meta>("meta").then(setMeta);
  }, []);
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Layout.Header style={{ background: "#fff", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 20px" }}>
        <a href="/" style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700 }}><Logo size={28} id="adm" /> <span style={{ color: "#64748b", fontWeight: 500 }}>后台</span></a>
        <Button icon={<LogoutOutlined />} onClick={async () => { await post("logout"); location.reload(); }}>退出</Button>
      </Layout.Header>
      <Layout.Content style={{ padding: 20, maxWidth: 1400, width: "100%", margin: "0 auto" }}>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          destroyOnHidden
          items={[
            { key: "dashboard", label: "概览", children: <Dashboard go={setTab} /> },
            { key: "review", label: "待审核网站", children: <ToolsTab status="PENDING" meta={meta} /> },
            { key: "tools", label: "已发布网站", children: <ToolsTab status="PUBLISHED" meta={meta} /> },
            { key: "ingest", label: "自动录入", children: <IngestTab /> },
            { key: "ads", label: "广告投放", children: <AdsTab meta={meta} /> },
            { key: "inquiries", label: "广告申请", children: <InquiriesTab meta={meta} /> },
            { key: "affiliate", label: "联盟链接", children: <AffiliateTab /> },
            { key: "blog", label: "博客文章", children: <BlogTab meta={meta} /> },
            { key: "newsletter", label: "邮件订阅", children: <NewsletterTab meta={meta} /> },
            { key: "members", label: "注册用户", children: <MembersTab /> },
            { key: "hubs", label: "主题清单", children: <HubsTab meta={meta} onChange={() => api<Meta>("meta").then(setMeta)} /> },
            { key: "taxonomy", label: "分类与标签", children: <TaxonomyTab onChange={() => api<Meta>("meta").then(setMeta)} /> },
            { key: "faq", label: "常见问题", children: <FaqTab /> },
            { key: "reviews", label: "评价审核", children: <ReviewsTab /> },
            { key: "analytics", label: "访问统计", children: <AnalyticsTab /> },
            { key: "seo", label: "SEO 设置", children: <SeoTab /> },
            { key: "settings", label: "站点设置", children: <SettingsTab /> },
          ]}
        />
      </Layout.Content>
    </Layout>
  );
}
