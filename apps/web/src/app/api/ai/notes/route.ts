import { cleanAsk, type NoteAsk } from "@tdj/core";
import { NextResponse } from "next/server";
import { crossOriginResponse, noStore } from "@/lib/server/guard";
import { complete, LlmError, RelayNeeded, relayResponse, resolveAi } from "@/lib/server/llm";
export const dynamic = "force-dynamic";

const SYSTEM = `You read a tango DJ's own notes and extract what they want from future nights. Answer with JSON only: an array of objects {"note": <index of the note>, "kind": "orchestra"|"singer"|"rhythm"|"era"|"energy"|"cortina", "target": <orchestra or singer full name; "vals" or "milonga"; "golden", "1930", "1940" or "1950"; "energy"; "length">, "polarity": 1 or -1, "strength": 1, or 2 for an outright "no", "when": "early" (before midnight) or "late" (after midnight) or omitted}. Only what the notes say; no guesses. Notes may be in English or Turkish. An empty array when nothing applies.`;

/**
 * 2026-12 (core signals.ts) — the AI reading of the DJ's notes, on the DJ's request only (Settings → Learning). The
 * offline parser works alone; this adds structured asks it may miss. The notes go to the DJ's own model for this
 * request only (BYOK, never stored); the answer is checked against the index's names (cleanAsk) before it is kept.
 */
export async function POST(req: Request) {
  const cross = await crossOriginResponse(req);
  if (cross) return cross;
  const body = await req.json().catch(() => ({}));
  const notes: Array<{ at: string; text: string }> = Array.isArray(body.notes)
    ? body.notes
        .filter((n: unknown) => n && typeof (n as { text?: unknown }).text === "string")
        .slice(0, 30)
        .map((n: { at?: unknown; text: string }) => ({
          at: typeof n.at === "string" ? n.at : new Date().toISOString(),
          text: n.text.slice(0, 500),
        }))
    : [];
  if (!notes.length) return noStore(NextResponse.json({ asks: [] }));
  const r = await resolveAi(req, { body });
  if (!r.ok) return noStore(NextResponse.json({ error: r.error }, { status: r.status }));
  try {
    const text = await complete({
      ...r.ai,
      system: SYSTEM,
      user: notes.map((n, i) => `${i}: ${n.text}`).join("\n"),
      maxTokens: 800,
    });
    const json = text.slice(text.indexOf("["), text.lastIndexOf("]") + 1);
    let rows: unknown[] = [];
    try {
      rows = JSON.parse(json || "[]");
    } catch {}
    const asks: NoteAsk[] = [];
    for (const row of Array.isArray(rows) ? rows.slice(0, 40) : []) {
      const i = Number((row as { note?: unknown })?.note);
      const n = notes[Number.isInteger(i) && i >= 0 && i < notes.length ? i : 0]!;
      const a = cleanAsk(row, n.text, n.at);
      if (a) asks.push(a);
    }
    return noStore(NextResponse.json({ asks }));
  } catch (e) {
    if (e instanceof RelayNeeded) return relayResponse(e);
    const status = e instanceof LlmError ? e.status : 502;
    return noStore(
      NextResponse.json({ error: e instanceof Error ? e.message : "Model request failed" }, { status }),
    );
  }
}
