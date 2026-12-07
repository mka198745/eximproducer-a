import React from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { PortalShell } from "@/components/layout/PortalShell";

export const dynamic = "force-dynamic";

export default async function UreticiPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getServerSession();
  if (!auth) {
    redirect("/uretici/giris");
  }
  return <PortalShell auth={auth}>{children}</PortalShell>;
}
