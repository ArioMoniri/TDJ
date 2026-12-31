import { NextResponse } from "next/server";
import { sharedQuota } from "@/lib/server/llm";
export const dynamic = "force-dynamic";

/**
 * 2026-12 (DJ round 2): whether the organiser's shared key exists and how much of today's allowance this DJ used.
 * A status read on this server only: it never calls a model provider. Pages read it on open instead of
 * /api/ai/review, so opening Settings or Connections sends nothing to any AI route.
 */
export async function GET(req: Request) {
  const q = await sharedQuota(req);
  const { setCookie, ...body } = q;
  const res = NextResponse.json(body, { headers: { "cache-control": "no-store" } });
  if (setCookie) res.headers.append("set-cookie", setCookie);
  return res;
}
