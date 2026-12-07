"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Box,
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  Factory,
  FileBadge,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { AuthContext } from "@/lib/auth/session";
import { BrandMark } from "@/components/ui/BrandMark";
import { StatusBadge } from "@/components/ui/PortalPrimitives";
import { AiAssistantDrawer } from "@/components/ai/AiAssistantDrawer";
import { authFetch, clearSessionToken, saveSessionToken } from "@/lib/client-auth";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
  group: string;
}

// Complete Section 25.2 Turkish Sidebar — RBAC filtered (unauthorized items NEVER rendered!)
const NAV_ITEMS: NavItem[] = [
  { group: "YÖNETİM", label: "Genel Bakış", href: "/uretici/panel/genel-bakis", icon: LayoutDashboard, permission: "dashboard:read" },
  { group: "FİRMA & UYUM", label: "Firma Profilim", href: "/uretici/panel/firma", icon: Building2, permission: "profile:read" },
  { group: "FİRMA & UYUM", label: "Fabrikalarım", href: "/uretici/panel/fabrikalar", icon: Factory, permission: "factories:read" },
  { group: "FİRMA & UYUM", label: "Belgelerim", href: "/uretici/panel/belgeler", icon: FileBadge, permission: "documents:read" },
  { group: "FİRMA & UYUM", label: "Fabrika Denetimim", href: "/uretici/panel/denetim", icon: ClipboardCheck, permission: "audits:read" },
  { group: "KATALOG & KAPASİTE", label: "Ürün Kataloğum", href: "/uretici/panel/urunler", icon: Package, permission: "products:read" },
  { group: "KATALOG & KAPASİTE", label: "Üretim Kapasitem", href: "/uretici/panel/kapasite", icon: Gauge, permission: "capacity:read" },
  { group: "TİCARİ SÜREÇLER", label: "RFQ Talepleri", href: "/uretici/panel/rfq", icon: FileSpreadsheet, permission: "rfq:read" },
  { group: "TİCARİ SÜREÇLER", label: "Tekliflerim", href: "/uretici/panel/teklifler", icon: BarChart3, permission: "quotes:read" },
  { group: "TİCARİ SÜREÇLER", label: "Siparişlerim", href: "/uretici/panel/siparisler", icon: ShoppingCart, permission: "orders:read" },
  { group: "ÜRETİM & KALİTE", label: "Numune Yönetimi", href: "/uretici/panel/numuneler", icon: FlaskConical, permission: "samples:read" },
  { group: "ÜRETİM & KALİTE", label: "Üretim Planlama", href: "/uretici/panel/uretim?tab=takvim", icon: CalendarClock, permission: "production:read" },
  { group: "ÜRETİM & KALİTE", label: "Üretim Takibi", href: "/uretici/panel/uretim", icon: Activity, permission: "production:read" },
  { group: "ÜRETİM & KALİTE", label: "Kalite Yönetimi", href: "/uretici/panel/kalite", icon: ShieldCheck, permission: "quality:read" },
  { group: "SEVKİYAT & EVRAK", label: "Paketleme", href: "/uretici/panel/paketleme", icon: Box, permission: "packaging:read" },
  { group: "SEVKİYAT & EVRAK", label: "Fabrika Çıkış Hazırlığı", href: "/uretici/panel/paketleme?tab=yukleme", icon: Truck, permission: "loading:read" },
  { group: "SEVKİYAT & EVRAK", label: "Evrak Yönetimi", href: "/uretici/panel/evraklar", icon: FileCheck2, permission: "order_docs:read" },
  { group: "FİNANS", label: "Finans ve Hakediş", href: "/uretici/panel/finans", icon: Wallet, permission: "finance:read" },
  { group: "İLETİŞİM & AI", label: "Görevlerim", href: "/uretici/panel/gorevler", icon: CheckSquare, permission: "tasks:read" },
  { group: "İLETİŞİM & AI", label: "Mesajlar", href: "/uretici/panel/gorevler?tab=mesajlar", icon: MessageSquare, permission: "messages:read" },
  { group: "İLETİŞİM & AI", label: "Bildirimler", href: "/uretici/panel/bildirimler", icon: Bell, permission: "notifications:read" },
  { group: "İLETİŞİM & AI", label: "AI Asistanlarım", href: "/uretici/panel/ai", icon: Bot, permission: "ai:use" },
  { group: "SİSTEM", label: "Kullanıcı Yönetimi", href: "/uretici/panel/ayarlar?tab=kullanicilar", icon: Users, permission: "users:read" },
  { group: "SİSTEM", label: "Ayarlar", href: "/uretici/panel/ayarlar", icon: Settings, permission: "integration:read" },
];

