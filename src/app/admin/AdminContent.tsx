"use client";

import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, MinusCircleOutlined, PlusOutlined, RobotOutlined } from "@ant-design/icons";
import {
  Alert, App, Button, Card, Descriptions, Col, DatePicker, Empty, Flex, Form, Input, InputNumber, Modal, Popconfirm, Row, Segmented, Select, Slider, Space, Switch,
  Table, Tabs, Tag, Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useCallback, useEffect, useRef, useState } from "react";
import SocialIcon from "@/components/SocialIcon";
import { LOCALES, LOCALE_META } from "@/lib/site";
import { api, post } from "./api";
import LangTabs, { ADMIN_LANGS, langCount } from "./LangTabs";
import type { Meta } from "./AdminConsole";

type L = Record<string, string>;
const zhOrEn = (v: unknown) => (v as L)?.zh || (v as L)?.en || "";

// ================================================================== blog

type PostRow = { id: number; slug: string; title: L; status: string; featured: boolean; publishedAt: string | null; updatedAt: string; views: number; hubId: number | null; locales: string[] };

export function BlogTab({ meta }: { meta: Meta | null }) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<PostRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setRows(await api<PostRow[]>("posts"));
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const hubName = (id: number | null) => zhOrEn(meta?.hubs.find((h) => h.id === id)?.name);
  return (
    <Card
      title="博客文章"
      extra={
        <Space>
          <Button icon={<RobotOutlined />} onClick={() => setAiOpen(true)}>AI 写草稿</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing("new")}>写文章</Button>
        </Space>
      }
    >
      <Table
        rowKey="id"
        loading={loading}
        dataSource={rows}
        pagination={{ pageSize: 20 }}
        columns={[
          {
            title: "标题",
            render: (_, r) => (
              <Space direction="vertical" size={0}>
                <Typography.Text strong>{zhOrEn(r.title)}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>/{r.slug}</Typography.Text>
              </Space>
            ),
          },
          {
            title: "状态",
            width: 120,
            render: (_, r) =>
              r.status === "PUBLISHED" ? (
                r.publishedAt && new Date(r.publishedAt) > new Date() ? <Tag color="blue">定时发布</Tag> : <Tag color="green">已发布</Tag>
              ) : (
                <Tag>草稿</Tag>
              ),
          },
          { title: "语言", width: 110, render: (_, r) => r.locales.join(" / ") || "-" },
          { title: "行业", width: 120, render: (_, r) => hubName(r.hubId) || "-" },
          { title: "发布时间", width: 150, render: (_, r) => (r.publishedAt ? dayjs(r.publishedAt).format("YYYY-MM-DD HH:mm") : "-") },
          {
            title: "",
            width: 190,
            render: (_, r) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(r.id)}>编辑</Button>
                {r.status === "PUBLISHED" && (
                  <Button size="small" href={`/zh/blog/${r.slug}`} target="_blank">查看</Button>
                )}
                <Popconfirm title="删除这篇文章？此操作不能撤销" okText="删除" okButtonProps={{ danger: true }} onConfirm={async () => { await post("deletePost", { id: r.id }); message.success("已删除"); load(); }}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
        locale={{ emptyText: "还没有文章" }}
      />
      {editing !== null && (
        <PostEditor
          id={editing === "new" ? null : editing}
          meta={meta}
          onClose={(saved) => {
            setEditing(null);
            if (saved) load();
          }}
        />
      )}
      <AiDraftModal
        open={aiOpen}
        meta={meta}
        onClose={(id) => {
          setAiOpen(false);
          if (id) {
            load();
            setEditing(id);
          }
        }}
      />
    </Card>
  );
}

function AiDraftModal({ open, meta, onClose }: { open: boolean; meta: Meta | null; onClose: (id?: number) => void }) {
  const { message } = App.useApp();
  const [topic, setTopic] = useState("");
  const [hubId, setHubId] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await post<{ id: number }>("aiDraftPost", { topic, hubId });
      message.success("草稿已生成，请检查后发布");
      setTopic("");
      onClose(r.id);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title="AI 写草稿" onCancel={() => onClose()} onOk={run} okText="生成" confirmLoading={busy} destroyOnHidden>
      <Typography.Paragraph type="secondary">
        Claude 会根据站内已核验的网站数据，写一篇中英文双语文章，自动插入网站卡片。生成结果保存为草稿，需要你检查后再发布。大约需要 1–2 分钟。
      </Typography.Paragraph>
      <Input.TextArea rows={3} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="例如：跨境电商卖家最值得用的 有趣网站（商品图、listing 文案、客服）" />
      <Select allowClear placeholder="归属主题清单（可选）" style={{ width: "100%", marginTop: 12 }} value={hubId} onChange={setHubId} options={meta?.hubs.map((h) => ({ value: h.id, label: zhOrEn(h.name) }))} />
    </Modal>
  );
}

type PostForm = {
  slug: string; status: string; publishedAt?: Dayjs | null; hubId?: number | null; featured: boolean; coverUrl?: string; author: string; keywords: string[];
  toolIds: number[]; title: L; excerpt: L; content: L;
};

