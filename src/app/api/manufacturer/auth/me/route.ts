import { NextRequest, NextResponse } from "next/server";
import { getRequestSession } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  const auth = await getRequestSession(req);
  if (!auth) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, user: auth });
}
