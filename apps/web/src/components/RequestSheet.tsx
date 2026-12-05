"use client";
import { singerDisplay } from "@tdj/core";
import { useEffect, useMemo, useState } from "react";
import { t as tx } from "@/lib/i18n";
import { creditName } from "@/lib/orchestraName";
import {
  placeSub,
  type RequestAnswerWire,
  type RequestRhythm,
  requestCall,
  requestLabel,
  requestWhy,
  useRequest,
} from "@/lib/request";
import { commitEdit } from "@/lib/spot";
import { yearSpan } from "@/lib/year";
import { Group, RhythmTile, Row, SegmentedRow } from "./Form";
import { Sheet } from "./Sheet";
import { rhythmWord } from "./ui/TandaTypeBadge";

interface Orchestra {
  id: string;
  name: string;
  count: number;
  tier?: number;
  aliases?: string[];
}

/** the orchestras a dancer can ask for (/api/meta's list: twelve recordings and more), fetched once per page */
let list: Promise<Orchestra[]> | null = null;
const orchestras = () => {
  list ??= fetch("/api/meta")
    .then((r) => r.json())
    .then((j: { orchestras?: Orchestra[] }) => j.orchestras ?? [])
    .catch(() => {
      list = null;
      return [];
    });
  return list;
};

/** accent- and case-blind ("darienzo" finds Juan D'Arienzo) */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .toLowerCase();

/**
 * 2026-12 — "A dancer's request" (lib/request.ts): one sheet for Compose and the Booth, mounted in the layout. The DJ
 * types an orchestra, optionally picks the rhythm, and sees up to three places it can play tonight — the tanda it
 * would take the slot of and how it sits on the night's energy — or, when there is none, why (it is already coming,
 * it was taken out of tonight, no slot fits). A tap puts it in, through the rule check, with Undo.
 */
export function RequestSheet() {
  const ask = useRequest((s) => s.ask);
  const close = useRequest((s) => s.close);
  const open = !!ask;
  const [all, setAll] = useState<Orchestra[] | null>(null);
  const [q, setQ] = useState("");
  const [rhythm, setRhythm] = useState<RequestRhythm>("any");
  const [picked, setPicked] = useState<Orchestra | null>(null);
  const [answer, setAnswer] = useState<RequestAnswerWire | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setQ("");
    setRhythm("any");
    setPicked(null);
    setAnswer(null);
    let live = true;
    void orchestras().then((o) => live && setAll(o));
    return () => {
      live = false;
    };
  }, [open]);
  const matches = useMemo(() => {
    const k = fold(q.trim());
    const pool = all ?? [];
    if (!k) return pool.slice(0, 8);
    return pool.filter((o) => [o.name, ...(o.aliases ?? [])].some((x) => fold(x).includes(k))).slice(0, 8);
  }, [all, q]);
  // the places, asked again when the orchestra or the rhythm changes
  useEffect(() => {
    if (!ask || !picked) return;
    const ac = new AbortController();
    setBusy(true);
    setAnswer(null);
    void requestCall(ask.playlist, picked.id, rhythm, ask.from, ac.signal).then((a) => {
      if (ac.signal.aborted) return;
      setAnswer(a ?? { places: [], ahead: [], reason: "no-place" });
      setBusy(false);
    });
    return () => ac.abort();
  }, [ask, picked, rhythm]);
  const RHYTHMS: Array<[RequestRhythm, string]> = [
    ["any", tx("request.any_rhythm")],
    ["tango", rhythmWord("tango")],
    ["vals", rhythmWord("vals")],
    ["milonga", rhythmWord("milonga")],
  ];
  const place = async (i: number) => {
    if (!ask || !picked || !answer) return;
    const x = answer.places[i];
    if (!x) return;
    const { playlist, apply } = ask;
    close();
    await commitEdit({
      before: playlist,
      after: x.playlist,
      label: requestLabel(picked.name, x.index + 1),
      apply,
    });
  };
  return (
    <Sheet open={open} onClose={close} title={tx("request.title")} detents={["large"]} testId="request-sheet">
      <div className="px-4 pb-2">
        <input
          className="field w-full"
          type="search"
          placeholder={tx("request.search")}
          aria-label={tx("request.search")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPicked(null);
            setAnswer(null);
          }}
          data-testid="request-search"
        />
      </div>
      {!picked && (
        <Group
          header={tx("request.orchestras")}
          footer={all === null ? tx("request.loading") : tx("request.footer")}
          data-testid="request-orchestras"
        >
          {matches.map((o) => (
            <Row
              key={o.id}
              label={creditName(o.name)}
              chevron
              onClick={() => setPicked(o)}
              data-testid="request-orchestra"
            />
          ))}
          {all !== null && !matches.length && <Row label={tx("request.no_orchestra")} />}
        </Group>
      )}
      {picked && (
        <>
          <Group>
            <SegmentedRow
              label={creditName(picked.name)}
              value={rhythm}
              items={RHYTHMS}
              onChange={setRhythm}
              tip={tx("request.rhythm_tip")}
            />
          </Group>
          <Group
            header={tx("request.places")}
            footer={
              busy
                ? tx("request.looking")
                : answer && !answer.places.length
                  ? requestWhy(answer, picked.name)
                  : answer?.ahead.length
                    ? requestWhy({ ...answer, reason: undefined }, picked.name)
                    : tx("request.places_footer")
            }
            data-testid="request-places"
          >
            {(answer?.places ?? []).map((x, i) => {
              const nt = x.playlist.tandas[x.index];
              const was = ask?.playlist.tandas[x.index];
              if (!nt) return null;
              return (
                <Row
                  key={x.index}
                  tile={<RhythmTile rhythm={nt.rhythm} />}
                  label={tx("request.place", {
                    n: x.index + 1,
                    what: [singerDisplay(nt.singer) ?? tx("tandaType.instrumental"), yearSpan(nt.yearRange)]
                      .filter(Boolean)
                      .join(" · "),
                  })}
                  sub={placeSub(was, x.energyOff)}
                  chevron
                  onClick={() => void place(i)}
                  data-testid="request-place"
                />
              );
            })}
          </Group>
        </>
      )}
    </Sheet>
  );
}
