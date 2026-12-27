export async function api<T = unknown>(op: string, params: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`/api/admin?${new URLSearchParams({ op, ...params })}`, { cache: "no-store" });
  if (res.status === 401) location.reload();
  return res.json();
}

export async function post<T = unknown>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...body }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Request failed");
  return j;
}
