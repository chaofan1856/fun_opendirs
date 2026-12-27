import { cookies } from "next/headers";
import AdminConsole from "./AdminConsole";
import AdminLogin from "./AdminLogin";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const token = (await cookies()).get("wm_admin")?.value;
  const ok = Boolean(process.env.ADMIN_TOKEN) && token === process.env.ADMIN_TOKEN;
  return ok ? <AdminConsole /> : <AdminLogin />;
}
