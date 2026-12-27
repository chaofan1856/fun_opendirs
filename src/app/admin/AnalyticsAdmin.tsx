"use client";

// Admin → 访问统计: Google Analytics 4 setup (tracking ID, property ID, service-account key) and a simple
// visit report: four totals, a daily trend, top pages and top countries.
import { ReloadOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Col, Collapse, Empty, Flex, Form, Input, Popconfirm, Row, Segmented, Space, Spin, Table, Tag, Tooltip, Typography } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, post } from "./api";

type Report = {
  days: number;
  totals: { users: number; newUsers: number; sessions: number; views: number };
  daily: { date: string; users: number; views: number }[];
  pages: { path: string; title: string; views: number }[];
  countries: { code: string; name: string; users: number }[];
  generatedAt: string;
};
type Info = { gaId: string; propertyId: string; hasKey: boolean; serviceEmail: string; envGaId: boolean };

const INK = "#0b1020", INK2 = "#475569", MUTED = "#94a3b8", GRID = "#eef0f6", BRAND = "#4f46e5";
const fmtN = (n: number) => n.toLocaleString("zh-CN");
let regionNames: Intl.DisplayNames | null = null;
const regionName = (code: string, fallback: string) => {
  try {
    regionNames ??= new Intl.DisplayNames(["zh-CN"], { type: "region" });
    return (code && regionNames.of(code)) || fallback || "未知";
  } catch {
    return fallback || "未知";
  }
};

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card size="small" style={{ height: "100%" }}>
      <div style={{ fontSize: 13, color: INK2 }}>
        {label}
        {hint && <Tooltip title={hint}><span style={{ marginInlineStart: 4, color: MUTED, cursor: "help" }}>ⓘ</span></Tooltip>}
      </div>
      <div style={{ fontSize: 26, fontWeight: 700, color: INK, letterSpacing: "-.01em", marginTop: 2 }}>{value}</div>
    </Card>
  );
}

// ---------------------------------------------------------------- trend line (one series, hover crosshair + tooltip)

