"use client";

// Admin → 邮件订阅: subscribers, newsletter issues (edit, preview, test, batch send), Resend settings.
import { DeleteOutlined, DownloadOutlined, EditOutlined, EyeOutlined, MailOutlined, PlusOutlined, ReloadOutlined, SendOutlined } from "@ant-design/icons";
import {
  Alert, App, Button, Card, Col, Descriptions, Flex, Form, Input, Modal, Popconfirm, Progress, Row, Segmented, Select, Space, Statistic, Switch, Table, Tabs, Tag, Tooltip, Typography,
} from "antd";
import dayjs from "dayjs";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Meta } from "./AdminConsole";
import { api, post } from "./api";
import LangTabs, { ADMIN_LANGS, langCount, langName } from "./LangTabs";

type L = Record<string, string>;
const zhOrEn = (v: unknown) => (v as L)?.zh || (v as L)?.en || "";

const SUB_STATUS: Record<string, { color: string; text: string }> = {
  ACTIVE: { color: "green", text: "已订阅" },
  PENDING: { color: "gold", text: "待确认" },
  UNSUBSCRIBED: { color: "default", text: "已退订" },
  BOUNCED: { color: "red", text: "退信" },
};
const NL_STATUS: Record<string, { color: string; text: string }> = {
  DRAFT: { color: "default", text: "草稿" },
  SENDING: { color: "processing", text: "发送中" },
  SENT: { color: "green", text: "已发送" },
  FAILED: { color: "red", text: "发送失败" },
};

// ================================================================== subscribers

type Sub = { id: number; email: string; locale: string; status: string; source: string | null; createdAt: string; confirmedAt: string | null; lastSentAt: string | null };

