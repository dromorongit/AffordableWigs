"use client";

// The admin shell must NEVER depend on async client state. Auth is enforced by
// the server layout (getCurrentAdmin) and by each API route. Hiding the shell
// while waiting for an auth fetch left pages rendering bare; this layout only
// uses a pure pathname check (no shell on /admin/login) and never fetches
// /api/admin/auth or redirects based on auth.

import { useState } from "react";
import { usePathname } from "next/navigation";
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

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-gray-50 w-full max-w-full">
      <div className="flex h-screen w-full max-w-full">
        <AdminSidebar
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        />
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          <AdminHeader
            adminName={admin?.name ?? "Administrator"}
            onMenuClick={() => setIsMobileMenuOpen(true)}
          />
          <main className="flex-1 overflow-y-auto p-4 lg:p-6 pt-[calc(4rem+env(safe-area-inset-top))] lg:pt-6 min-w-0">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
