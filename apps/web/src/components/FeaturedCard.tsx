"use client";
import { ChevronRight, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FEATURED, featuredLabel, loadFeatured } from "@/lib/featured";
import { t as tx } from "@/lib/i18n";
import { FitText } from "./ui/FitText";
import { useTip } from "./ui/Tip";

/** 2026-12: the featured night's label, read from the night itself once it is here (length, tandas, era); the
 * shipped words until then. The owner's songs are never changed, only described. */
export function useFeaturedLabel(): string {
  const f = FEATURED[0];
  const [sub, setSub] = useState<string>(f.sub);
  useEffect(() => {
    let live = true;
    loadFeatured(f.id)
      .then((p) => live && setSub(featuredLabel(p)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [f.id]);
  return sub;
}

/** The built-in night as one row card (a definite width: inside a shrink-to-fit empty state its truncated text
 * used to size it, 8 px past an iPhone's edge, wave 2): a deep link into the composer's result view (`/?featured=<id>`). */
export function FeaturedCard({ className = "" }: { className?: string }) {
  const f = FEATURED[0];
  const t = useTip<HTMLAnchorElement>(tx("featuredCard.open_a_night_a_dj_built"));
  const sub = useFeaturedLabel();
  return (
    <Link
      {...t.props}
      href={`/?featured=${f.id}`}
      className={`cell cell-tap group-inset w-[min(420px,calc(100vw-2rem))] max-w-full text-left ${className}`}
      data-leading="tile"
      data-testid="featured-card"
      // A link is draggable by default: a pointer drag that starts on the player above it (the dock's grip) would
      // otherwise become a native link drag and cancel the gesture.
      draggable={false}
    >
      {t.tag}
      <span className="tile" style={{ background: "var(--system-gold)" }} aria-hidden>
        <Star size={16} strokeWidth={2} fill="currentColor" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{f.title}</span>
        {/* one line like its siblings' subtitles; a label longer than the row slides to its end (FitText) */}
        <span className="text-footnote block text-[var(--label-2)]" data-testid="featured-card-sub">
          <FitText text={sub} />
        </span>
      </span>
      <span className="sr-only">{tx("featuredCard.open")}</span>
      <ChevronRight size={16} strokeWidth={2.5} className="cell-chevron" aria-hidden />
    </Link>
  );
}
