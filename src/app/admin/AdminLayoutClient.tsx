"use client";

// The admin shell must NEVER depend on async client state. Auth is enforced by
// the server layout (getCurrentAdmin) and by each API route. Hiding the shell
// while waiting for an auth fetch left pages rendering bare; keep this pure.
import { useState, useEffect } from "react";
import { redirect, usePathname } from "next/navigation";
import AdminSidebar from "./AdminSidebar";
import AdminHeader from "./AdminHeader";

interface AdminLayoutProps {
  children: React.ReactNode;
  admin: { name: string } | null;
}

export default function AdminLayoutClient({
  children,
  admin,
}: AdminLayoutProps) {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [adminName, setAdminName] = useState(admin?.name ?? "");

  useEffect(() => {
    if (admin?.name) {
      setAdminName(admin.name);
      return;
    }
    let cancelled = false;
    fetch("/api/admin/auth", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated && data.admin?.name) {
          setAdminName(data.admin.name);
        } else {
          redirect("/admin/login");
        }
      })
      .catch(() => {
        if (!cancelled) redirect("/admin/login");
      });
    return () => {
      cancelled = true;
    };
  }, [admin]);

  // Login page renders without the shell
  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-gray-50 w-full max-w-full">
      <div className="flex h-screen w-full max-w-full">
        {/* Sidebar */}
        <AdminSidebar
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        />

        {/* Main Content */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* Header */}
          <AdminHeader
            adminName={adminName || "Administrator"}
            onMenuClick={() => setIsMobileMenuOpen(true)}
          />

          {/* Page Content */}
          <main className="flex-1 overflow-y-auto p-4 lg:p-6 pt-[calc(4rem+env(safe-area-inset-top))] lg:pt-6 min-w-0">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
