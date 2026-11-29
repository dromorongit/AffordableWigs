"use client";

import { useState } from "react";
import { redirect } from "next/navigation";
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
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // If no admin (not logged in), redirect to login
  if (!admin) {
    redirect("/admin/login");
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
            adminName={admin.name} 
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