export function PortalShell({
  auth,
  children,
}: {
  auth: AuthContext;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeTabParam, setActiveTabParam] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setActiveTabParam(new URLSearchParams(window.location.search).get("tab"));
    }
  }, [pathname]);

  const permSet = useMemo(() => new Set(auth.permissions), [auth.permissions]);

  const visibleNav = useMemo(() => {
    return NAV_ITEMS.filter((item) => permSet.has(item.permission));
  }, [permSet]);

  const groupedNav = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of visibleNav) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [visibleNav]);

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr-TR");
    if (!q) return [];
    return visibleNav.filter((item) => item.label.toLocaleLowerCase("tr-TR").includes(q)).slice(0, 6);
  }, [searchQuery, visibleNav]);

  // Handoff round-trip lands here with #exm_token=<token>: persist it for the
  // header fallback chain, then scrub it from the address bar.
  useEffect(() => {
    const match = /(?:^#|&)exm_token=([^&]+)/.exec(window.location.hash || "");
    if (!match) return;
    saveSessionToken(decodeURIComponent(match[1]));
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  useEffect(() => {
    authFetch("/api/manufacturer/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.unreadCount === "number") setUnreadCount(d.unreadCount);
      })
      .catch(() => {});
  }, [pathname]);

  async function handleLogout() {
    try {
      await authFetch("/api/manufacturer/auth/logout", { method: "POST" });
    } finally {
      clearSessionToken();
    }
    router.push("/uretici/giris");
    router.refresh();
  }

  function isActive(href: string) {
    const [base, qs] = href.split("?");
    if (pathname !== base) return false;
    if (qs) {
      const targetTab = new URLSearchParams(qs).get("tab");
      return activeTabParam === targetTab;
    }
    return !activeTabParam;
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <Link href="/uretici/panel/genel-bakis" onClick={() => setMobileOpen(false)}>
          <BrandMark variant="dark" />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-[#BFC5CE] hover:bg-white/10 lg:hidden"
          aria-label="Menüyü Kapat"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Org context chip */}
      <div className="border-b border-white/10 px-4 py-3">
        <div className="rounded-lg bg-[#071529] px-3 py-2 border border-white/8">
          <div className="text-xs font-bold text-white truncate">{auth.organizationBrand}</div>
          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#BFC5CE]">
            <span className="font-mono">{auth.organizationCode}</span>
            <span className="inline-flex items-center gap-1 text-[#00A86B] font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00A86B]" />
              İzole DB
            </span>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto exm-sidebar-scroll px-3 py-3 space-y-4">
        {groupedNav.map(([group, items]) => (
          <div key={group}>
            <div className="px-2.5 pb-1.5 text-[10px] font-bold tracking-[0.12em] text-[#BFC5CE]/60">
              {group}
            </div>
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      onClick={() => {
                        setMobileOpen(false);
                        const qs = item.href.split("?")[1];
                        const nextTab = qs ? new URLSearchParams(qs).get("tab") : null;
                        setActiveTabParam(nextTab);
                        if (typeof window !== "undefined") {
                          window.dispatchEvent(new CustomEvent("exm:tab", { detail: nextTab || "default" }));
                        }
                      }}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition whitespace-nowrap ${
                        active
                          ? "bg-[#1F5EFF] text-white shadow-sm shadow-[#1F5EFF]/30"
                          : "text-[#BFC5CE] hover:bg-[#132C4F] hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-white" : "text-[#BFC5CE]/80 group-hover:text-white"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.label === "Bildirimler" && unreadCount > 0 && (
                        <span className="ml-2 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Closed-loop footnote + Logout */}
      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="mb-2 rounded-lg bg-white/5 px-2.5 py-2 text-[10px] leading-snug text-[#BFC5CE]/85">
          <div className="font-semibold text-white">Kapalı Devre Tedarik Ağı</div>
          Tek Tedarikçi · Tek Fatura · Tek Muhatap
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#BFC5CE] hover:bg-red-500/15 hover:text-red-200 transition cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Güvenli Çıkış
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F7FA]">
      {/* Fixed Desktop Sidebar */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[258px]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1F3A]/60 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-[268px] max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 flex-col lg:pl-[258px] min-w-0">
        {/* Sticky Top Header */}
        <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 lg:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-[#0B1F3A] hover:bg-slate-50 lg:hidden"
              aria-label="Menüyü Aç"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="relative w-full max-w-md hidden sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Modül, RFQ, sipariş veya belge ekranı ara..."
                className="w-full rounded-lg border border-slate-200 bg-[#F5F7FA] py-1.5 pl-9 pr-3 text-xs text-[#172033] placeholder:text-slate-400 focus:border-[#1F5EFF] focus:bg-white focus:outline-none"
              />
              {searchHits.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  {searchHits.map((hit) => {
                    const Icon = hit.icon;
                    return (
                      <Link
                        key={hit.label}
                        href={hit.href}
                        onClick={() => setSearchQuery("")}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#172033] hover:bg-[#EBF2FF] hover:text-[#1F5EFF]"
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{hit.label}</span>
                        <span className="ml-auto text-[10px] text-slate-400">{hit.group}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <StatusBadge status={auth.organizationStatus} size="xs" />
            </div>

            {permSet.has("ai:use") && (
              <button
                type="button"
                onClick={() => setAiOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F5EFF]/25 bg-[#EBF2FF] px-2.5 py-1.5 text-xs font-semibold text-[#1749CC] hover:bg-[#1F5EFF] hover:text-white transition whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">AI Asistan</span>
              </button>
            )}

            <Link
              href="/uretici/panel/bildirimler"
              className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#526071] hover:bg-slate-50 hover:text-[#0B1F3A]"
              aria-label="Bildirimler"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </Link>

            <div className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-[#F5F7FA] px-2.5 py-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B1F3A] text-[11px] font-bold text-white shrink-0">
                {auth.fullName
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
              </div>
              <div className="hidden xl:block leading-tight">
                <div className="text-xs font-semibold text-[#0B1F3A] whitespace-nowrap">
                  {auth.fullName}
                </div>
                <div className="text-[10px] text-[#526071] whitespace-nowrap">
                  {auth.roleNameTr}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {permSet.has("ai:use") && (
        <AiAssistantDrawer
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          onOpen={() => setAiOpen(true)}
          orgName={auth.organizationName}
          roleNameTr={auth.roleNameTr}
        />
      )}
    </div>
  );
}
