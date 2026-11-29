import { cookies } from "next/headers";
import { getCurrentAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";

// Server wrapper for the admin login page (/admin/login). It never
// redirects logged-out visitors, so there is no redirect loop. A stale
// cookie (wrong secret, old token format, deleted admin) is cleared on
// login page load so the bad state does not persist. A session that is
// already valid is sent to the dashboard instead of the login form.
export default async function AdminAuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await getCurrentAdmin();
  if (admin) {
    redirect("/admin");
  }

  const cookieStore = await cookies();
  if (cookieStore.get("admin_token")) {
    cookieStore.delete("admin_token");
  }

  return <>{children}</>;
}
