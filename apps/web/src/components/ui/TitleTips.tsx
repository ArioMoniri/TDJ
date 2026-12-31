"use client";
import "./compose-db.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Box, placeTagEl } from "@/lib/tipPlace";
import { capturing, HIDE_HINTS_EVENT } from "./Tip";

/**
 * 2026-12 (the owner: "hover guide appearing out of frame should be checked for all available components"): an
 * element's `title` shows as the app's own help tag, placed by lib/tipPlace.ts (whole inside the window, below the
 * Mac title strip, flipped above or beside its element when there is no room), never as the system's tooltip, which
 * the Mac app's web view drew under the row and cut at the window's edge. While the mouse rests on it the element's
 * `title` moves to `data-tdj-title` (no second, native tooltip) and comes back when it leaves. Mounted once.
 */
export function TitleTips() {
  const [tip, setTip] = useState<{ text: string; box: Box } | null>(null);
  const tagRef = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    if (tip && tagRef.current) placeTagEl(tagRef.current, tip.box);
  }, [tip]);
  useEffect(() => {
    let el: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const hide = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      setTip(null);
    };
    const restore = () => {
      const t = el?.dataset.tdjTitle;
      if (el && t !== undefined) {
        if (!el.hasAttribute("title")) el.setAttribute("title", t);
        delete el.dataset.tdjTitle;
      }
      el = null;
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const t = (e.target as Element | null)?.closest?.("[title]");
      const next = t instanceof HTMLElement ? t : null;
      if (next === el || (el && next === null && el.contains(e.target as Node))) return;
      hide();
      restore();
      const text = next?.getAttribute("title");
      if (!next || !text || capturing()) return;
      el = next;
      next.dataset.tdjTitle = text;
      next.removeAttribute("title");
      timer = setTimeout(() => {
        if (!el?.isConnected) return;
        const r = el.getBoundingClientRect();
        setTip({ text, box: { left: r.left, top: r.top, width: r.width, height: r.height } });
      }, 450);
    };
    const out = (e: PointerEvent) => {
      if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
      hide();
      restore();
    };
    const off = () => hide();
    document.addEventListener("pointerover", over, true);
    document.addEventListener("pointerout", out, true);
    document.addEventListener("pointerdown", off, true);
    window.addEventListener("scroll", off, true);
    window.addEventListener("keydown", off);
    window.addEventListener("blur", off);
    window.addEventListener(HIDE_HINTS_EVENT, off);
    return () => {
      hide();
      restore();
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("pointerout", out, true);
      document.removeEventListener("pointerdown", off, true);
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("keydown", off);
      window.removeEventListener("blur", off);
      window.removeEventListener(HIDE_HINTS_EVENT, off);
    };
  }, []);
  if (!tip) return null;
  return createPortal(
    <span
      ref={tagRef}
      role="tooltip"
      className="tip-tag text-footnote"
      data-testid="title-tip"
      style={{ left: tip.box.left, top: tip.box.top + tip.box.height + 8 }}
    >
      {tip.text}
    </span>,
    document.body,
  );
}
