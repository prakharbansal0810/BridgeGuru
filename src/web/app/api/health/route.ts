import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";

export const GET = withRoute(async () => {
  return NextResponse.json({ ok: true, service: "bridgeguru" });
});
