import { json } from "@/lib/http";
import { signOut } from "@/lib/members";

export async function POST() {
  await signOut();
  return json({ ok: true });
}
