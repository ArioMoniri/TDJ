import type { Page } from "@playwright/test";

/**
 * 2026-12 (the DJ walkthrough, item 34) — the size a finger really gets. A control may be drawn smaller than 44 px
 * (a 31 px switch, a 28 px chip): its hit area is then a transparent `::before` / `::after` laid over and around it
 * (globals.css `.switch::after`, `.hit-44`), or the `<label>` that wraps it. `smallTargets` measures that area, not
 * the drawn box, for every visible, enabled control of the page and returns the ones under 44 px either way.
 */
export interface SmallTarget {
  what: string;
  w: number;
  h: number;
}

/**
 * The allow-list: inline text links only. A link inside a sentence is as high as its line (WCAG 2.5.8's inline
 * exception); everything else on a page is a control and gets 44 px.
 */
export const INLINE_LINKS = [
  // a link in running text: a paragraph, a group's footnote
  "p a[href]",
  ".section-foot a[href]",
  // marked in the markup as part of a sentence
  "[data-inline-link]",
] as const;

export async function smallTargets(
  page: Page,
  opts: { allow?: readonly string[]; min?: number; scope?: string } = {},
): Promise<SmallTarget[]> {
  const allow = [...INLINE_LINKS, ...(opts.allow ?? [])];
  return page.evaluate(
    ({ allow, min, scope }) => {
      const CONTROL =
        'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="switch"], [role="tab"], [role="checkbox"], [role="radio"], [role="slider"], [role="menuitem"], [role="option"], [role="link"]';
      const px = (v: string) => (v.endsWith("px") ? Number.parseFloat(v) : Number.NaN);
      type Box = { left: number; top: number; right: number; bottom: number };
      /** the element's box, grown by an absolutely placed pseudo-element with negative insets */
      const hit = (el: Element): Box => {
        const r = el.getBoundingClientRect();
        let { left, top, right, bottom } = r;
        const cs = getComputedStyle(el);
        if (cs.position !== "static")
          for (const pseudo of ["::before", "::after"]) {
            const p = getComputedStyle(el, pseudo);
            if (p.content === "none" || p.position !== "absolute" || p.pointerEvents === "none") continue;
            const l = px(p.left);
            const t = px(p.top);
            const rr = px(p.right);
            const b = px(p.bottom);
            if ([l, t, rr, b].some(Number.isNaN)) continue;
            left = Math.min(left, r.left + (px(cs.borderLeftWidth) || 0) + l);
            top = Math.min(top, r.top + (px(cs.borderTopWidth) || 0) + t);
            right = Math.max(right, r.right - (px(cs.borderRightWidth) || 0) - rr);
            bottom = Math.max(bottom, r.bottom - (px(cs.borderBottomWidth) || 0) - b);
          }
        return { left, top, right, bottom };
      };
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        for (let p: Element | null = el; p; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (s.display === "none" || s.visibility === "hidden") return false;
          if (p !== el && Number.parseFloat(s.opacity) === 0) return false;
          if (p.hasAttribute("inert") || p.getAttribute("aria-hidden") === "true") return false;
        }
        return getComputedStyle(el).pointerEvents !== "none";
      };
      const out: Array<{ what: string; w: number; h: number }> = [];
      const root = (scope ? document.querySelector(scope) : document.body) ?? document.body;
      for (const el of root.querySelectorAll<HTMLElement>(CONTROL)) {
        if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") continue;
        if (el.tabIndex < 0 && !el.matches("input, select, textarea")) continue;
        if (el.classList.contains("sr-only") || el.closest(".sr-only")) continue;
        if (!visible(el)) continue;
        if (allow.some((sel) => el.matches(sel))) continue;
        let b = hit(el);
        // a field inside (or named by) its label: a tap anywhere on the label reaches it
        const outer =
          el.closest("label") ??
          (el.matches("input, select, textarea") && el.id
            ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
            : null);
        if (outer && visible(outer)) {
          const o = hit(outer);
          b = {
            left: Math.min(b.left, o.left),
            top: Math.min(b.top, o.top),
            right: Math.max(b.right, o.right),
            bottom: Math.max(b.bottom, o.bottom),
          };
        }
        const w = Math.round((b.right - b.left) * 10) / 10;
        const h = Math.round((b.bottom - b.top) * 10) / 10;
        if (w >= min - 0.5 && h >= min - 0.5) continue;
        const name =
          el.getAttribute("data-testid") ||
          el.id ||
          el.getAttribute("aria-label") ||
          el.textContent?.trim().slice(0, 32) ||
          "";
        out.push({
          what: `${el.tagName.toLowerCase()}.${el.className.toString().split(" ")[0]} "${name}"`,
          w,
          h,
        });
      }
      return out;
    },
    { allow, min: opts.min ?? 44, scope: opts.scope ?? "" },
  );
}

/**
 * Text that ends in a silent cut: a box that clips one line of its own text (`overflow: hidden`, `nowrap`), is
 * narrower than that text, and is not a FitText (which slides to its end on hover, on focus or, on a touch screen,
 * by itself). Returns each cut with how much room it has.
 */
export async function cutText(page: Page, scope = "body", allow: readonly string[] = []): Promise<string[]> {
  return page.evaluate(
    ({ scope, allow }) => {
      const out: string[] = [];
      const root = document.querySelector(scope);
      if (!root) return out;
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue;
        // the nearest box that clips this text
        let clip: HTMLElement | null = null;
        let hidden = false;
        for (let el = n.parentElement; el && el !== document.body; el = el.parentElement) {
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden" || el.classList.contains("sr-only")) {
            hidden = true;
            break;
          }
          if (!clip && s.overflowX !== "visible" && s.display !== "inline") clip = el;
        }
        if (hidden || !clip || seen.has(clip)) continue;
        seen.add(clip);
        const cs = getComputedStyle(clip);
        // it scrolls, or it wraps (a multi-line clamp is cut by height, on purpose)
        if (cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.whiteSpace !== "nowrap") continue;
        if (clip.closest(".fit, .marquee")) continue;
        if (allow.some((sel) => clip?.closest(sel))) continue;
        const r = clip.getBoundingClientRect();
        // (a 1 px box is text kept for screen readers only, not a label that was cut)
        if (r.width < 2 || r.height < 2 || clip.clientWidth < 2) continue;
        if (clip.scrollWidth - clip.clientWidth <= 2) continue;
        out.push(
          `${clip.tagName.toLowerCase()}.${clip.className.toString().split(" ").slice(0, 3).join(".")} "${clip.textContent?.trim().slice(0, 48)}" (${clip.scrollWidth} in ${clip.clientWidth})`,
        );
      }
      return out;
    },
    { scope, allow },
  );
}
