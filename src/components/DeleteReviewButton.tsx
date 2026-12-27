"use client";

import { Popconfirm } from "antd";
import { useRouter } from "next/navigation";
import { postMe } from "@/lib/me-store";

export default function DeleteReviewButton({ id, label }: { id: number; label: string }) {
  const router = useRouter();
  return (
    <Popconfirm title={`${label}?`} onConfirm={async () => { await postMe({ op: "deleteReview", id }); router.refresh(); }}>
      <button type="button" className="od-save-full">{label}</button>
    </Popconfirm>
  );
}