function PostEditor({ id, meta, onClose }: { id: number | null; meta: Meta | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm<PostForm>();
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(id === null);
  useEffect(() => {
    if (id === null) {
      form.setFieldsValue({ status: "DRAFT", featured: false, author: "opendirs fun 编辑部", keywords: [], toolIds: [], title: {}, excerpt: {}, content: {} });
      return;
    }
    api<Record<string, unknown>>("post", { id: String(id) }).then((p) => {
      form.setFieldsValue({
        ...(p as unknown as PostForm),
        publishedAt: p.publishedAt ? dayjs(p.publishedAt as string) : null,
        toolIds: ((p.tools as { id: number }[]) ?? []).map((t) => t.id),
      });
      setReady(true);
    });
  }, [id, form]);
  const save = async () => {
    const v = await form.validateFields();
    // keep locales the form does not edit (e.g. machine translations) by merging with what was loaded
    const all = form.getFieldsValue(true) as PostForm;
    setSaving(true);
    try {
      await post("savePost", { ...all, ...v, id, publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null, title: { ...all.title, ...v.title }, excerpt: { ...all.excerpt, ...v.excerpt }, content: { ...all.content, ...v.content } });
      message.success("已保存");
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={1100} title={id ? "编辑文章" : "写文章"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} loading={!ready} destroyOnHidden maskClosable={false}>
      <Form form={form} layout="vertical" preserve>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item name="slug" label="网址 slug" rules={[{ required: true, pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: "小写字母、数字、连字符" }]} extra="文章地址：/语言/blog/slug">
              <Input placeholder="best-ai-tools-for-ecommerce" />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="status" label="状态">
              <Select options={[{ value: "DRAFT", label: "草稿" }, { value: "PUBLISHED", label: "发布" }]} />
            </Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="publishedAt" label="发布时间" extra="留空 = 立即；填未来时间 = 定时发布">
              <DatePicker showTime style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="hubId" label="主题清单">
              <Select allowClear options={meta?.hubs.map((h) => ({ value: h.id, label: zhOrEn(h.name) }))} />
            </Form.Item>
          </Col>
          <Col xs={12} md={2}>
            <Form.Item name="featured" label="置顶" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="coverUrl" label="封面图地址（可选）" extra="不填会自动生成渐变封面">
              <Input placeholder="https://..." />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item name="author" label="作者">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={10}>
            <Form.Item name="keywords" label="关键词">
              <Select mode="tags" tokenSeparators={[",", "，"]} placeholder="回车添加" />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name="toolIds" label="文中提到的网站" extra="这些网站的详情页会反向链接到本文（内链对 SEO 有帮助）">
              <Select mode="multiple" showSearch optionFilterProp="label" options={meta?.tools.map((t) => ({ value: t.id, label: t.name }))} />
            </Form.Item>
          </Col>
        </Row>
        <LangTabs
          context="Blog article on a directory of fun websites (Markdown body)"
          fields={[
            { name: "title", label: "标题" },
            { name: "excerpt", label: "摘要（开头直接给出答案，用于搜索结果描述和 AI 引用）", rows: 2 },
            { name: "content", label: "正文（Markdown）", rows: 22, mono: true, extra: "## 二级标题 生成目录；单独一行写 {{tool:网站slug}} 插入网站卡片，例如 {{tool:chatgpt}}；支持表格、列表、引用、链接。" },
          ]}
        />
      </Form>
    </Modal>
  );
}

// ================================================================== hubs

type HubTool = { id: number; slug: string; name: string; logoUrl: string | null; status: string; tagline: L; category: { name: L; icon: string } };
type SectionRow = { id: number; hubId: number; name: L; sort: number; items: { tool: HubTool }[] };
type HubRow = {
  id: number; slug: string; icon: string; hue: number; name: L; tagline: L; description: L; faqs: Record<string, { q: string; a: string }[]>;
  sort: number; enabled: boolean; showInNav: boolean; sections: SectionRow[]; _count: { posts: number };
};

const STATUS_TAG: Record<string, { color: string; text: string }> = {
  PENDING: { color: "orange", text: "待审核·前台不显示" },
  DEAD: { color: "red", text: "已下线·前台不显示" },
  REJECTED: { color: "default", text: "已拒绝·前台不显示" },
  DRAFT: { color: "default", text: "草稿·前台不显示" },
};

function MiniLogo({ tool, size = 28 }: { tool: { name: string; logoUrl: string | null }; size?: number }) {
  return tool.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={tool.logoUrl} alt="" width={size} height={size} style={{ borderRadius: 7, border: "1px solid #e6e8f0", background: "#fff", objectFit: "contain", flex: "none" }} />
  ) : (
    <span style={{ width: size, height: size, borderRadius: 7, background: "#eef2ff", color: "#4f46e5", display: "inline-grid", placeItems: "center", fontWeight: 700, flex: "none" }}>{tool.name.slice(0, 1)}</span>
  );
}

/** Type-ahead search over the whole catalog; picks one or more tools to add to a group. */
function ToolPicker({ exclude, onAdd }: { exclude: number[]; onAdd: (ids: number[]) => Promise<void> }) {
  const [options, setOptions] = useState<HubTool[]>([]);
  const [value, setValue] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const known = useRef(new Map<number, HubTool>());
  const search = (q: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (!q.trim()) return setOptions([]);
    timer.current = setTimeout(async () => {
      setLoading(true);
      const rows = await api<HubTool[]>("searchTools", { q, exclude: exclude.join(",") });
      rows.forEach((r) => known.current.set(r.id, r));
      setOptions(rows);
      setLoading(false);
    }, 250);
  };
  const add = async () => {
    setAdding(true);
    try {
      await onAdd(value);
      setValue([]);
      setOptions([]);
    } finally {
      setAdding(false);
    }
  };
  const selected = value.map((id) => known.current.get(id)).filter(Boolean) as HubTool[];
  return (
    <Flex gap={8}>
      <Select
        mode="multiple"
        showSearch
        filterOption={false}
        onSearch={search}
        value={value}
        onChange={setValue}
        loading={loading}
        placeholder="输入网站名称、域名或简介关键词，从网站库中搜索添加…"
        notFoundContent={loading ? "搜索中…" : "输入文字开始搜索"}
        style={{ flex: 1 }}
        optionLabelProp="label"
        options={[...selected.filter((t) => !options.some((o) => o.id === t.id)), ...options].map((t) => ({
          value: t.id,
          label: t.name,
          title: t.name,
          desc: t,
        }))}
        optionRender={(o) => {
          const t = (o.data as { desc: HubTool }).desc;
          return (
            <Flex gap={10} align="center">
              <MiniLogo tool={t} size={24} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <b>{t.name}</b>{" "}
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.category.icon} {zhOrEn(t.category.name)}</Typography.Text>
                {STATUS_TAG[t.status] && <Tag color={STATUS_TAG[t.status].color} style={{ marginInlineStart: 6 }}>{STATUS_TAG[t.status].text}</Tag>}
                <div style={{ fontSize: 12, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{zhOrEn(t.tagline)}</div>
              </span>
            </Flex>
          );
        }}
      />
      <Button type="primary" icon={<PlusOutlined />} disabled={!value.length} loading={adding} onClick={add}>
        添加{value.length > 1 ? ` ${value.length} 个` : ""}
      </Button>
    </Flex>
  );
}

function SectionPanel({ section, index, total, onChanged, onEdit, onMove }: { section: SectionRow; index: number; total: number; onChanged: () => void; onEdit: () => void; onMove: (dir: -1 | 1) => void }) {
  const { message } = App.useApp();
  const [items, setItems] = useState(section.items.map((i) => i.tool));
  useEffect(() => setItems(section.items.map((i) => i.tool)), [section]);
  const move = async (i: number, dir: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setItems(next);
    await post("reorderSection", { sectionId: section.id, toolIds: next.map((t) => t.id) });
  };
  const remove = async (t: HubTool) => {
    await post("removeSectionTool", { sectionId: section.id, toolId: t.id });
    setItems((xs) => xs.filter((x) => x.id !== t.id));
    message.success(`已将「${t.name}」移出本分组，网站本身仍在网站上`);
    onChanged();
  };
  const add = async (ids: number[]) => {
    try {
      const r = await post<{ added: number }>("addSectionTools", { sectionId: section.id, toolIds: ids });
      message.success(`已添加 ${r.added} 个网站`);
      onChanged();
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  const visible = items.filter((t) => t.status === "PUBLISHED").length;
  return (
    <Card
      size="small"
      style={{ marginBottom: 14 }}
      title={
        <Space>
          <span>{zhOrEn(section.name)}</span>
          <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 13 }}>
            {items.length} 个网站{visible !== items.length ? `（前台显示 ${visible} 个）` : ""}
          </Typography.Text>
        </Space>
      }
      extra={
        <Space size={4}>
          <Button size="small" disabled={index === 0} onClick={() => onMove(-1)}>↑</Button>
          <Button size="small" disabled={index === total - 1} onClick={() => onMove(1)}>↓</Button>
          <Button size="small" icon={<EditOutlined />} onClick={onEdit}>改名</Button>
          <Popconfirm title="删除这个分组？" description="只删除分组和其中的网站关联，网站本身仍在网站上。" okText="删除" okButtonProps={{ danger: true }} onConfirm={async () => { await post("deleteSection", { id: section.id }); onChanged(); }}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      }
    >
      <ToolPicker exclude={items.map((t) => t.id)} onAdd={add} />
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={items}
        style={{ marginTop: 10 }}
        locale={{ emptyText: "这个分组还没有网站，在上方搜索添加" }}
        columns={[
          { title: "#", width: 44, render: (_, __, i) => <Typography.Text type="secondary">{i + 1}</Typography.Text> },
          {
            title: "网站",
            render: (_, t) => (
              <Flex gap={10} align="center">
                <MiniLogo tool={t} />
                <span style={{ minWidth: 0 }}>
                  <a href={`/zh/sites/${t.slug}`} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>{t.name}</a>
                  {STATUS_TAG[t.status] && <Tag color={STATUS_TAG[t.status].color} style={{ marginInlineStart: 8 }}>{STATUS_TAG[t.status].text}</Tag>}
                  <div style={{ fontSize: 12, color: "#64748b" }}>{zhOrEn(t.tagline)}</div>
                </span>
              </Flex>
            ),
          },
          { title: "分类", width: 150, render: (_, t) => <Typography.Text type="secondary">{t.category.icon} {zhOrEn(t.category.name)}</Typography.Text> },
          {
            title: "",
            width: 150,
            render: (_, t, i) => (
              <Space size={4}>
                <Button size="small" disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                <Button size="small" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</Button>
                <Popconfirm title={`将「${t.name}」移出本分组？`} description="只从这个主题清单分组中移除，网站本身仍在网站上。" okText="移出" onConfirm={() => remove(t)}>
                  <Button size="small">移出</Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
    </Card>
  );
}

export function HubsTab({ onChange }: { meta: Meta | null; onChange: () => void }) {
  const { message } = App.useApp();
  const [hubs, setHubs] = useState<HubRow[] | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [hubEdit, setHubEdit] = useState<HubRow | "new" | null>(null);
  const [secEdit, setSecEdit] = useState<{ hubId: number; row: SectionRow | null } | null>(null);
  const load = useCallback(async () => {
    const rows = await api<HubRow[]>("hubs");
    setHubs(rows);
    setCurrent((c) => (c && rows.some((h) => h.id === c) ? c : rows[0]?.id ?? null));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const changed = () => {
    load();
    onChange();
  };
  const hub = hubs?.find((h) => h.id === current) ?? null;
  const moveSection = async (i: number, dir: -1 | 1) => {
    if (!hub) return;
    const list = [...hub.sections];
    [list[i], list[i + dir]] = [list[i + dir], list[i]];
    await Promise.all(list.map((s, k) => (s.sort === k ? null : post("saveSection", { id: s.id, hubId: hub.id, name: s.name, sort: k }))));
    load();
  };
  const toolCount = (h: HubRow) => new Set(h.sections.flatMap((s) => s.items.map((i) => i.tool.id))).size;
  return (
    <Row gutter={16}>
      <Col xs={24} md={7} lg={6}>
        <Card
          size="small"
          title="主题清单"
          extra={<Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setHubEdit("new")}>新建</Button>}
          styles={{ body: { padding: 6 } }}
          loading={hubs === null}
        >
          {hubs?.length === 0 && <Empty description="还没有主题清单" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
          {hubs?.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => setCurrent(h.id)}
              style={{
                display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 10px", border: "none", borderRadius: 10, cursor: "pointer", textAlign: "start",
                background: h.id === current ? `hsl(${h.hue} 90% 95%)` : "transparent",
              }}
            >
              <span style={{ width: 30, height: 30, borderRadius: 9, display: "grid", placeItems: "center", background: `hsl(${h.hue} 90% 93%)`, fontSize: 16, flex: "none" }}>{h.icon}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 14 }}>{zhOrEn(h.name)}</b>
                <span style={{ fontSize: 12, color: "#64748b" }}>{h.sections.length} 个分组 · {toolCount(h)} 个网站{!h.enabled ? " · 已停用" : ""}</span>
              </span>
            </button>
          ))}
        </Card>
      </Col>
      <Col xs={24} md={17} lg={18}>
        {hub ? (
          <>
            <Card size="small" style={{ marginBottom: 14 }}>
              <Flex justify="space-between" align="center" wrap gap={10}>
                <Space>
                  <span style={{ width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: `hsl(${hub.hue} 90% 93%)`, fontSize: 20 }}>{hub.icon}</span>
                  <span>
                    <Typography.Title level={5} style={{ margin: 0 }}>
                      {zhOrEn(hub.name)} {!hub.enabled && <Tag>已停用</Tag>}
                      {hub.enabled && !hub.showInNav && <Tag>不在菜单显示</Tag>}
                    </Typography.Title>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>/lists/{hub.slug} · {zhOrEn(hub.tagline)}</Typography.Text>
                  </span>
                </Space>
                <Space>
                  {hub.enabled && <Button href={`/zh/lists/${hub.slug}`} target="_blank">查看页面</Button>}
                  <Button icon={<EditOutlined />} onClick={() => setHubEdit(hub)}>编辑导航信息</Button>
                  <Popconfirm title={`删除「${zhOrEn(hub.name)}」？`} description="会删除这个导航和它的分组，网站本身仍在网站上。" okText="删除" okButtonProps={{ danger: true }} onConfirm={async () => { await post("deleteHub", { id: hub.id }); message.success("已删除"); changed(); }}>
                    <Button danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              </Flex>
            </Card>
            {hub.sections.map((s, i) => (
              <SectionPanel key={s.id} section={s} index={i} total={hub.sections.length} onChanged={changed} onEdit={() => setSecEdit({ hubId: hub.id, row: s })} onMove={(d) => moveSection(i, d)} />
            ))}
            <Button type="dashed" block icon={<PlusOutlined />} onClick={() => setSecEdit({ hubId: hub.id, row: null })}>添加分组</Button>
          </>
        ) : (
          hubs !== null && <Empty description="新建一个主题清单开始维护" />
        )}
      </Col>
      {hubEdit && <HubEditor hub={hubEdit === "new" ? null : hubEdit} onClose={(saved) => { setHubEdit(null); if (saved) changed(); }} />}
      {secEdit && <SectionEditor hubId={secEdit.hubId} row={secEdit.row} nextSort={hub?.sections.length ?? 0} onClose={(saved) => { setSecEdit(null); if (saved) changed(); }} />}
    </Row>
  );
}

function HubEditor({ hub, onClose }: { hub: HubRow | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const hue = Form.useWatch("hue", form) ?? 250;
  const icon = Form.useWatch("icon", form) ?? "🧭";
  useEffect(() => {
    form.setFieldsValue(hub ?? { icon: "🧭", hue: 250, sort: 0, enabled: true, showInNav: true, name: {}, tagline: {}, description: {}, faqs: {} });
  }, [hub, form]);
  const save = async () => {
    const v = await form.validateFields();
    const all = form.getFieldsValue(true);
    setSaving(true);
    try {
      const merge = (k: string) => ({ ...(hub?.[k as keyof HubRow] as object), ...all[k], ...v[k] });
      await post("saveHub", { ...all, ...v, id: hub?.id, name: merge("name"), tagline: merge("tagline"), description: merge("description"), faqs: merge("faqs") });
      message.success("已保存");
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={860} title={hub ? "编辑主题清单" : "新建主题清单"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} destroyOnHidden maskClosable={false}>
      <Form form={form} layout="vertical" preserve>
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item name="slug" label="网址 slug" rules={[{ required: true, pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: "小写字母、数字、连字符" }]} extra="例如 ecommerce → /zh/lists/ecommerce">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={8} md={3}>
            <Form.Item name="icon" label="图标">
              <Input maxLength={8} style={{ textAlign: "center", fontSize: 18 }} />
            </Form.Item>
          </Col>
          <Col xs={16} md={7}>
            <Form.Item label={<Space>主题色 <span style={{ display: "inline-grid", placeItems: "center", width: 24, height: 24, borderRadius: 7, background: `hsl(${hue} 90% 92%)`, color: `hsl(${hue} 60% 40%)` }}>{icon}</span></Space>}>
              <Form.Item name="hue" noStyle>
                <Slider min={0} max={360} styles={{ track: { background: `hsl(${hue} 70% 55%)` } }} />
              </Form.Item>
            </Form.Item>
          </Col>
          <Col xs={8} md={2}>
            <Form.Item name="sort" label="排序">
              <InputNumber style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={8} md={2}>
            <Form.Item name="enabled" label="启用" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={8} md={2}>
            <Form.Item name="showInNav" label="菜单" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
        <LangTabs
          context="Theme list page of a directory of fun websites (name, one-line tagline, intro, FAQ)"
          extraFields={["faqs"]}
          fields={[
            { name: "name", label: "名称", maxLength: 40 },
            { name: "tagline", label: "一句话介绍（菜单和卡片上显示）" },
            { name: "description", label: "导语（页面顶部，SEO 描述）", rows: 3 },
          ]}
        >
          {(l) => (
            <>
              <Typography.Text strong>常见问题（输出 FAQPage 结构化数据）</Typography.Text>
              <Form.List name={["faqs", l]}>
                {(fields, { add, remove }) => (
                  <div style={{ marginTop: 8 }}>
                    {fields.map((f) => (
                      <Flex key={f.key} gap={8} align="start">
                        <Form.Item name={[f.name, "q"]} style={{ flex: 1 }}>
                          <Input placeholder="问题" />
                        </Form.Item>
                        <Form.Item name={[f.name, "a"]} style={{ flex: 2 }}>
                          <Input.TextArea rows={1} autoSize placeholder="回答" />
                        </Form.Item>
                        <MinusCircleOutlined style={{ marginTop: 9 }} onClick={() => remove(f.name)} />
                      </Flex>
                    ))}
                    <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={() => add({ q: "", a: "" })}>添加问题</Button>
                  </div>
                )}
              </Form.List>
            </>
          )}
        </LangTabs>
      </Form>
    </Modal>
  );
}

function SectionEditor({ hubId, row, nextSort, onClose }: { hubId: number; row: SectionRow | null; nextSort: number; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    form.setFieldsValue(row ? { name: row.name } : { name: {} });
  }, [row, form]);
  const save = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      await post("saveSection", { id: row?.id, hubId, name: { ...row?.name, ...v.name }, sort: row ? row.sort : nextSort });
      message.success(row ? "已保存" : "分组已创建，可以开始添加网站");
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={560} title={row ? "修改分组名称" : "添加分组"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} destroyOnHidden>
      <Form form={form} layout="vertical">
        <Form.Item name={["name", "zh"]} label="分组名称（中文）">
          <Input placeholder="例如：商品图与设计" />
        </Form.Item>
        <Form.Item name={["name", "en"]} label="分组名称（English）">
          <Input placeholder="e.g. Product photos & design" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// ================================================================== affiliate links

type AffRow = {
  id: number; slug: string; name: string; logoUrl: string | null; url: string; status: string; affiliateUrl: string | null; affiliateNote: string | null;
  clicks: number; updatedAt?: string; category: { name: L; icon: string };
};
type AffPick = Pick<AffRow, "id" | "slug" | "name" | "logoUrl" | "url" | "affiliateUrl" | "status" | "category">;

/** Add or edit one tool's affiliate link. Adding: type to search the catalog, pick a tool, paste the link. */
function AffiliateEditor({ row, onClose }: { row: AffRow | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [tool, setTool] = useState<AffPick | null>(row);
  const [options, setOptions] = useState<AffPick[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    form.setFieldsValue({ toolId: row?.id, affiliateUrl: row?.affiliateUrl ?? "", affiliateNote: row?.affiliateNote ?? "" });
  }, [row, form]);
  const search = (q: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (!q.trim()) return setOptions([]);
    timer.current = setTimeout(async () => {
      setSearching(true);
      try {
        setOptions(await api<AffPick[]>("searchTools", { q }));
      } finally {
        setSearching(false);
      }
    }, 250);
  };
  const save = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      await post("setAffiliate", { id: tool!.id, affiliateUrl: v.affiliateUrl, affiliateNote: v.affiliateNote });
      message.success(`已保存，${tool!.name} 的「访问官网」现在使用联盟链接`);
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={640} title={row ? `编辑联盟链接：${row.name}` : "添加联盟链接"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} destroyOnHidden maskClosable={false}>
      <Form form={form} layout="vertical">
        {row && (
          <Form.Item label="网站">
            <Space><MiniLogo tool={row} /><b>{row.name}</b></Space>
          </Form.Item>
        )}
        <Form.Item name="toolId" label="网站" hidden={Boolean(row)} rules={[{ required: true, message: "请搜索并选择一个网站" }]}>
          {row ? (
            <Input />
          ) : (
            <Select
              showSearch
              autoFocus
              placeholder="输入网站名称或域名搜索，例如 cursor"
              filterOption={false}
              onSearch={search}
              loading={searching}
              notFoundContent={searching ? "搜索中…" : "输入文字开始搜索"}
              onChange={(id: number) => {
                const t = options.find((o) => o.id === id) ?? null;
                setTool(t);
                if (t?.affiliateUrl) form.setFieldsValue({ affiliateUrl: t.affiliateUrl });
              }}
              options={options.map((t) => ({
                value: t.id,
                label: (
                  <Flex gap={8} align="center">
                    <MiniLogo tool={t} size={22} />
                    <span>{t.name}</span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</Typography.Text>
                    {t.affiliateUrl && <Tag color="green" style={{ marginInlineStart: "auto" }}>已设置</Tag>}
                  </Flex>
                ),
              }))}
            />
          )}
        </Form.Item>
        {tool && (
          <Typography.Paragraph type="secondary" style={{ marginTop: -12 }}>
            官网：{tool.url}
            {!row && tool.affiliateUrl && <Typography.Text type="warning">（这个网站已经有联盟链接，保存会覆盖）</Typography.Text>}
          </Typography.Paragraph>
        )}
        <Form.Item name="affiliateUrl" label="联盟链接" rules={[{ required: true, message: "请填写联盟链接" }, { pattern: /^https?:\/\/\S+$/, message: "需以 https:// 开头" }]}>
          <Input placeholder="https://example.com/?via=opendirsfun" allowClear />
        </Form.Item>
        <Form.Item name="affiliateNote" label="备注（仅后台可见）">
          <Input placeholder="联盟平台、佣金比例、账号等" maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function AffiliateTab() {
  const { message } = App.useApp();
  const [rows, setRows] = useState<AffRow[] | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AffRow | null | undefined>(undefined);
  const [candKey, setCandKey] = useState(0);
  const load = useCallback(async () => setRows(await api<AffRow[]>("affiliates", { q })), [q]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  const clear = async (r: AffRow) => {
    try {
      await post("setAffiliate", { id: r.id, affiliateUrl: "", affiliateNote: "" });
      message.success(`已清除，${r.name} 恢复为官网链接`);
      load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  return (
    <>
    <Card
      title={`联盟链接${rows ? `（${rows.length}）` : ""}`}
      extra={
        <Space wrap>
          <Input.Search allowClear placeholder="搜索已添加的网站、域名或备注" style={{ width: 240 }} value={q} onChange={(e) => setQ(e.target.value)} />
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>添加联盟链接</Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">
        这里只列出已经设置了联盟链接的网站。点「添加联盟链接」，输入网站名称搜索并选择，填入链接后保存即可。设置后，前台「访问官网」按钮（网站详情页、手机端悬浮栏）
        会改用联盟链接，并自动加上 rel=&quot;sponsored&quot; 和披露说明；没设置的网站保持官网链接。结构化数据、给 AI 的数据和公开 API 始终使用官网地址。
      </Typography.Paragraph>
      <Table<AffRow>
        rowKey="id"
        size="middle"
        loading={!rows}
        dataSource={rows ?? []}
        scroll={{ x: 900 }}
        pagination={{ pageSize: 20, hideOnSinglePage: true, showTotal: (t) => `共 ${t} 个` }}
        locale={{ emptyText: <Empty description={q ? "没有匹配的记录" : "还没有联盟链接，点右上角「添加联盟链接」"} /> }}
        columns={[
          {
            title: "网站", width: 220, render: (_, r) => (
              <Space>
                <MiniLogo tool={r} />
                <span>
                  <a href={`/zh/sites/${r.slug}`} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>{r.name}</a>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>{r.category.icon} {zhOrEn(r.category.name)}</div>
                </span>
              </Space>
            ),
          },
          {
            title: "联盟链接", render: (_, r) => (
              <Typography.Text style={{ fontSize: 13 }} ellipsis={{ tooltip: r.affiliateUrl }} copyable={{ text: r.affiliateUrl ?? "" }}>
                <a href={r.affiliateUrl ?? undefined} target="_blank" rel="noopener noreferrer">{r.affiliateUrl}</a>
              </Typography.Text>
            ),
          },
          { title: "备注", dataIndex: "affiliateNote", width: 180, render: (v: string | null) => <Typography.Text type="secondary" ellipsis={{ tooltip: v }}>{v || "—"}</Typography.Text> },
          { title: "访问点击", dataIndex: "clicks", width: 90 },
          {
            title: "", width: 140, fixed: "right" as const, render: (_, r) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(r)}>编辑</Button>
                <Popconfirm title={`清除 ${r.name} 的联盟链接？`} description="前台将恢复使用官网链接。" okText="清除" onConfirm={() => clear(r)}>
                  <Button size="small" danger>清除</Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      {editing !== undefined && <AffiliateEditor row={editing} onClose={(saved) => { setEditing(undefined); if (saved) { load(); setCandKey((k) => k + 1); } }} />}
    </Card>
    <AffiliateCandidates key={candKey} onAdd={(r) => setEditing(r)} />
    </>
  );
}

/** Most clicked tools without an affiliate link: apply to their partner programmes in this order. */
function AffiliateCandidates({ onAdd }: { onAdd: (r: AffRow) => void }) {
  const [rows, setRows] = useState<(AffRow & { views: number })[] | null>(null);
  useEffect(() => {
    api<(AffRow & { views: number })[]>("affiliateCandidates").then(setRows);
  }, []);
  return (
    <Card title="建议申请联盟计划的网站" style={{ marginTop: 16 }}>
      <Typography.Paragraph type="secondary">
        按「访问官网」点击量排序，只列出还没有联盟链接的网站（前 50 个）。点击越多，加上联盟链接后的分成越多。
        一般在对方官网底部找 Affiliate / Partner / Referral 入口申请；付费（PAID / FREEMIUM）的 SaaS 通常有 20–30% 的分成。
      </Typography.Paragraph>
      <Table
        rowKey="id"
        size="small"
        loading={!rows}
        dataSource={rows ?? []}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        columns={[
          { title: "#", width: 50, render: (_, __, i) => i + 1 },
          {
            title: "网站", render: (_, r) => (
              <Space>
                <MiniLogo tool={r} />
                <a href={`/zh/sites/${r.slug}`} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>{r.name}</a>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.category.icon} {zhOrEn(r.category.name)}</Typography.Text>
              </Space>
            ),
          },
          { title: "官网", dataIndex: "url", ellipsis: true, render: (v: string) => <a href={v} target="_blank" rel="noopener noreferrer">{v}</a> },
          { title: "访问点击", dataIndex: "clicks", width: 90 },
          { title: "浏览", dataIndex: "views", width: 80 },
          { title: "", width: 120, render: (_, r) => <Button size="small" icon={<PlusOutlined />} onClick={() => onAdd({ ...r, affiliateUrl: null, affiliateNote: null, status: "PUBLISHED" })}>填联盟链接</Button> },
        ]}
      />
    </Card>
  );
}

// ================================================================== ad requests

type Inquiry = {
  id: number; company: string; url: string; placementKey: string | null; budget: string | null; email: string | null; telegram: string | null;
  note: string | null; locale: string; status: string; adminNote: string | null; createdAt: string;
};

const INQ_STATUS = [
  { value: "NEW", label: "新申请", color: "red" },
  { value: "CONTACTED", label: "已联系", color: "blue" },
  { value: "WON", label: "已成交", color: "green" },
  { value: "CLOSED", label: "已关闭", color: "default" },
];

export function InquiriesTab({ meta }: { meta: Meta | null }) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<Inquiry[] | null>(null);
  const [filter, setFilter] = useState<string>("OPEN");
  const load = useCallback(async () => setRows(await api<Inquiry[]>("inquiries")), []);
  useEffect(() => {
    load();
  }, [load]);
  const update = async (id: number, data: Record<string, unknown>) => {
    await post("updateInquiry", { id, ...data });
    setRows((rs) => rs?.map((r) => (r.id === id ? { ...r, ...data } : r)) ?? null);
  };
  const placementName = (k: string | null) => (k ? meta?.placements.find((p) => p.key === k)?.name ?? k : "未确定");
  const shown = (rows ?? []).filter((r) => (filter === "ALL" ? true : filter === "OPEN" ? r.status === "NEW" || r.status === "CONTACTED" : r.status === filter));
  return (
    <Card
      title="广告申请"
      extra={
        <Space>
          <Select
            value={filter}
            onChange={setFilter}
            style={{ width: 140 }}
            options={[{ value: "OPEN", label: "待跟进" }, { value: "ALL", label: "全部" }, ...INQ_STATUS.map((s) => ({ value: s.value, label: s.label }))]}
          />
          <Button onClick={load}>刷新</Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">来自前台「提交广告」页面的投放申请。联系对方后把状态改为「已联系」；确定投放后到「广告投放」里创建广告。</Typography.Paragraph>
      <Table
        rowKey="id"
        loading={rows === null}
        dataSource={shown}
        pagination={{ pageSize: 20 }}
        scroll={{ x: 980 }}
        locale={{ emptyText: "暂无广告申请" }}
        columns={[
          { title: "时间", width: 110, render: (_, r) => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{dayjs(r.createdAt).format("MM-DD HH:mm")}</Typography.Text> },
          {
            title: "产品",
            render: (_, r) => (
              <Space direction="vertical" size={0}>
                <b>{r.company}</b>
                <a href={r.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>{r.url.replace(/^https?:\/\//, "")}</a>
              </Space>
            ),
          },
          {
            title: "需求",
            width: 220,
            render: (_, r) => (
              <Space direction="vertical" size={0} style={{ fontSize: 13 }}>
                <span>广告位：{placementName(r.placementKey)}</span>
                {r.budget && <span>预算/时间：{r.budget}</span>}
                {r.note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.note}</Typography.Text>}
              </Space>
            ),
          },
          {
            title: "联系方式",
            width: 200,
            render: (_, r) => (
              <Space direction="vertical" size={0} style={{ fontSize: 13 }}>
                {r.email && <a href={`mailto:${r.email}`}>✉️ {r.email}</a>}
                {r.telegram && <a href={`https://t.me/${r.telegram.replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer">✈️ {r.telegram}</a>}
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>语言：{r.locale}</Typography.Text>
              </Space>
            ),
          },
          {
            title: "状态",
            width: 120,
            render: (_, r) => (
              <Select size="small" value={r.status} style={{ width: 100 }} onChange={(v) => update(r.id, { status: v })} options={INQ_STATUS.map((s) => ({ value: s.value, label: <Tag color={s.color} style={{ margin: 0 }}>{s.label}</Tag> }))} />
            ),
          },
          {
            title: "跟进备注",
            width: 200,
            render: (_, r) => (
              <Input.TextArea
                size="small"
                autoSize={{ minRows: 1, maxRows: 4 }}
                defaultValue={r.adminNote ?? ""}
                placeholder="仅后台可见"
                onBlur={(e) => e.target.value !== (r.adminNote ?? "") && update(r.id, { adminNote: e.target.value })}
              />
            ),
          },
          {
            title: "",
            width: 50,
            render: (_, r) => (
              <Popconfirm title="删除这条申请？" okText="删除" okButtonProps={{ danger: true }} onConfirm={async () => { await post("deleteInquiry", { id: r.id }); message.success("已删除"); load(); }}>
                <Button size="small" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            ),
          },
        ]}
      />
    </Card>
  );
}

// ================================================================== settings

const CHANNELS = [
  { value: "email", label: "邮箱" },
  { value: "wechat", label: "微信" },
  { value: "telegram", label: "Telegram" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "phone", label: "电话" },
  { value: "link", label: "链接 / 表单" },
];
const SOCIAL = ["GitHub", "Discord", "YouTube", "LinkedIn", "WeChat", "Weibo", "TikTok", "Reddit"];

/** Admin → 站点设置 → 付费收录 (paid verified listing on the submit page). */
function MonetizationCard() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api<Record<string, Record<string, unknown>>>("settings").then((s) => {
      form.setFieldsValue({ fastEnabled: false, fastPrice: "$49", freeDelayDays: 0, ...(s.monetization ?? {}) });
      setLoaded(true);
    });
  }, [form]);
  const save = async () => {
    setSaving(true);
    try {
      await post("saveSetting", { key: "monetization", value: form.getFieldsValue(true) });
      message.success("已保存，提交页已更新");
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card title="付费收录（认证收录）" loading={!loaded} extra={<a href="/zh/submit" target="_blank">查看提交页</a>}>
      <Typography.Paragraph type="secondary">
        开启后，提交页多一个「认证收录」选项：付款后 24 小时内上线、带「已认证」标志、优先审核，已收录的网站也可以买认证。免费收录照常保留。
        付款在外部收款页完成（Stripe / Lemon Squeezy / Creem 的付款链接，或写有收款方式的页面）；收到钱后，到「自动录入 → 录入任务」点「已付款，认证上线」。
        认证只显示标志，不影响排名。
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Col xs={24} md={4}>
            <Form.Item name="fastEnabled" label="开启认证收录" valuePropName="checked"><Switch /></Form.Item>
          </Col>
          <Col xs={24} md={5}>
            <Form.Item name="fastPrice" label="价格（原样显示）" extra="例如 $49 或 ¥299"><Input maxLength={20} /></Form.Item>
          </Col>
          <Col xs={24} md={10}>
            <Form.Item name="fastPayUrl" label="付款链接" extra="可写 {job}，会替换成提交编号，方便对账，例如 https://buy.stripe.com/xxx?client_reference_id={job}">
              <Input placeholder="https://buy.stripe.com/..." />
            </Form.Item>
          </Col>
          <Col xs={24} md={5}>
            <Form.Item name="freeDelayDays" label="免费收录延后处理（天）" extra="0 = 立即处理；设成 3–7 天能让付费更有吸引力">
              <InputNumber min={0} max={30} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        <Button type="primary" loading={saving} onClick={save}>保存</Button>
      </Form>
    </Card>
  );
}

type ShieldEvent = { at: number; ip: string; reason: string; ua: string; path: string };
type ShieldBan = { ip: string; until: number; reason: string; at: number; ua: string };
type ShieldState = { since: number; counts: Record<string, number>; bans: ShieldBan[]; recent: ShieldEvent[] };
const SHIELD_REASON: Record<string, { label: string; color: string }> = {
  "page-limit": { label: "页面限速", color: "orange" },
  "api-limit": { label: "接口限速", color: "gold" },
  "sites-limit": { label: "每日网站上限", color: "gold" },
  tool: { label: "脚本/无头浏览器", color: "purple" },
  "fake-bot": { label: "冒充搜索引擎", color: "magenta" },
  challenge: { label: "浏览器验证", color: "blue" },
  honeypot: { label: "蜜罐", color: "red" },
  repeat: { label: "反复超限", color: "volcano" },
  ban: { label: "封禁", color: "red" },
};
const reasonTag = (r: string) => <Tag color={SHIELD_REASON[r]?.color}>{SHIELD_REASON[r]?.label ?? r}</Tag>;

function ShieldCard() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState<ShieldState | null>(null);
  const refresh = useCallback(() => api<ShieldState>("shield").then(setState).catch(() => {}), []);
  useEffect(() => {
    api<Record<string, Record<string, unknown>>>("settings").then((s) => {
      const v = (s.shield ?? {}) as Record<string, unknown>;
      form.setFieldsValue({
        enabled: true, pagesPerMin: 60, pagesPerHour: 600, apiPerMin: 30, apiPerDay: 2000, blockTools: true, banMinutes: 60,
        verifyBots: true, challenge: true, challengeAfter: 30, sitesPerDay: 300,
        ...v,
        allowIps: Array.isArray(v.allowIps) ? (v.allowIps as string[]).join("\n") : "",
      });
      setLoaded(true);
    });
    refresh();
  }, [form, refresh]);
  const save = async () => {
    setSaving(true);
    try {
      await post("saveSetting", { key: "shield", value: form.getFieldsValue(true) });
      message.success("已保存，1 分钟内生效");
      refresh();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const doUnban = async (ip?: string) => {
    await post("unban", ip ? { ip } : {});
    message.success(ip ? `已解封 ${ip}` : "已全部解封");
    refresh();
  };
  const t = (ms: number) => dayjs(ms).format("MM-DD HH:mm:ss");
  return (
    <Card title="防爬虫" loading={!loaded} extra={<Button size="small" onClick={refresh}>刷新状态</Button>}>
      <Typography.Paragraph type="secondary">
        按 IP 限制访问速度，拒绝 python-requests、curl、Scrapy、无头浏览器等脚本直接抓网页，反复超限或点了页面里隐藏的「蜜罐」链接的 IP 会被临时封禁。
        搜索引擎和 AI 爬虫（Google、Bing、百度、GPTBot、ClaudeBot、Perplexity 等）照常收录，额度更高；自称 Google、Bing、百度等搜索引擎的，会反查 IP 核实，冒充的直接拒绝。
        翻页较多的访客要通过一次浏览器验证（自动完成，约一秒，24 小时内不再出现）。数据接口 /api/v1 允许脚本调用，未登录只能取每次查询的前 24 个，每天领取总数也有上限。
        你登录后台的浏览器不受限制。计数和封禁保存在内存里，每次部署后清零。
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Col xs={12} md={3}>
            <Form.Item name="enabled" label="开启" valuePropName="checked"><Switch /></Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="blockTools" label="拒绝脚本抓网页" valuePropName="checked"><Switch /></Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="pagesPerMin" label="页面 / 每分钟" extra="每个 IP"><InputNumber min={10} max={1000} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="pagesPerHour" label="页面 / 每小时"><InputNumber min={50} max={20000} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={12} md={3}>
            <Form.Item name="apiPerMin" label="接口 / 每分钟"><InputNumber min={5} max={1000} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={12} md={3}>
            <Form.Item name="apiPerDay" label="接口 / 每天"><InputNumber min={100} max={100000} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={12} md={3}>
            <Form.Item name="banMinutes" label="封禁（分钟）" extra="蜜罐封 6 倍"><InputNumber min={5} max={1440} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={12} md={5}>
            <Form.Item name="verifyBots" label="核实搜索引擎爬虫" valuePropName="checked"><Switch /></Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="challenge" label="浏览器验证" valuePropName="checked"><Switch /></Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="challengeAfter" label="每小时看多少页后验证"><InputNumber min={5} max={1000} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="sitesPerDay" label="每天可看的不同网站" extra="每个访客"><InputNumber min={30} max={20000} style={{ width: "100%" }} /></Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name="allowIps" label="IP 白名单" extra="一行一个，不受任何限制；IP 段写前缀，例如 203.0.113.">
              <Input.TextArea rows={2} placeholder={"203.0.113.10\n198.51.100."} />
            </Form.Item>
          </Col>
        </Row>
        <Button type="primary" loading={saving} onClick={save}>保存</Button>
      </Form>
      {state && (
        <div style={{ marginTop: 24 }}>
          <Typography.Title level={5}>
            运行状态 <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>（{t(state.since)} 起）</Typography.Text>
          </Typography.Title>
          <Space wrap style={{ marginBottom: 12 }}>
            {Object.keys(SHIELD_REASON).map((r) => (
              <span key={r}>{reasonTag(r)}{state.counts[r] ?? 0}</span>
            ))}
          </Space>
          <Flex justify="space-between" align="center" style={{ margin: "8px 0" }}>
            <Typography.Text strong>封禁中的 IP（{state.bans.length}）</Typography.Text>
            {state.bans.length > 0 && <Popconfirm title="解封全部 IP？" onConfirm={() => doUnban()}><Button size="small">全部解封</Button></Popconfirm>}
          </Flex>
          <Table<ShieldBan>
            size="small" rowKey="ip" dataSource={state.bans} pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: "没有封禁的 IP" }}
            columns={[
              { title: "IP", dataIndex: "ip" },
              { title: "原因", dataIndex: "reason", render: reasonTag },
              { title: "封禁时间", dataIndex: "at", render: t },
              { title: "解封时间", dataIndex: "until", render: t },
              { title: "User-Agent", dataIndex: "ua", ellipsis: true },
              { title: "", key: "x", render: (_, r) => <Button size="small" type="link" onClick={() => doUnban(r.ip)}>解封</Button> },
            ]}
          />
          <Typography.Text strong style={{ display: "block", margin: "16px 0 8px" }}>最近拦截</Typography.Text>
          <Table<ShieldEvent>
            size="small" rowKey={(r) => `${r.at}-${r.ip}-${r.path}`} dataSource={state.recent} pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: "暂无拦截" }}
            columns={[
              { title: "时间", dataIndex: "at", render: t, width: 140 },
              { title: "IP", dataIndex: "ip", width: 150 },
              { title: "原因", dataIndex: "reason", render: reasonTag, width: 130 },
              { title: "路径", dataIndex: "path", ellipsis: true },
              { title: "User-Agent", dataIndex: "ua", ellipsis: true },
            ]}
          />
        </div>
      )}
    </Card>
  );
}

export function SettingsTab() {
  const { message } = App.useApp();
  const [contact] = Form.useForm();
  const [social] = Form.useForm();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    api<Record<string, Record<string, unknown>>>("settings").then((s) => {
      contact.setFieldsValue({ channels: [], note: {}, ...s.contact });
      social.setFieldsValue({ links: [], ...s.social });
      setLoaded(true);
    });
  }, [contact, social]);
  const save = async (key: "contact" | "social") => {
    const f = key === "contact" ? contact : social;
    const v = { ...f.getFieldsValue(true), ...(await f.validateFields()) };
    setSaving(key);
    try {
      await post("saveSetting", { key, value: v });
      message.success("已保存，前台页面已刷新");
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(null);
    }
  };
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24}>
        <AiSettingsCard />
      </Col>
      <Col xs={24}>
        <MonetizationCard />
      </Col>
      <Col xs={24}>
        <ShieldCard />
      </Col>
      <Col xs={24} lg={14}>
        <Card title="广告投放联系方式" loading={!loaded} extra={<Space><a href="/zh/submit/ad" target="_blank">查看提交广告页</a><a href="/zh/advertise#contact" target="_blank">查看广告页</a></Space>}>
          <Typography.Paragraph type="secondary">显示在「提交广告」和「广告投放」页面。Telegram 和邮箱以大卡片醒目展示，其他联系方式排在后面。</Typography.Paragraph>
          <Form form={contact} layout="vertical">
            <Row gutter={12}>
              <Col xs={24} md={12}>
                <Form.Item name="telegram" label="Telegram" extra="完整链接或 @账号名，例如 @opendirs_ads">
                  <Input prefix={<SocialIcon name="telegram" />} placeholder="@你的Telegram" allowClear />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="email" label="邮箱" rules={[{ type: "email", message: "邮箱格式不正确" }]}>
                  <Input prefix={<SocialIcon name="email" />} placeholder="ads@opendirs.com" allowClear />
                </Form.Item>
              </Col>
            </Row>
            <Typography.Text strong>其他联系方式（可选）</Typography.Text>
            <div style={{ height: 8 }} />
            <Form.List name="channels">
              {(fields, { add, remove, move }) => (
                <>
                  {fields.map((f, i) => (
                    <Flex key={f.key} gap={8} align="start">
                      <Form.Item name={[f.name, "type"]} style={{ width: 130 }} rules={[{ required: true }]}>
                        <Select options={CHANNELS} />
                      </Form.Item>
                      <Form.Item name={[f.name, "value"]} style={{ flex: 1 }} rules={[{ required: true, message: "请填写" }]}>
                        <Input placeholder="ads@opendirs.com / 微信号 / @telegram / +86..." />
                      </Form.Item>
                      <Form.Item name={[f.name, "label"]} style={{ width: 140 }}>
                        <Input placeholder="显示名（可选）" />
                      </Form.Item>
                      <Button size="small" style={{ marginTop: 4 }} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</Button>
                      <MinusCircleOutlined style={{ marginTop: 9 }} onClick={() => remove(f.name)} />
                    </Flex>
                  ))}
                  <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ type: "wechat", value: "" })} style={{ marginBottom: 16 }}>添加其他联系方式</Button>
                </>
              )}
            </Form.List>
            <Form.Item name="qrUrl" label="二维码图片地址（可选，如微信二维码）">
              <Input placeholder="https://... 或 /qr-wechat.png（放在 public 目录）" />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name={["note", "zh"]} label="补充说明（中文）">
                  <Input.TextArea rows={2} placeholder="例如：工作日 10:00–19:00（北京时间）回复" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name={["note", "en"]} label="补充说明（English）">
                  <Input.TextArea rows={2} placeholder="e.g. We reply Mon–Fri, 10:00–19:00 (UTC+8)" />
                </Form.Item>
              </Col>
            </Row>
            <Button type="primary" loading={saving === "contact"} onClick={() => save("contact")}>保存联系方式</Button>
          </Form>
        </Card>
      </Col>
      <Col xs={24} lg={10}>
        <Card title="官方社交账号" loading={!loaded}>
          <Typography.Paragraph type="secondary">
            推特、Telegram、YouTube 显示在网站顶部的“关注我们”（手机端点开是底部弹层）和页脚，并写入结构化数据（sameAs），帮助搜索引擎把账号和网站关联起来。可填完整链接或 @账号名，留空则不显示。
          </Typography.Paragraph>
          <Form form={social} layout="vertical">
            <Form.Item name="twitter" label="推特（X）" extra="例如 https://x.com/opendirs 或 @opendirs">
              <Input prefix={<SocialIcon name="x" />} placeholder="https://x.com/你的账号" allowClear />
            </Form.Item>
            <Form.Item name="telegram" label="Telegram 频道" extra="例如 https://t.me/opendirs 或 @opendirs">
              <Input prefix={<SocialIcon name="telegram" />} placeholder="https://t.me/你的频道" allowClear />
            </Form.Item>
            <Form.Item name="youtube" label="YouTube 频道" extra="例如 https://www.youtube.com/@opendirs 或 @opendirs">
              <Input prefix={<SocialIcon name="youtube" />} placeholder="https://www.youtube.com/@你的频道" allowClear />
            </Form.Item>
            <Typography.Text strong>其他链接（只在页脚显示）</Typography.Text>
            <div style={{ height: 8 }} />
            <Form.List name="links">
              {(fields, { add, remove }) => (
                <>
                  {fields.map((f) => (
                    <Flex key={f.key} gap={8} align="start">
                      <Form.Item name={[f.name, "name"]} style={{ width: 130 }} rules={[{ required: true }]}>
                        <Select options={SOCIAL.map((s) => ({ value: s, label: s }))} />
                      </Form.Item>
                      <Form.Item name={[f.name, "url"]} style={{ flex: 1 }} rules={[{ required: true, pattern: /^https?:\/\//, message: "以 https:// 开头" }]}>
                        <Input placeholder="https://" />
                      </Form.Item>
                      <MinusCircleOutlined style={{ marginTop: 9 }} onClick={() => remove(f.name)} />
                    </Flex>
                  ))}
                  <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ name: "GitHub", url: "" })} style={{ marginBottom: 16 }}>添加链接</Button>
                </>
              )}
            </Form.List>
            <Button type="primary" loading={saving === "social"} onClick={() => save("social")}>保存社交账号</Button>
          </Form>
        </Card>
      </Col>
    </Row>
  );
}

// ================================================================== FAQ blocks

type FaqItem = { q: string; a: string };
type FaqData = Record<string, Record<string, FaqItem[]>>; // page -> locale -> items
const FAQ_PAGE_OPTS = [
  { value: "home", label: "首页", path: "" },
];
// Chinese first, then English, then the rest in site order
const FAQ_LANGS = (["zh", "en", ...LOCALES.filter((l) => l !== "zh" && l !== "en")] as const).map((l) => ({ key: l, label: LOCALE_META[l].name }));

function FaqLangPanel({ page, lang, defaults, onTranslate, translating }: { page: string; lang: string; defaults: FaqItem[]; onTranslate: () => void; translating: boolean }) {
  const form = Form.useFormInstance();
  const items: FaqItem[] | undefined = Form.useWatch([page, lang], form);
  const custom = (items ?? []).some((f) => f?.q?.trim() || f?.a?.trim());
  return (
    <Flex vertical gap={12}>
      {custom ? (
        <Alert type="success" showIcon message="这个语言使用下面的自定义内容。全部删除并保存后会恢复默认内容。" />
      ) : (
        <Alert
          type="info"
          showIcon
          message="这个语言目前显示默认内容（下方灰色预览）。点「在默认内容上修改」或直接添加问题即可自定义。"
          action={<Button size="small" onClick={() => form.setFieldValue([page, lang], defaults.map((f) => ({ ...f })))}>在默认内容上修改</Button>}
        />
      )}
      {!custom && (
        <dl style={{ margin: 0, padding: "8px 12px", background: "#f8fafc", borderRadius: 8, color: "#64748b" }}>
          {defaults.map((f) => (
            <div key={f.q} style={{ marginBottom: 8 }}>
              <dt style={{ fontWeight: 600 }}>{f.q}</dt>
              <dd style={{ margin: 0 }}>{f.a}</dd>
            </div>
          ))}
        </dl>
      )}
      <Form.List name={[page, lang]}>
        {(fields, { add, remove, move }) => (
          <Flex vertical gap={8}>
            {fields.map((f, i) => (
              <Card key={f.key} size="small" styles={{ body: { padding: 12 } }}>
                <Flex gap={8} align="start">
                  <Typography.Text type="secondary" style={{ marginTop: 5, width: 22 }}>{i + 1}.</Typography.Text>
                  <Flex vertical gap={6} style={{ flex: 1, minWidth: 0 }}>
                    <Form.Item name={[f.name, "q"]} noStyle>
                      <Input placeholder="问题" style={{ fontWeight: 600 }} />
                    </Form.Item>
                    <Form.Item name={[f.name, "a"]} noStyle>
                      <Input.TextArea autoSize={{ minRows: 2, maxRows: 8 }} placeholder="回答" />
                    </Form.Item>
                  </Flex>
                  <Flex vertical gap={4}>
                    <Button size="small" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="上移" />
                    <Button size="small" icon={<ArrowDownOutlined />} disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} aria-label="下移" />
                    <Button size="small" danger icon={<DeleteOutlined />} onClick={() => remove(f.name)} aria-label="删除" />
                  </Flex>
                </Flex>
              </Card>
            ))}
            <Space wrap>
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ q: "", a: "" })}>添加问题</Button>
              {custom && (
                <Popconfirm
                  title="用 AI 翻译到其他 12 种语言？"
                  description="会用当前语言的内容覆盖其他语言的表单内容，检查后点「保存」才会生效。"
                  okText="翻译"
                  onConfirm={onTranslate}
                >
                  <Button icon={<RobotOutlined />} loading={translating}>AI 翻译到其他语言</Button>
                </Popconfirm>
              )}
              {custom && (
                <Popconfirm title="清空这个语言的自定义内容？" description="保存后这个语言恢复显示默认内容。" okText="清空" onConfirm={() => form.setFieldValue([page, lang], [])}>
                  <Button>恢复默认</Button>
                </Popconfirm>
              )}
            </Space>
          </Flex>
        )}
      </Form.List>
    </Flex>
  );
}

export function FaqTab() {
  const { message } = App.useApp();
  const [form] = Form.useForm<FaqData>();
  const [defaults, setDefaults] = useState<FaqData | null>(null);
  const [page, setPage] = useState("home");
  const [lang, setLang] = useState("zh");
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [dirty, setDirty] = useState(false);
  // the whole store, including languages whose tab isn't mounted
  const all = Form.useWatch((v: FaqData) => v, { form, preserve: true });
  useEffect(() => {
    Promise.all([api<Record<string, unknown>>("settings"), api<FaqData>("faqDefaults")]).then(([s, d]) => {
      form.setFieldsValue({ home: {}, ai: {}, ...((s.faq as FaqData) ?? {}) });
      setDefaults(d);
    });
  }, [form]);
  const isCustom = (p: string, l: string) => (all?.[p]?.[l] ?? []).some((f) => f?.q?.trim() || f?.a?.trim());
  const save = async () => {
    setSaving(true);
    try {
      await post("saveSetting", { key: "faq", value: form.getFieldsValue(true) });
      message.success("已保存，前台常见问题已更新");
      setDirty(false);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const translate = async () => {
    setTranslating(true);
    try {
      const out = await post<Record<string, FaqItem[]>>("translateFaq", { from: lang, items: form.getFieldValue([page, lang]) });
      for (const [l, items] of Object.entries(out)) form.setFieldValue([page, l], items);
      setDirty(true);
      message.success(`已翻译到 ${Object.keys(out).length} 种语言，请检查后点「保存」`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setTranslating(false);
    }
  };
  const pageOpt = FAQ_PAGE_OPTS.find((p) => p.value === page)!;
  return (
    <Card
      title="常见问题"
      extra={
        <Space wrap>
          <Segmented value={page} onChange={(v) => setPage(String(v))} options={FAQ_PAGE_OPTS.map(({ value, label }) => ({ value, label }))} />
          <Button href={`/${lang}${pageOpt.path}`} target="_blank">预览</Button>
          <Button type="primary" loading={saving} onClick={save}>{dirty ? "保存 *" : "保存"}</Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">
        维护首页底部的常见问题，同时用于 FAQPage 结构化数据（有利于搜索引擎和 AI 引用）。每种语言单独维护；某个语言没填时，前台显示该语言的默认内容。
        首页回答里可以写 <Typography.Text code>{"{tools}"}</Typography.Text>，会自动替换成当前收录的网站数量。主题清单的常见问题在「主题清单」里编辑。
      </Typography.Paragraph>
      {!defaults ? (
        <Card loading bordered={false} />
      ) : (
        <Form form={form} onValuesChange={() => setDirty(true)}>
          <Tabs
            activeKey={lang}
            onChange={setLang}
            size="small"
            items={FAQ_LANGS.map((l) => ({
              key: l.key,
              label: (
                <span>
                  {l.label}
                  {isCustom(page, l.key) && <span style={{ color: "#16a34a", marginInlineStart: 4 }}>●</span>}
                </span>
              ),
              children: <FaqLangPanel key={page + l.key} page={page} lang={l.key} defaults={defaults[page]?.[l.key] ?? []} onTranslate={translate} translating={translating} />,
            }))}
          />
        </Form>
      )}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>绿点 ● 表示该语言使用自定义内容。</Typography.Text>
    </Card>
  );
}

// ================================================================== categories & tags

type CatRow = { id: number; slug: string; icon: string; sort: number; name: L; description: L; _count: { tools: number } };
type TagRow = { id: number; slug: string; name: L; _count: { tools: number } };

function LangBadge({ v }: { v: unknown }) {
  const n = langCount(v);
  return <Tag color={n === ADMIN_LANGS.length ? "green" : n <= 2 ? "red" : "orange"}>{n}/{ADMIN_LANGS.length}</Tag>;
}

function CategoryEditor({ row, nextSort, onClose }: { row: CatRow | null; nextSort: number; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    form.setFieldsValue(row ?? { icon: "📁", sort: nextSort, name: {}, description: {} });
  }, [row, nextSort, form]);
  const save = async () => {
    const v = await form.validateFields();
    const all = form.getFieldsValue(true);
    setSaving(true);
    try {
      await post("saveCategory", { ...all, ...v, id: row?.id, name: { ...all.name, ...v.name }, description: { ...all.description, ...v.description } });
      message.success("已保存，前台分类已更新");
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={820} title={row ? `编辑分类：${zhOrEn(row.name)}` : "新建分类"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} destroyOnHidden maskClosable={false}>
      <Form form={form} layout="vertical" preserve>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name="slug" label="网址 slug" rules={[{ required: true, pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: "小写字母、数字、连字符" }]} extra={row ? "修改 slug 会改变分类页地址，已收录的旧地址会失效" : "例如 image → /zh/category/image"}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="icon" label="图标（emoji）">
              <Input maxLength={8} style={{ textAlign: "center", fontSize: 18 }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="sort" label="排序（小的在前）">
              <InputNumber style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        <LangTabs
          context="Category of a directory of fun websites (name and intro paragraph of the category page)"
          fields={[
            { name: "name", label: "分类名称", maxLength: 40 },
            { name: "description", label: "分类介绍（分类页顶部导语，也用作 SEO 描述）", rows: 3 },
          ]}
        />
      </Form>
    </Modal>
  );
}

function TagEditor({ row, onClose }: { row: TagRow | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    form.setFieldsValue(row ?? { name: {} });
  }, [row, form]);
  const save = async () => {
    const v = await form.validateFields();
    const all = form.getFieldsValue(true);
    setSaving(true);
    try {
      await post("saveTag", { ...all, ...v, id: row?.id, name: { ...all.name, ...v.name } });
      message.success("已保存，前台标签已更新");
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={720} title={row ? `编辑标签：${zhOrEn(row.name)}` : "新建标签"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} destroyOnHidden maskClosable={false}>
      <Form form={form} layout="vertical" preserve>
        <Form.Item name="slug" label="网址 slug" rules={[{ required: true, pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: "小写字母、数字、连字符" }]}>
          <Input placeholder="copywriting" />
        </Form.Item>
        <LangTabs context="Tag (short label) on a directory of fun websites" fields={[{ name: "name", label: "标签名称", maxLength: 30 }]} />
      </Form>
    </Modal>
  );
}

export function TaxonomyTab({ onChange }: { onChange: () => void }) {
  const { message } = App.useApp();
  const [kind, setKind] = useState<"cat" | "tag">("cat");
  const [cats, setCats] = useState<CatRow[] | null>(null);
  const [tags, setTags] = useState<TagRow[] | null>(null);
  const [q, setQ] = useState("");
  const [editCat, setEditCat] = useState<CatRow | null | undefined>(undefined);
  const [editTag, setEditTag] = useState<TagRow | null | undefined>(undefined);
  const load = useCallback(async () => {
    const [c, t] = await Promise.all([api<CatRow[]>("categories"), api<TagRow[]>("tags")]);
    setCats(c);
    setTags(t);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const remove = async (op: string, id: number) => {
    try {
      await post(op, { id });
      message.success("已删除");
      load();
      onChange();
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  const match = (r: { slug: string; name: L }) => !q || r.slug.includes(q.toLowerCase()) || Object.values(r.name).some((n) => n?.toLowerCase().includes(q.toLowerCase()));
  const incomplete = (kind === "cat" ? cats : tags)?.filter((r) => langCount(r.name) < ADMIN_LANGS.length).length ?? 0;
  return (
    <Card
      title="分类与标签"
      extra={
        <Space wrap>
          <Segmented value={kind} onChange={(v) => setKind(v as "cat" | "tag")} options={[{ value: "cat", label: `分类 ${cats?.length ?? ""}` }, { value: "tag", label: `标签 ${tags?.length ?? ""}` }]} />
          <Input.Search allowClear placeholder="搜索名称或 slug" style={{ width: 200 }} value={q} onChange={(e) => setQ(e.target.value)} />
          <Button type="primary" icon={<PlusOutlined />} onClick={() => (kind === "cat" ? setEditCat(null) : setEditTag(null))}>{kind === "cat" ? "新建分类" : "新建标签"}</Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary">
        每个分类和标签都可以编辑 13 种语言的名称{kind === "cat" ? "和介绍" : ""}。「语言」一列显示已填写的语言数，编辑时点「AI 补全缺失语言」可一键翻译。
        {incomplete ? <Typography.Text type="warning">（有 {incomplete} 个{kind === "cat" ? "分类" : "标签"}的语言不全）</Typography.Text> : null}
      </Typography.Paragraph>
      {kind === "cat" ? (
        <Table<CatRow>
          rowKey="id"
          size="middle"
          loading={!cats}
          dataSource={cats?.filter(match)}
          pagination={false}
          scroll={{ x: 760 }}
          columns={[
            { title: "排序", dataIndex: "sort", width: 70 },
            { title: "分类", render: (_, r) => <Space><span style={{ fontSize: 18 }}>{r.icon}</span><span><b>{r.name.zh}</b> <Typography.Text type="secondary">{r.name.en}</Typography.Text></span></Space> },
            { title: "slug", dataIndex: "slug", width: 150, render: (v: string) => <a href={`/zh/category/${v}`} target="_blank" rel="noopener">{v}</a> },
            { title: "网站数", width: 80, render: (_, r) => r._count.tools },
            { title: "语言", width: 80, render: (_, r) => <LangBadge v={r.name} /> },
            { title: "介绍语言", width: 90, render: (_, r) => <LangBadge v={r.description} /> },
            {
              title: "操作", width: 150, fixed: "right" as const, render: (_, r) => (
                <Space>
                  <Button size="small" icon={<EditOutlined />} onClick={() => setEditCat(r)}>编辑</Button>
                  <Popconfirm title={`删除分类「${zhOrEn(r.name)}」？`} description={r._count.tools ? "这个分类下还有网站，需先移走才能删除。" : "删除后不可恢复。"} okText="删除" onConfirm={() => remove("deleteCategory", r.id)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      ) : (
        <Table<TagRow>
          rowKey="id"
          size="middle"
          loading={!tags}
          dataSource={tags?.filter(match)}
          pagination={{ pageSize: 50, hideOnSinglePage: true }}
          scroll={{ x: 640 }}
          columns={[
            { title: "标签", render: (_, r) => <span><b>{r.name.zh}</b> <Typography.Text type="secondary">{r.name.en}</Typography.Text></span> },
            { title: "slug", dataIndex: "slug", width: 180 },
            { title: "网站数", width: 80, render: (_, r) => r._count.tools },
            { title: "语言", width: 80, render: (_, r) => <LangBadge v={r.name} /> },
            {
              title: "操作", width: 150, fixed: "right" as const, render: (_, r) => (
                <Space>
                  <Button size="small" icon={<EditOutlined />} onClick={() => setEditTag(r)}>编辑</Button>
                  <Popconfirm title={`删除标签「${zhOrEn(r.name)}」？`} description="标签会从相关网站上移除，网站本身不受影响。" okText="删除" onConfirm={() => remove("deleteTag", r.id)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      )}
      {editCat !== undefined && (
        <CategoryEditor
          row={editCat}
          nextSort={(cats?.reduce((m, c) => Math.max(m, c.sort), 0) ?? 0) + 1}
          onClose={(saved) => { setEditCat(undefined); if (saved) { load(); onChange(); } }}
        />
      )}
      {editTag !== undefined && <TagEditor row={editTag} onClose={(saved) => { setEditTag(undefined); if (saved) { load(); onChange(); } }} />}
    </Card>
  );
}

// ================================================================== AI provider

type AiModel = { id: string; name: string; ctx: number; inUsd: number; outUsd: number; structured: boolean };
type AiInfo = {
  provider: "openrouter" | "anthropic"; model: string; hasKey: boolean; keyHint: string;
  active: { provider: string; model: string; source: "admin" | "env" } | null;
  defaults: Record<string, string>;
};
const ANTHROPIC_MODELS = [
  { id: "claude-opus-5-5", name: "Claude Opus 5.5（最强）" },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5（推荐，性价比高）" },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5（最快最便宜）" },
];
// a short list shown first in the OpenRouter picker; any model id from the full list can be chosen
const OR_PICKS = ["anthropic/claude-sonnet-5.5", "anthropic/claude-haiku-5.5", "deepseek/deepseek-v4.1-flash-1017", "google/gemini-4-carbon", "openai/gpt-6.1-terra"];

export function AiSettingsCard() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [info, setInfo] = useState<AiInfo | null>(null);
  const [models, setModels] = useState<AiModel[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const provider = Form.useWatch("provider", form) ?? "openrouter";

  const load = useCallback(async () => {
    const s = await api<{ ai: AiInfo }>("settings");
    setInfo(s.ai);
    form.setFieldsValue({ provider: s.ai.provider, model: s.ai.model, apiKey: "" });
  }, [form]);
  useEffect(() => {
    load();
    api<AiModel[]>("aiModels").then(setModels).catch(() => setModels([]));
  }, [load]);

  const keySaved = info?.hasKey && info.provider === provider;
  const modelOptions: { value: string; label: React.ReactNode; search: string }[] =
    provider === "anthropic"
      ? ANTHROPIC_MODELS.map((m) => ({ value: m.id, label: m.name, search: m.id }))
      : [...models]
          .sort((a, b) => Number(OR_PICKS.includes(b.id)) - Number(OR_PICKS.includes(a.id)) || (OR_PICKS.indexOf(a.id) - OR_PICKS.indexOf(b.id)) || a.id.localeCompare(b.id))
          .map((m) => ({
            value: m.id,
            search: `${m.id} ${m.name}`,
            label: (
              <Flex justify="space-between" gap={8}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {OR_PICKS.includes(m.id) && <Tag color="blue">推荐</Tag>}
                  {m.id}
                </span>
                <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                  ${m.inUsd} / ${m.outUsd} 每百万 token{m.structured ? "" : " · 不支持结构化输出"}
                </Typography.Text>
              </Flex>
            ),
          }));

  const save = async (clearKey = false) => {
    const v = form.getFieldsValue();
    setSaving(true);
    try {
      await post("saveSetting", { key: "ai", value: { ...v, clearKey } });
      message.success(clearKey ? "已清除 API Key" : "已保存，AI 功能立即使用新配置");
      setResult(null);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const r = await post<{ reply: string; ms: number; model: string }>("testAi", form.getFieldsValue());
      setResult({ ok: true, text: `连接成功（${r.model}，${(r.ms / 1000).toFixed(1)} 秒）：${r.reply}` });
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card
      title="AI 接口"
      loading={!info}
      extra={
        info?.active ? (
          <Tag color="green">使用中：{info.active.provider === "openrouter" ? "OpenRouter" : "Anthropic"} · {info.active.model}{info.active.source === "env" ? "（来自 .env）" : ""}</Tag>
        ) : (
          <Tag>未配置（AI 功能使用基础模式）</Tag>
        )
      }
    >
      <Typography.Paragraph type="secondary">
        用于 AI 智能找网站、自动录入、AI 翻译（13 种语言）和 AI 写博客。保存后立即生效，无需重启。API Key 只保存在服务器上，后台页面不会再显示完整的 Key。
      </Typography.Paragraph>
      <Form form={form} layout="vertical" initialValues={{ provider: "openrouter" }}>
        <Form.Item name="provider" label="接口服务商">
          <Segmented options={[{ value: "openrouter", label: "OpenRouter" }, { value: "anthropic", label: "Anthropic 官方" }]} onChange={() => form.setFieldValue("model", "")} />
        </Form.Item>
        <Form.Item
          name="apiKey"
          label="API Key"
          extra={
            provider === "openrouter" ? (
              <>在 <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer">openrouter.ai/settings/keys</a> 创建，以 sk-or- 开头。建议在 OpenRouter 给这个 Key 设置额度上限。</>
            ) : (
              <>在 <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">platform.claude.com</a> 创建，以 sk-ant- 开头。</>
            )
          }
        >
          <Input.Password
            autoComplete="off"
            placeholder={keySaved ? `已保存 ${info?.keyHint}（留空 = 保持不变）` : provider === "openrouter" ? "sk-or-v1-..." : "sk-ant-..."}
          />
        </Form.Item>
        <Form.Item
          name="model"
          label="模型"
          extra={`留空使用默认：${info?.defaults[provider] ?? ""}。翻译和录入需要模型支持结构化输出（JSON），推荐 Claude Sonnet 5.5；想省钱可选 Claude Haiku 5.5 或 DeepSeek。`}
        >
          <Select
            showSearch
            allowClear
            placeholder={info?.defaults[provider]}
            options={modelOptions}
            filterOption={(input, o) => String((o as { search?: string })?.search ?? "").toLowerCase().includes(input.toLowerCase())}
            notFoundContent={provider === "openrouter" && !models.length ? "模型列表加载失败，可直接输入模型 ID" : undefined}
            popupMatchSelectWidth={false}
            styles={{ popup: { root: { minWidth: 520 } } }}
          />
        </Form.Item>
        {result && <Alert style={{ marginBottom: 12 }} type={result.ok ? "success" : "error"} showIcon message={result.text} />}
        <Space wrap>
          <Button type="primary" loading={saving} onClick={() => save()}>保存</Button>
          <Button loading={testing} onClick={test}>测试连接</Button>
          {info?.hasKey && (
            <Popconfirm title="清除已保存的 API Key？" description="清除后 AI 功能会改用 .env 里的配置；没有的话退回基础模式。" okText="清除" onConfirm={() => save(true)}>
              <Button danger>清除 Key</Button>
            </Popconfirm>
          )}
        </Space>
      </Form>
    </Card>
  );
}

// ================================================================== SEO

type SeoInfo = {
  indexNowKey: string; hasBaiduToken: boolean; baiduTokenHint: string; baiduSite: string;
  googleVerify: string; bingVerify: string; baiduVerify: string; title: L; description: L;
  active: { indexNow: boolean; baidu: boolean; indexNowFromEnv: boolean; baiduFromEnv: boolean };
  siteUrl: string; local: boolean;
  logs: { id: number; createdAt: string; engine: string; urls: number; ok: boolean; response: string }[];
};

export function SeoTab() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [info, setInfo] = useState<SeoInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [pushing, setPushing] = useState<string | null>(null);
  const [urls, setUrls] = useState("");
  const load = useCallback(async () => {
    const s = await api<SeoInfo>("seo");
    setInfo(s);
    form.setFieldsValue({ ...s, baiduToken: "" });
  }, [form]);
  useEffect(() => {
    load();
  }, [load]);
  const save = async (extra: Record<string, unknown> = {}) => {
    const all = form.getFieldsValue(true);
    setSaving(true);
    try {
      await post("saveSetting", { key: "seo", value: { ...all, ...extra } });
      message.success("已保存，前台已更新");
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const push = async (op: "pushUrls" | "pushHomepages") => {
    setPushing(op);
    try {
      const r = await post<{ pushed: number; ignored: number; results: string[] }>(op, { text: urls });
      message.success(`已推送 ${r.pushed} 个网址${r.ignored ? `（忽略 ${r.ignored} 个非本站网址）` : ""}：${r.results.join("；")}`, 6);
      await load();
    } catch (e) {
      message.error((e as Error).message, 6);
    } finally {
      setPushing(null);
    }
  };
  const genKey = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    form.setFieldValue("indexNowKey", Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""));
  };
  const status = (on: boolean, env: boolean) => (on ? <Tag color="green">已配置{env ? "（来自 .env）" : ""}</Tag> : <Tag>未配置</Tag>);
  const indexNowKey = Form.useWatch("indexNowKey", form);
  return (
    <Form form={form} layout="vertical">
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            title="搜索引擎主动推送"
            loading={!info}
            extra={<Space size={4}>{info && <>IndexNow {status(info.active.indexNow, info.active.indexNowFromEnv)} 百度 {status(info.active.baidu, info.active.baiduFromEnv)}</>}</Space>}
          >
            <Typography.Paragraph type="secondary">
              新网站发布、网站更新、博客发布时，网站会自动把网址推送给搜索引擎，通常几小时内就能被抓取。Google 没有通用推送接口，靠 sitemap（在 Google Search Console 提交一次 <Typography.Text code>{info?.siteUrl}/sitemap.xml</Typography.Text>）。
            </Typography.Paragraph>
            <Typography.Title level={5}>IndexNow（Bing、Yandex、Naver、Seznam 等）</Typography.Title>
            <Form.Item label="IndexNow 密钥" extra={<>不用注册，点「生成」即可。网站会自动在 <a href="/indexnow-key.txt" target="_blank" rel="noopener">{info?.siteUrl}/indexnow-key.txt</a> 提供验证文件{indexNowKey ? "（保存后生效）" : ""}。</>}>
              <Space.Compact style={{ width: "100%" }}>
                <Form.Item name="indexNowKey" noStyle>
                  <Input placeholder="32 位字母数字" allowClear />
                </Form.Item>
                <Button onClick={genKey}>生成</Button>
              </Space.Compact>
            </Form.Item>
            <Typography.Title level={5}>百度主动推送（普通收录 · API 提交）</Typography.Title>
            <Row gutter={12}>
              <Col xs={24} md={12}>
                <Form.Item name="baiduSite" label="百度站点" extra="和百度搜索资源平台里添加的站点完全一致，留空 = 当前网址">
                  <Input placeholder={info?.siteUrl} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="baiduToken" label="推送 token" extra={<>在 <a href="https://ziyuan.baidu.com/linksubmit/index" target="_blank" rel="noopener noreferrer">百度搜索资源平台</a> → 普通收录 → API 提交里，接口地址中 token= 后面那串</>}>
                  <Input.Password autoComplete="off" placeholder={info?.hasBaiduToken ? `已保存 ${info.baiduTokenHint}（留空 = 保持不变）` : "token"} />
                </Form.Item>
              </Col>
            </Row>
            <Space wrap>
              <Button type="primary" loading={saving} onClick={() => save()}>保存</Button>
              {info?.hasBaiduToken && (
                <Popconfirm title="清除已保存的百度 token？" okText="清除" onConfirm={() => save({ clearBaiduToken: true })}>
                  <Button danger>清除百度 token</Button>
                </Popconfirm>
              )}
            </Space>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="手动推送">
            {info?.local && <Alert type="info" showIcon style={{ marginBottom: 12 }} message="当前是本地环境（localhost），搜索引擎访问不到，不会真正推送；请在线上后台使用。" />}
            <Typography.Paragraph type="secondary">保存密钥后，先点「推送首页测试」确认配置正确。也可以粘贴本站网址（每行一个，最多 2000 个）手动推送。</Typography.Paragraph>
            <Input.TextArea rows={5} value={urls} onChange={(e) => setUrls(e.target.value)} placeholder={`${info?.siteUrl ?? ""}/zh/sites/chatgpt\n${info?.siteUrl ?? ""}/en/blog/...`} />
            <Space wrap style={{ marginTop: 12 }}>
              <Button loading={pushing === "pushHomepages"} onClick={() => push("pushHomepages")}>推送首页测试（13 种语言）</Button>
              <Button type="primary" disabled={!urls.trim()} loading={pushing === "pushUrls"} onClick={() => push("pushUrls")}>推送这些网址</Button>
            </Space>
          </Card>
        </Col>

        <Col xs={24} lg={14}>
          <Card title="站点验证" loading={!info}>
            <Typography.Paragraph type="secondary">
              在各站长平台添加网站时选择「HTML 标签」验证，把 content 里的那串字符填进来（直接粘贴整段 meta 标签也可以），保存后再回平台点「验证」。
            </Typography.Paragraph>
            <Row gutter={12}>
              <Col xs={24} md={8}><Form.Item name="googleVerify" label={<a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Google Search Console</a>}><Input placeholder="google-site-verification" allowClear /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="bingVerify" label={<a href="https://www.bing.com/webmasters" target="_blank" rel="noopener noreferrer">Bing Webmaster</a>}><Input placeholder="msvalidate.01" allowClear /></Form.Item></Col>
              <Col xs={24} md={8}><Form.Item name="baiduVerify" label={<a href="https://ziyuan.baidu.com/site/index" target="_blank" rel="noopener noreferrer">百度搜索资源平台</a>}><Input placeholder="baidu-site-verification" allowClear /></Form.Item></Col>
            </Row>
            <Button type="primary" loading={saving} onClick={() => save()}>保存</Button>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="Sitemap 与 AI 爬虫">
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: "s", label: "Sitemap", children: <a href="/sitemap.xml" target="_blank" rel="noopener">/sitemap.xml</a> },
                { key: "r", label: "robots.txt", children: <a href="/robots.txt" target="_blank" rel="noopener">/robots.txt</a> },
                { key: "l", label: "llms.txt（给 AI 的站点说明）", children: <a href="/llms.txt" target="_blank" rel="noopener">/llms.txt</a> },
              ]}
            />
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>这些都会自动生成和更新，不需要手动维护。</Typography.Paragraph>
          </Card>
        </Col>

        <Col xs={24}>
          <Card title="首页 SEO 标题与站点描述" loading={!info}>
            <Typography.Paragraph type="secondary">
              首页标题显示在搜索结果的蓝色标题里（建议 60 个字符以内）；站点描述用于首页和其他没有单独描述的页面（建议 150 个字符以内）。没填的语言使用默认文案。
            </Typography.Paragraph>
            <LangTabs
              context="SEO title and meta description of the homepage of opendirs fun, a directory of fun websites"
              primary="title"
              fields={[
                { name: "title", label: "首页标题（留空 = opendirs fun - 默认标语）", maxLength: 70 },
                { name: "description", label: "站点描述", rows: 2, maxLength: 200 },
              ]}
            />
            <Button type="primary" loading={saving} onClick={() => save()}>保存</Button>
          </Card>
        </Col>

        <Col xs={24}>
          <Card title="推送记录（最近 50 次）">
            <Table
              size="small"
              rowKey="id"
              dataSource={info?.logs ?? []}
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
              columns={[
                { title: "时间", dataIndex: "createdAt", width: 120, render: (v: string) => dayjs(v).format("MM-DD HH:mm") },
                { title: "引擎", dataIndex: "engine", width: 100, render: (v: string) => (v === "baidu" ? "百度" : v === "indexnow" ? "IndexNow" : v) },
                { title: "网址数", dataIndex: "urls", width: 80 },
                { title: "结果", dataIndex: "ok", width: 80, render: (v: boolean) => (v ? <Tag color="green">成功</Tag> : <Tag color="red">失败</Tag>) },
                { title: "响应", dataIndex: "response", ellipsis: true },
              ]}
              locale={{ emptyText: info?.local ? "暂无（本地 localhost 环境不推送）" : "暂无推送记录" }}
            />
          </Card>
        </Col>
      </Row>
    </Form>
  );
}
