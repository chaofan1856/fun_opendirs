"use client";

// The ad slots themselves: public name, description, price, on/off. The ads running in them are in AdsTab.
import { EditOutlined } from "@ant-design/icons";
import { App, Button, Form, Input, Modal, Space, Switch, Table, Tooltip, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import LangTabs from "./LangTabs";
import { api, post } from "./api";

type L = Record<string, string>;
type Row = { id: number; key: string; name: string; label: L; note: L; priceNote: L; enabled: boolean; showEmpty: boolean; running: number };

const PREVIEW: Record<string, string> = { site_sponsor: "/zh", browse_top: "/zh/browse", site_detail: "/zh/sites/radio-garden", list_top: "/zh/lists/late-night" };

export default function PlacementsAdmin() {
  const { message } = App.useApp();
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const load = useCallback(async () => setRows(await api<Row[]>("placements")), []);
  useEffect(() => {
    load();
  }, [load]);
  const save = async (r: Record<string, unknown>) => {
    try {
      await post("savePlacement", r);
      message.success("已保存，前台已更新");
      load();
      return true;
    } catch (e) {
      message.error((e as Error).message);
      return false;
    }
  };
  return (
    <>
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ x: 760 }}
        style={{ marginBottom: 24 }}
        columns={[
          { title: "广告位", render: (_, r) => <Space orientation="vertical" size={0}><b>{r.name}</b><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.key}</Typography.Text></Space> },
          { title: "报价（中文）", width: 180, render: (_, r) => r.priceNote.zh || r.priceNote.en || "-" },
          { title: "投放中", width: 80, render: (_, r) => `${r.running} 条` },
          { title: <Tooltip title="关闭后，前台、报价页和申请表都不再出现这个广告位">启用</Tooltip>, width: 90, render: (_, r) => <Switch aria-label={`启用 ${r.name}`} checked={r.enabled} onChange={(enabled) => save({ ...r, enabled })} /> },
          { title: <Tooltip title="没有投放中的广告时，显示“在这里投放广告”的入口；关闭则留空">空位显示招商</Tooltip>, width: 130, render: (_, r) => <Switch aria-label={`空位显示招商 ${r.name}`} checked={r.showEmpty} disabled={!r.enabled} onChange={(showEmpty) => save({ ...r, showEmpty })} /> },
          {
            title: "", width: 170, render: (_, r) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => { form.resetFields(); form.setFieldsValue(r); setOpen(true); }}>名称和报价</Button>
                <a href={PREVIEW[r.key]} target="_blank" rel="noopener">查看</a>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={open}
        title="广告位名称和报价"
        width={760}
        maskClosable={false}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          await form.validateFields();
          if (await save(form.getFieldsValue(true))) setOpen(false);
        }}
      >
        <Form form={form} layout="vertical" preserve>
          <Form.Item name="id" hidden><Input /></Form.Item>
          <Typography.Paragraph type="secondary">这些文字显示在「广告投放」报价页和申请表。名称和说明留空时，使用系统自带的 13 种语言文案。</Typography.Paragraph>
          <LangTabs
            context="An ad slot on a directory of fun websites, shown on the price page: price, slot name, one-sentence description"
            primary="priceNote"
            fields={[
              { name: "priceNote", label: "报价", maxLength: 60, extra: "例如：¥999 / 月起，或“价格请咨询”" },
              { name: "label", label: "广告位名称（留空 = 自带文案）", maxLength: 60 },
              { name: "note", label: "位置说明（留空 = 自带文案）", rows: 2, maxLength: 240 },
            ]}
          />
        </Form>
      </Modal>
    </>
  );
}
