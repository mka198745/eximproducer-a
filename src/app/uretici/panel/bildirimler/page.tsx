"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import { BTN_SECONDARY, Card, LoadingPanel, PageHeader } from "@/components/ui/PortalPrimitives";
import { formatDateTr } from "@/lib/manufacturer-db/adapter";
import { authFetch } from "@/lib/client-auth";

interface Notif {
  id: string;
  type: string;
  title: string;
  body: string;
  linkUrl: string;
  isRead: boolean;
  createdAt: string;
}

export default function BildirimlerPage() {
  const [items, setItems] = useState<Notif[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const res = await authFetch("/api/manufacturer/notifications");
    if (res.ok) {
      const d = await res.json();
      setItems(d.notifications || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function markAll() {
    await authFetch("/api/manufacturer/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    load();
  }

  async function markOne(id: string) {
    await authFetch("/api/manufacturer/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    load();
  }

  if (loading) return <LoadingPanel />;

  return (
    <div>
      <PageHeader
        title="Bildirimler"
        subtitle="Sistem, kural motoru, sertifika yenileme ve EXIMERA operasyon bildirimleri"
        actions={
          <button type="button" onClick={markAll} className={BTN_SECONDARY}>
            <CheckCheck className="h-3.5 w-3.5" />Tümünü Okundu İşaretle
          </button>
        }
      />

      <Card noPad>
        <div className="divide-y divide-slate-100">
          {items.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-xs ${
                n.isRead ? "bg-white" : "bg-[#EBF2FF]/45"
              }`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    n.type === "kritik"
                      ? "bg-red-100 text-red-600"
                      : n.type === "uyari"
                        ? "bg-amber-100 text-amber-700"
                        : n.type === "basari"
                          ? "bg-[#E6F7F0] text-[#00A86B]"
                          : "bg-[#EBF2FF] text-[#1F5EFF]"
                  }`}
                >
                  <Bell className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[#0B1F3A]">{n.title}</div>
                  <p className="mt-0.5 text-[#526071]">{n.body}</p>
                  <div className="mt-1 text-[10px] text-slate-400">{formatDateTr(n.createdAt)}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!n.isRead && (
                  <button type="button" onClick={() => markOne(n.id)} className="text-[11px] font-semibold text-[#526071] hover:text-[#0B1F3A] cursor-pointer">
                    Okundu
                  </button>
                )}
                <Link href={n.linkUrl || "/uretici/panel/genel-bakis"} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1F5EFF] hover:bg-[#EBF2FF]">
                  Git <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
          {items.length === 0 && (
            <div className="px-5 py-10 text-center text-xs text-[#526071]">Henüz bildirim bulunmamaktadır.</div>
          )}
        </div>
      </Card>
    </div>
  );
}
