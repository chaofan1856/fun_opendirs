"use client";

// Admin → 注册用户: registered visitors and the "first page only" limit for everyone else.
import { DeleteOutlined, ReloadOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Col, Flex, Input, Popconfirm, Row, Space, Statistic, Switch, Table, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { api, post } from "./api";
import { langName } from "./LangTabs";

type Member = { id: number; email: string; locale: string; blocked: boolean; createdAt: string; lastLoginAt: string; _count: { favorites: number; follows: number } };
type Data = { rows: Member[]; total: number; counts: { all: number; today: number; last7: number }; gate: boolean; mailReady: boolean };

export default function MembersTab() {
  const { message } = App.useApp();
  const [data, setData] = useState<Data | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const load = useCallback(async () => setData(await api<Data>("members", { q, page: String(page) })), [q, page]);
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
  return (
    <>
      {data && !data.mailReady && (
        <Alert
          type="warning" showIcon style={{ marginBottom: 12 }}
          message="还没有配置 Resend，访客无法注册，「只能看第一页」的限制也暂不生效"
          description="请到「邮件订阅 → 发送设置」填写 Resend API Key 和发件人（域名需先在 Resend 验证）。保存后注册和限制自动生效。"
        />
      )}
      <Card size="small" style={{ marginBottom: 12 }}>
        <Flex gap={12} align="center" wrap>
          <Switch checked={data?.gate} loading={!data} onChange={(gate) => act("saveMemberGate", { gate }, gate ? "已开启限制" : "已关闭限制，所有人可看全部")} />
          <div>
            <b>未注册只能看第一页</b>
            <div><Typography.Text type="secondary">分类、标签、国家、搜索、热门、最新列表的第 2 页起需要登录；数据接口 /api/v1/sites 同样只开放第一页（24 条）。网站详情页不受影响。</Typography.Text></div>
          </div>
        </Flex>
      </Card>
      <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
        <Col xs={8}><Card size="small"><Statistic title="注册用户" value={data?.counts.all ?? 0} /></Card></Col>
        <Col xs={8}><Card size="small"><Statistic title="近 24 小时" value={data?.counts.today ?? 0} /></Card></Col>
        <Col xs={8}><Card size="small"><Statistic title="近 7 天" value={data?.counts.last7 ?? 0} /></Card></Col>
      </Row>
      <Flex justify="space-between" gap={8} style={{ marginBottom: 12 }}>
        <Input.Search allowClear placeholder="搜索邮箱" style={{ maxWidth: 260 }} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Button icon={<ReloadOutlined />} onClick={load} />
      </Flex>
      <Table<Member>
        rowKey="id"
        size="middle"
        loading={!data}
        dataSource={data?.rows}
        scroll={{ x: 920 }}
        pagination={{ current: page, pageSize: 50, total: data?.total ?? 0, onChange: setPage, showTotal: (t) => `共 ${t} 个`, hideOnSinglePage: true }}
        columns={[
          { title: "邮箱", dataIndex: "email", render: (v: string) => <Typography.Text copyable>{v}</Typography.Text> },
          { title: "语言", dataIndex: "locale", width: 110, render: (v: string) => langName(v) },
          { title: "状态", dataIndex: "blocked", width: 80, render: (v: boolean) => (v ? <Tag color="red">已禁用</Tag> : <Tag color="green">正常</Tag>) },
          { title: "收藏", dataIndex: ["_count", "favorites"], width: 70 },
          { title: "关注分类", dataIndex: ["_count", "follows"], width: 90 },
          { title: "注册时间", dataIndex: "createdAt", width: 150, render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm") },
          { title: "最近登录", dataIndex: "lastLoginAt", width: 150, render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm") },
          {
            title: "", width: 130, fixed: "right" as const, render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => act("setMemberBlocked", { id: r.id, blocked: !r.blocked }, r.blocked ? "已恢复" : "已禁用并退出登录")}>{r.blocked ? "恢复" : "禁用"}</Button>
                <Popconfirm title="彻底删除这个用户？" description="删除后不可恢复，对方可以用同一邮箱重新注册；要阻止登录请用「禁用」。" okText="删除" onConfirm={() => act("deleteMember", { id: r.id }, "已删除")}>
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
    </>
  );
}
