import { getCurrentAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";
import AdminLayoutClient from "@/app/admin/AdminLayoutClient";

// Server gate for the admin panel. No route under /admin (except the public
// login route in the (auth) group) ever renders without a valid admin: a
// missing, expired, or malformed admin_token redirects to /admin/login
// instead of rendering children bare.
export default async function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    redirect("/admin/login");
  }

  return <AdminLayoutClient admin={admin}>{children}</AdminLayoutClient>;
}