function TrendChart({ data, metric, label }: { data: Report["daily"]; metric: "users" | "views"; label: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 220, L = 44, R = 12, T = 12, B = 26;
  const vals = data.map((d) => d[metric]);
  const rawMax = Math.max(1, ...vals);
  const step = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const max = Math.ceil(rawMax / step) * step;
  const x = (i: number) => L + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (w - L - R));
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = `${path}L${x(vals.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f)))];
  const labelEvery = Math.ceil(data.length / Math.max(2, Math.floor((w - L - R) / 70)));
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const rect = (e.target as SVGRectElement).getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left) / rect.width) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };
  const h = hover != null ? data[hover] : null;
  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <svg width={w} height={H} role="img" aria-label={`${label}每日趋势`} style={{ display: "block" }}>
        <defs>
          <linearGradient id="ga-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={BRAND} stopOpacity=".16" />
            <stop offset="1" stopColor={BRAND} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={MUTED}>{t >= 10000 ? `${(t / 1000).toFixed(0)}k` : fmtN(t)}</text>
          </g>
        ))}
        {data.map((d, i) => ((i % labelEvery === 0 && data.length - 1 - i >= labelEvery * 0.6) || i === data.length - 1 ? (
          <text key={d.date} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} fontSize="11" fill={MUTED}>{d.date.slice(5)}</text>
        ) : null))}
        <path d={area} fill="url(#ga-area)" />
        <path d={path} fill="none" stroke={BRAND} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {h && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={MUTED} strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(h[metric])} r="4.5" fill={BRAND} stroke="#fff" strokeWidth="2" />
          </g>
        )}
        <rect x={L} y={T} width={Math.max(1, w - L - R)} height={H - T - B} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {h && hover != null && (
        <div
          style={{
            position: "absolute", top: 8, left: Math.min(Math.max(x(hover) + 12, 0), w - 150), pointerEvents: "none",
            background: "#fff", border: "1px solid #e6e8f0", borderRadius: 8, boxShadow: "0 6px 18px -8px rgba(15,23,42,.25)", padding: "8px 10px", fontSize: 12, color: INK2, minWidth: 130,
          }}
        >
          <div style={{ fontWeight: 600, color: INK, marginBottom: 2 }}>{h.date}</div>
          <div>访问用户 <b style={{ color: INK }}>{fmtN(h.users)}</b></div>
          <div>浏览量 <b style={{ color: INK }}>{fmtN(h.views)}</b></div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- bar list (one hue, value in ink)

function BarList({ rows }: { rows: { key: string; label: React.ReactNode; value: number }[] }) {
  if (!rows.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" />;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {rows.map((r) => (
        <div key={r.key}>
          <Flex justify="space-between" gap={12} style={{ fontSize: 13 }}>
            <span style={{ color: INK, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
            <span style={{ color: INK2, fontVariantNumeric: "tabular-nums", flex: "none" }}>{fmtN(r.value)}</span>
          </Flex>
          <div style={{ height: 8, marginTop: 4, borderRadius: 4, background: GRID }}>
            <div style={{ width: `${(r.value / max) * 100}%`, minWidth: 4, height: 8, borderRadius: 4, background: BRAND }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- setup

function Setup({ info, onSaved, open }: { info: Info | null; onSaved: () => void; open: boolean }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (info) form.setFieldsValue({ gaId: info.gaId, propertyId: info.propertyId, serviceAccount: "" });
  }, [info, form]);
  const save = async (clearKey = false) => {
    setSaving(true);
    try {
      await post("saveAnalytics", { ...form.getFieldsValue(), clearKey });
      message.success("已保存");
      onSaved();
    } catch (e) {
      message.error((e as Error).message, 6);
    } finally {
      setSaving(false);
    }
  };
  const body = (
    <Form form={form} layout="vertical">
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Typography.Title level={5} style={{ marginTop: 0 }}>① 统计代码（必填）</Typography.Title>
          <Form.Item name="gaId" label="衡量 ID（Measurement ID）" extra="GA → 管理 → 数据流 → 选择网站数据流，右上角 G- 开头的那串。保存后全站自动加上统计代码。">
            <Input placeholder="G-XXXXXXXXXX" allowClear />
          </Form.Item>
          <Typography.Title level={5}>② 在后台看数据（可选）</Typography.Title>
          <Form.Item name="propertyId" label="媒体资源 ID（Property ID）" extra="GA → 管理 → 媒体资源设置 → 纯数字的媒体资源 ID。">
            <Input placeholder="123456789" allowClear />
          </Form.Item>
          <Form.Item
            name="serviceAccount"
            label="服务账号密钥（JSON）"
            extra={info?.hasKey ? <>已保存，服务账号：<Typography.Text code copyable>{info.serviceEmail}</Typography.Text>（留空 = 保持不变）</> : "粘贴下载的 .json 文件的全部内容。只保存在服务器上，不会再显示。"}
          >
            <Input.TextArea rows={4} placeholder={'{ "type": "service_account", "client_email": "...", "private_key": "..." }'} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12 }} />
          </Form.Item>
          <Space wrap>
            <Button type="primary" loading={saving} onClick={() => save()}>保存</Button>
            {info?.hasKey && (
              <Popconfirm title="删除已保存的服务账号密钥？" okText="删除" onConfirm={() => save(true)}>
                <Button danger>删除密钥</Button>
              </Popconfirm>
            )}
          </Space>
        </Col>
        <Col xs={24} md={12}>
          <Alert
            type="info"
            showIcon
            message="读取数据需要一个 Google 服务账号（一次性设置，约 5 分钟）"
            description={
              <ol style={{ paddingInlineStart: 18, margin: "6px 0 0", lineHeight: 1.8 }}>
                <li>打开 <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Google Cloud 控制台</a>，新建（或选择）一个项目。</li>
                <li>在该项目里启用 <a href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com" target="_blank" rel="noopener noreferrer">Google Analytics Data API</a>。</li>
                <li>进入 <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener noreferrer">IAM → 服务账号</a> → 创建服务账号（名称随意，不需要分配角色）。</li>
                <li>打开这个服务账号 → 密钥 → 添加密钥 → 创建新密钥 → JSON，会下载一个 .json 文件，把内容粘贴到左边。</li>
                <li>回到 GA → 管理 → 媒体资源访问权限管理 → 右上角 ＋ → 添加用户，邮箱填服务账号的 client_email，角色选「查看者」。</li>
                <li>保存后刷新本页。GA 的数据通常有几小时延迟。</li>
              </ol>
            }
          />
        </Col>
      </Row>
    </Form>
  );
  return (
    <Collapse
      defaultActiveKey={open ? ["setup"] : []}
      items={[{ key: "setup", label: <b>Google Analytics 设置{info?.gaId ? <Tag color="green" style={{ marginInlineStart: 8 }}>统计代码已安装 {info.gaId}</Tag> : info?.envGaId ? <Tag color="green" style={{ marginInlineStart: 8 }}>统计代码来自 .env</Tag> : <Tag style={{ marginInlineStart: 8 }}>未安装统计代码</Tag>}</b>, children: body }]}
    />
  );
}

// ---------------------------------------------------------------- page

export function AnalyticsTab() {
  const [info, setInfo] = useState<Info | null>(null);
  const [days, setDays] = useState(28);
  const [metric, setMetric] = useState<"users" | "views">("users");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const loadInfo = useCallback(async () => setInfo(await api<Info>("analytics")), []);
  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // api() returns the JSON body even on errors, so check for { error } here
      const r = await api<Report & { error?: string }>("visitReport", { days: String(days) });
      if (r.error || !r.totals) throw new Error(r.error || "读取失败，请稍后再试");
      setReport(r);
    } catch (e) {
      setError((e as Error).message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [days]);
  useEffect(() => {
    loadInfo();
  }, [loadInfo]);
  const canRead = Boolean(info?.propertyId && info?.hasKey);
  useEffect(() => {
    if (canRead) loadReport();
  }, [canRead, loadReport]);

  const t = report?.totals;
  const gaLink = info?.propertyId ? `https://analytics.google.com/analytics/web/#/p${info.propertyId}/reports/intelligenthome` : "https://analytics.google.com/";
  return (
    <Flex vertical gap={16}>
      {canRead && error && <Alert type="error" showIcon message="读取 Google Analytics 数据失败" description={<span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{error}</span>} action={<Button size="small" loading={loading} onClick={loadReport}>重试</Button>} />}
      <Setup key={info ? (canRead && !error ? "ready" : "setup") : "loading"} info={info} open={!canRead || Boolean(error)} onSaved={() => { loadInfo(); loadReport(); }} />
      {!canRead ? (
        info && <Alert type="warning" showIcon message="填写媒体资源 ID 和服务账号密钥后，这里会显示访问数据。只安装统计代码的话，可以直接在 Google Analytics 网站上查看。" />
      ) : (
        <>
          <Flex justify="space-between" align="center" wrap gap={8}>
            <Segmented value={days} onChange={(v) => setDays(Number(v))} options={[{ value: 7, label: "最近 7 天" }, { value: 28, label: "最近 28 天" }, { value: 90, label: "最近 90 天" }]} />
            <Space>
              <a href={gaLink} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>在 Google Analytics 查看完整报告 ↗</a>
              <Button icon={<ReloadOutlined />} loading={loading} onClick={loadReport}>刷新</Button>
            </Space>
          </Flex>
          <Spin spinning={loading && !report}>
            {report && t ? (
              <Flex vertical gap={16}>
                <Row gutter={[12, 12]}>
                  <Col xs={12} lg={6}><Tile label="访问用户" value={fmtN(t.users)} hint="活跃用户数（GA 的 Active users）" /></Col>
                  <Col xs={12} lg={6}><Tile label="新用户" value={fmtN(t.newUsers)} /></Col>
                  <Col xs={12} lg={6}><Tile label="会话" value={fmtN(t.sessions)} hint="一次访问算一个会话" /></Col>
                  <Col xs={12} lg={6}><Tile label="浏览量" value={fmtN(t.views)} hint="页面被打开的总次数" /></Col>
                </Row>
                <Card
                  title="每日趋势"
                  extra={<Segmented size="small" value={metric} onChange={(v) => setMetric(v as typeof metric)} options={[{ value: "users", label: "访问用户" }, { value: "views", label: "浏览量" }]} />}
                >
                  <TrendChart data={report.daily} metric={metric} label={metric === "users" ? "访问用户" : "浏览量"} />
                </Card>
                <Row gutter={[16, 16]}>
                  <Col xs={24} lg={15}>
                    <Card title="热门页面" style={{ height: "100%" }}>
                      <Table
                        size="small"
                        rowKey={(r) => `${r.path}|${r.title}`}
                        pagination={false}
                        dataSource={report.pages}
                        columns={[
                          { title: "页面", render: (_, r) => (
                            <div style={{ minWidth: 0 }}>
                              <a href={r.path} target="_blank" rel="noopener" style={{ fontWeight: 500, wordBreak: "break-all" }}>{r.path}</a>
                              <div style={{ fontSize: 12, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 420 }}>{r.title}</div>
                            </div>
                          ) },
                          { title: "浏览量", dataIndex: "views", width: 90, align: "right" as const, render: fmtN },
                        ]}
                        locale={{ emptyText: "暂无数据" }}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} lg={9}>
                    <Card title="国家/地区（用户）" style={{ height: "100%" }}>
                      <BarList rows={report.countries.map((c) => ({ key: c.code || c.name, label: regionName(c.code, c.name), value: c.users }))} />
                    </Card>
                  </Col>
                </Row>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>数据来自 Google Analytics，每 10 分钟更新一次，GA 本身通常有几小时延迟。</Typography.Text>
              </Flex>
            ) : (
              !error && <Card loading />
            )}
          </Spin>
        </>
      )}
    </Flex>
  );
}