function SubscribersPane() {
  const { message } = App.useApp();
  const [data, setData] = useState<{ rows: Sub[]; total: number; counts: Record<string, number>; locales: Record<string, number> } | null>(null);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [importing, setImporting] = useState(false);
  const [form] = Form.useForm();
  const load = useCallback(async () => setData(await api("subscribers", { q, status, page: String(page) })), [q, status, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  const act = async (op: string, body: Record<string, unknown>, ok: string) => {
    try {
      await post(op, body);
      message.success(ok);
      load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  const c = data?.counts ?? {};
  return (
    <>
      <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
        <Col xs={12} md={6}><Card size="small"><Statistic title="有效订阅" value={c.ACTIVE ?? 0} valueStyle={{ color: "#16a34a" }} /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="待确认" value={c.PENDING ?? 0} /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="已退订" value={c.UNSUBSCRIBED ?? 0} /></Card></Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>有效订阅的语言</Typography.Text>
            <div style={{ marginTop: 6 }}>
              {Object.entries(data?.locales ?? {}).sort((a, b) => b[1] - a[1]).map(([l, n]) => <Tag key={l}>{langName(l)} {n}</Tag>)}
              {!Object.keys(data?.locales ?? {}).length && <Typography.Text type="secondary">—</Typography.Text>}
            </div>
          </Card>
        </Col>
      </Row>
      <Flex gap={8} wrap justify="space-between" style={{ marginBottom: 12 }}>
        <Space wrap>
          <Segmented
            value={status}
            onChange={(v) => { setStatus(String(v)); setPage(1); }}
            options={[{ value: "", label: "全部" }, ...Object.entries(SUB_STATUS).map(([value, s]) => ({ value, label: s.text }))]}
          />
          <Input.Search allowClear placeholder="搜索邮箱" style={{ width: 220 }} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </Space>
        <Space wrap>
          <Button icon={<PlusOutlined />} onClick={() => { form.setFieldsValue({ text: "", locale: "zh" }); setImporting(true); }}>批量导入</Button>
          <Button icon={<DownloadOutlined />} href={`/api/admin?op=subscribersCsv&status=${status}`}>导出 CSV</Button>
          <Button icon={<ReloadOutlined />} onClick={load} />
        </Space>
      </Flex>
      <Table<Sub>
        rowKey="id"
        size="middle"
        loading={!data}
        dataSource={data?.rows}
        scroll={{ x: 820 }}
        pagination={{ current: page, pageSize: 50, total: data?.total ?? 0, onChange: setPage, showTotal: (t) => `共 ${t} 个`, hideOnSinglePage: true }}
        columns={[
          { title: "邮箱", dataIndex: "email", render: (v: string) => <Typography.Text copyable>{v}</Typography.Text> },
          { title: "语言", dataIndex: "locale", width: 110, render: (v: string) => langName(v) },
          { title: "状态", dataIndex: "status", width: 90, render: (v: string) => <Tag color={SUB_STATUS[v]?.color}>{SUB_STATUS[v]?.text ?? v}</Tag> },
          { title: "来源", dataIndex: "source", width: 80, render: (v: string | null) => ({ footer: "页脚", import: "导入", admin: "后台" })[v ?? ""] ?? v ?? "—" },
          { title: "订阅时间", dataIndex: "createdAt", width: 130, render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm") },
          { title: "最近发送", dataIndex: "lastSentAt", width: 110, render: (v: string | null) => (v ? dayjs(v).format("MM-DD HH:mm") : "—") },
          {
            title: "", width: 150, fixed: "right" as const, render: (_, r) => (
              <Space>
                {r.status === "ACTIVE" ? (
                  <Button size="small" onClick={() => act("setSubscriberStatus", { id: r.id, status: "UNSUBSCRIBED" }, "已设为退订")}>退订</Button>
                ) : (
                  <Popconfirm title="恢复为有效订阅？" description="请确认对方同意接收邮件。" onConfirm={() => act("setSubscriberStatus", { id: r.id, status: "ACTIVE" }, "已恢复")}>
                    <Button size="small">恢复</Button>
                  </Popconfirm>
                )}
                <Popconfirm title="彻底删除这个订阅用户？" description="删除后不可恢复；只是不想再发邮件的话，用「退订」即可。" okText="删除" onConfirm={() => act("deleteSubscriber", { id: r.id }, "已删除")}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={importing}
        title="批量导入订阅用户"
        okText="导入"
        onCancel={() => setImporting(false)}
        onOk={async () => {
          const v = await form.validateFields();
          try {
            const r = await post<{ added: number; skipped: number; invalid: number }>("importSubscribers", v);
            message.success(`已导入 ${r.added} 个；已存在跳过 ${r.skipped} 个；格式错误 ${r.invalid} 个`);
            setImporting(false);
            load();
          } catch (e) {
            message.error((e as Error).message);
          }
        }}
      >
        <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="只导入明确同意接收邮件的用户，否则容易被举报为垃圾邮件，影响发件域名信誉。导入的用户直接设为「已订阅」。" />
        <Form form={form} layout="vertical">
          <Form.Item name="text" label="邮箱（每行一个，或用逗号分隔）" rules={[{ required: true }]}>
            <Input.TextArea rows={8} placeholder={"alice@example.com\nbob@example.com"} />
          </Form.Item>
          <Form.Item name="locale" label="这些用户接收的语言">
            <Select options={ADMIN_LANGS.map((l) => ({ value: l, label: langName(l) }))} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

// ================================================================== issues

type Issue = {
  id: number; kind: "MANUAL" | "WEEKLY"; status: string; subject: L; intro: L; toolIds: number[]; postIds: number[];
  recipients: number; sent: number; failed: number; error: string | null; sentAt: string | null; createdAt: string; updatedAt: string;
};
type PostOpt = { id: number; title: L; status: string };

function IssueEditor({ id, meta, onClose }: { id: number | null; meta: Meta | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [posts, setPosts] = useState<PostOpt[]>([]);
  const [ready, setReady] = useState(id === null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api<PostOpt[]>("posts").then((p) => setPosts(p.filter((x) => x.status === "PUBLISHED")));
    if (id === null) {
      form.setFieldsValue({ subject: {}, intro: {}, toolIds: [], postIds: [] });
      return;
    }
    api<Issue>("newsletter", { id: String(id) }).then((n) => {
      form.setFieldsValue(n);
      setReady(true);
    });
  }, [id, form]);
  const fill = async () => {
    const p = await api<{ toolIds: number[]; postIds: number[]; newTools: number }>("weeklyPicks");
    form.setFieldsValue({ toolIds: p.toolIds, postIds: p.postIds });
    message.success(`已填入 ${p.toolIds.length} 个网站（其中本周新收录 ${p.newTools} 个）和 ${p.postIds.length} 篇文章`);
  };
  const save = async () => {
    const v = await form.validateFields();
    const all = form.getFieldsValue(true);
    setSaving(true);
    try {
      await post("saveNewsletter", { ...all, ...v, id, subject: { ...all.subject, ...v.subject }, intro: { ...all.intro, ...v.intro } });
      message.success("已保存");
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open width={920} title={id ? "编辑推送内容" : "新建推送内容"} onCancel={() => onClose(false)} onOk={save} okText="保存" confirmLoading={saving} loading={!ready} destroyOnHidden maskClosable={false}>
      <Form form={form} layout="vertical" preserve>
        <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
          <Typography.Text type="secondary">选择要推荐的网站和文章，顺序就是邮件里的顺序。</Typography.Text>
          <Button icon={<ReloadOutlined />} onClick={fill}>用本周优质内容自动填充</Button>
        </Flex>
        <Form.Item name="toolIds" label="推荐网站（最多 30 个）">
          <Select mode="multiple" showSearch optionFilterProp="label" maxCount={30} placeholder="输入网站名搜索" options={meta?.tools.map((t) => ({ value: t.id, label: t.name }))} />
        </Form.Item>
        <Form.Item name="postIds" label="推荐文章">
          <Select mode="multiple" showSearch optionFilterProp="label" placeholder="选择已发布的博客文章" options={posts.map((p) => ({ value: p.id, label: zhOrEn(p.title) }))} />
        </Form.Item>
        <LangTabs
          context="Email newsletter of a directory of fun websites: subject line and short opening paragraph"
          primary="subject"
          fields={[
            { name: "subject", label: "邮件标题（留空 = 默认的「每周精选：N 个有趣网站」）", maxLength: 120 },
            { name: "intro", label: "开场白（留空 = 默认的一句话介绍）", rows: 3, maxLength: 800 },
          ]}
        />
      </Form>
    </Modal>
  );
}

function PreviewModal({ id, onClose }: { id: number; onClose: () => void }) {
  const [locale, setLocale] = useState("zh");
  const [p, setP] = useState<{ subject: string; html: string } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setP(null);
    api<{ subject: string; html: string }>("newsletterPreview", { id: String(id), locale }).then(setP).catch((e) => setErr((e as Error).message));
  }, [id, locale]);
  return (
    <Modal open width={760} title="预览" footer={null} onCancel={onClose}>
      <Flex gap={8} align="center" style={{ marginBottom: 10 }}>
        <span>语言</span>
        <Select value={locale} onChange={setLocale} style={{ width: 180 }} options={ADMIN_LANGS.map((l) => ({ value: l, label: langName(l) }))} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>每个订阅用户收到自己语言的版本；没填的语言显示英文。</Typography.Text>
      </Flex>
      {err && <Alert type="error" message={err} />}
      {p && (
        <>
          <Descriptions size="small" column={1} items={[{ key: "s", label: "标题", children: <b>{p.subject}</b> }]} />
          <iframe title="preview" srcDoc={p.html} sandbox="" style={{ width: "100%", height: 560, border: "1px solid #e6e8f0", borderRadius: 8, marginTop: 8 }} />
        </>
      )}
    </Modal>
  );
}

function IssuesPane({ meta }: { meta: Meta | null }) {
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState<Issue[] | null>(null);
  const [editing, setEditing] = useState<number | null | undefined>(undefined);
  const [preview, setPreview] = useState<number | null>(null);
  const [testFor, setTestFor] = useState<Issue | null>(null);
  const [testForm] = Form.useForm();
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const load = useCallback(async () => {
    const [list, subs] = await Promise.all([api<Issue[]>("newsletters"), api<{ counts: Record<string, number> }>("subscribers", { page: "1" })]);
    setRows(list);
    setActive(subs.counts.ACTIVE ?? 0);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // poll while something is sending
  useEffect(() => {
    const sending = rows?.some((r) => r.status === "SENDING");
    if (sending && !timer.current) timer.current = setInterval(load, 2000);
    if (!sending && timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    return () => {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
    };
  }, [rows, load]);
  const run = async (op: string, body: Record<string, unknown>, ok: string) => {
    try {
      await post(op, body);
      message.success(ok);
      load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };
  const send = (r: Issue) =>
    modal.confirm({
      title: `发送给全部 ${active} 个有效订阅用户？`,
      content: (
        <div>
          <p>标题：<b>{zhOrEn(r.subject) || "（默认每周精选标题）"}</b></p>
          <p>每个用户收到自己语言的版本，按每批 100 封分批发送。发送后不能撤回，建议先「发测试邮件」检查。</p>
        </div>
      ),
      okText: "确认发送",
      onOk: () => run("sendNewsletter", { id: r.id }, "已开始发送，进度会自动刷新"),
    });
  return (
    <>
      <Flex justify="space-between" wrap gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary" style={{ maxWidth: 680 }}>
          把近期优质网站和文章整理成一期邮件，预览、发测试邮件确认后，批量推送给所有有效订阅用户（当前 {active} 个）。
          每周汇总可以点「生成本周汇总」手动生成，也可以在「发送设置」里打开每周自动发送。
        </Typography.Text>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => run("weeklyDraft", {}, "已生成本周汇总草稿")}>生成本周汇总</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>新建推送</Button>
        </Space>
      </Flex>
      <Table<Issue>
        rowKey="id"
        size="middle"
        loading={!rows}
        dataSource={rows ?? []}
        scroll={{ x: 1000 }}
        columns={[
          {
            title: "标题", render: (_, r) => (
              <Space direction="vertical" size={0}>
                <span>
                  {r.kind === "WEEKLY" && <Tag color="purple">每周汇总</Tag>}
                  <b>{zhOrEn(r.subject) || "每周精选（默认标题）"}</b>
                </span>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {r.toolIds.length} 个网站 · {r.postIds.length} 篇文章 · 标题语言 {langCount(r.subject)}/{ADMIN_LANGS.length} · 创建于 {dayjs(r.createdAt).format("MM-DD HH:mm")}
                </Typography.Text>
              </Space>
            ),
          },
          { title: "状态", dataIndex: "status", width: 100, render: (v: string, r) => (
            <Tooltip title={r.error ?? undefined}><Tag color={NL_STATUS[v]?.color}>{NL_STATUS[v]?.text ?? v}</Tag></Tooltip>
          ) },
          {
            title: "发送进度", width: 220, render: (_, r) =>
              r.status === "DRAFT" ? "—" : (
                <div>
                  <Progress size="small" percent={r.recipients ? Math.round(((r.sent + r.failed) / r.recipients) * 100) : 0} status={r.status === "FAILED" ? "exception" : r.status === "SENDING" ? "active" : undefined} />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    成功 {r.sent} · 失败 {r.failed} / {r.recipients}{r.sentAt ? ` · ${dayjs(r.sentAt).format("MM-DD HH:mm")}` : ""}
                  </Typography.Text>
                </div>
              ),
          },
          {
            title: "操作", width: 330, fixed: "right" as const, render: (_, r) => (
              <Space wrap size={4}>
                <Button size="small" icon={<EyeOutlined />} onClick={() => setPreview(r.id)}>预览</Button>
                {(r.status === "DRAFT" || r.status === "FAILED") && <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(r.id)}>编辑</Button>}
                <Button size="small" icon={<MailOutlined />} onClick={() => { testForm.setFieldsValue({ locale: "zh" }); setTestFor(r); }}>发测试</Button>
                {(r.status === "DRAFT" || r.status === "FAILED") && <Button size="small" type="primary" icon={<SendOutlined />} onClick={() => send(r)}>发送</Button>}
                {r.status === "SENT" && r.failed > 0 && <Button size="small" onClick={() => run("retryNewsletter", { id: r.id }, "正在重发失败的邮件")}>重发失败</Button>}
                {r.status === "SENT" && <Button size="small" onClick={() => run("duplicateNewsletter", { id: r.id }, "已复制为新草稿")}>复制</Button>}
                {r.status !== "SENDING" && (
                  <Popconfirm title="删除这期推送内容？" description={r.status === "SENT" ? "发送记录也会一起删除。" : undefined} okText="删除" onConfirm={() => run("deleteNewsletter", { id: r.id }, "已删除")}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      {editing !== undefined && <IssueEditor id={editing} meta={meta} onClose={(saved) => { setEditing(undefined); if (saved) load(); }} />}
      {preview !== null && <PreviewModal id={preview} onClose={() => setPreview(null)} />}
      <Modal
        open={Boolean(testFor)}
        title="发送测试邮件"
        okText="发送"
        onCancel={() => setTestFor(null)}
        onOk={async () => {
          const v = await testForm.validateFields();
          try {
            await post("testNewsletter", { id: testFor!.id, ...v });
            message.success(`测试邮件已发送到 ${v.to}`);
            setTestFor(null);
          } catch (e) {
            message.error((e as Error).message);
          }
        }}
      >
        <Form form={testForm} layout="vertical">
          <Form.Item name="to" label="收件邮箱" rules={[{ required: true, type: "email" }]}><Input placeholder="you@example.com" /></Form.Item>
          <Form.Item name="locale" label="语言版本"><Select options={ADMIN_LANGS.map((l) => ({ value: l, label: langName(l) }))} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

// ================================================================== settings

type MailInfo = { from: string; replyTo: string; doubleOptIn: boolean; weeklyAuto: boolean; hasKey: boolean; keyHint: string; envKey: boolean; ready: boolean; defaultFrom: string };

function MailSettingsPane() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [info, setInfo] = useState<MailInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const load = useCallback(async () => {
    const s = await api<MailInfo>("mailSettings");
    setInfo(s);
    form.setFieldsValue({ ...s, apiKey: "" });
  }, [form]);
  useEffect(() => {
    load();
  }, [load]);
  const save = async (clearKey = false) => {
    setSaving(true);
    try {
      await post("saveMailSettings", { ...form.getFieldsValue(), clearKey });
      message.success("已保存");
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Card
          title="Resend 发送设置"
          loading={!info}
          extra={info?.ready ? <Tag color="green">已就绪</Tag> : <Tag color="orange">未配置（订阅照常收集，但不会发邮件）</Tag>}
        >
          <Form form={form} layout="vertical">
            <Form.Item
              name="apiKey"
              label="Resend API Key"
              extra={<>在 <a href="https://resend.com/api-keys" target="_blank" rel="noopener noreferrer">resend.com/api-keys</a> 创建，权限选 Sending access 即可，以 re_ 开头。只保存在服务器上。</>}
            >
              <Input.Password autoComplete="off" placeholder={info?.hasKey ? `已保存 ${info.keyHint}（留空 = 保持不变）` : info?.envKey ? "正在使用 .env 里的 RESEND_API_KEY" : "re_..."} />
            </Form.Item>
            <Form.Item name="from" label="发件人" extra="域名必须先在 Resend → Domains 里添加并完成 DNS 验证（SPF、DKIM），否则发送会被拒绝。" rules={[{ required: true, message: "请填写发件人" }]}>
              <Input placeholder={info?.defaultFrom} />
            </Form.Item>
            <Form.Item name="replyTo" label="回复邮箱（可选）" extra="用户直接回复邮件时发到这里。">
              <Input placeholder="hello@your-domain.com" />
            </Form.Item>
            <Form.Item name="doubleOptIn" label="订阅需邮件确认（推荐开启）" valuePropName="checked" extra="新用户先收到确认邮件，点击后才算订阅，可以过滤假邮箱、降低垃圾邮件投诉。">
              <Switch />
            </Form.Item>
            <Form.Item name="weeklyAuto" label="每周汇总自动发送" valuePropName="checked" extra="开启后，定时任务 /api/cron/weekly 每周生成汇总并直接发送；关闭时只生成草稿，在「推送内容」里检查后手动发送。">
              <Switch />
            </Form.Item>
            <Space wrap>
              <Button type="primary" loading={saving} onClick={() => save()}>保存</Button>
              {info?.hasKey && (
                <Popconfirm title="清除已保存的 API Key？" okText="清除" onConfirm={() => save(true)}>
                  <Button danger>清除 Key</Button>
                </Popconfirm>
              )}
            </Space>
          </Form>
        </Card>
      </Col>
      <Col xs={24} lg={10}>
        <Card title="发送测试邮件">
          <Typography.Paragraph type="secondary">用已保存的设置发一封简单的测试邮件，确认 Key 和发件域名都没问题。</Typography.Paragraph>
          <Space.Compact style={{ width: "100%" }}>
            <Input placeholder="收件邮箱" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <Button
              type="primary"
              loading={testing}
              onClick={async () => {
                setTesting(true);
                try {
                  await post("testMail", { to: testTo });
                  message.success(`已发送到 ${testTo}，请查收（也看看垃圾邮件箱）`);
                } catch (e) {
                  message.error((e as Error).message);
                } finally {
                  setTesting(false);
                }
              }}
            >
              发送
            </Button>
          </Space.Compact>
        </Card>
        <Card title="每周汇总定时任务" style={{ marginTop: 16 }}>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>在服务器的定时任务里每周调用一次（例如每周一 9:00）：</Typography.Paragraph>
          <Typography.Paragraph code copyable style={{ fontSize: 12, wordBreak: "break-all" }}>
            {`curl -H "Authorization: Bearer $CRON_SECRET" https://你的域名/api/cron/weekly`}
          </Typography.Paragraph>
        </Card>
      </Col>
    </Row>
  );
}

export function NewsletterTab({ meta }: { meta: Meta | null }) {
  return (
    <Tabs
      items={[
        { key: "subs", label: "订阅用户", children: <SubscribersPane /> },
        { key: "issues", label: "推送内容", children: <IssuesPane meta={meta} /> },
        { key: "settings", label: "发送设置", children: <MailSettingsPane /> },
      ]}
    />
  );
}
