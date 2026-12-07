import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { LoginView } from "@/components/auth/LoginView";

export const dynamic = "force-dynamic";

export default async function UreticiGirisPage() {
  const session = await getServerSession();
  if (session) {
    redirect("/uretici/panel/genel-bakis");
  }
  return <LoginView />;
}
