"use client";
import { useEffect } from "react";
import { useAppBoot } from "@/lib/app/boot";
import { syncFeaturedNight } from "@/lib/featuredSync";
import { useStore } from "@/lib/store";

/** Loads the user's database (IndexedDB or server; the on-device database in the apps) once per page load. */
export function Boot() {
  const boot = useStore((s) => s.bootOverrides);
  useAppBoot();
  useEffect(() => {
    boot();
    // the owner's devices only (lib/contrib/owner.ts): catalogue edits go to the shared repo data as contributions;
    // every other device never loads the module
    try {
      if (localStorage.getItem("tdj-owner-v1"))
        void import("@/lib/contrib/owner").then((m) => m.startOwnerSync());
    } catch {}
    // docs/SYNC.md: a device that joined a sync space syncs on every page; others never load the module
    try {
      if (localStorage.getItem("tdj-sync-v1")) void import("@/lib/sync/client").then((m) => m.startSync());
    } catch {}
  }, [boot]);
  // an older copy of the featured night in this browser follows the shipped version (after the store hydrates)
  useEffect(() => {
    const run = () => void syncFeaturedNight();
    if (useStore.persist.hasHydrated()) run();
    else return useStore.persist.onFinishHydration(run);
  }, []);
  // 2027-01 (r6a): large text (a root font size of 24 px or more: 150 % and up) marks the root, so rows that share a
  // line at the default size stack and labels wrap by words (app/text-reflow.css); measured again on any resize
  useEffect(() => {
    const root = document.documentElement;
    const check = () => {
      const large = parseFloat(getComputedStyle(root).fontSize) >= 24;
      if (large === root.hasAttribute("data-text-large")) return;
      root.toggleAttribute("data-text-large", large);
      // words never break mid-word at large text: `overflow-wrap: anywhere` and `break-all` let a flex column shrink
      // to a letter's width ("Bandone / ón", "Featured" in 78 px), so while the text is large a word is the narrowest a
      // column gets (a word longer than the whole line still wraps as a last resort); codes and logs keep breaking
      // anywhere. Added only then: a rule over every element costs every style pass, the default size pays nothing.
      let words = document.getElementById("tdj-text-large-words");
      if (large && !words) {
        words = document.createElement("style");
        words.id = "tdj-text-large-words";
        words.textContent =
          "html[data-text-large] body *:not(code, pre, kbd, samp, .font-mono, .font-mono *) " +
          "{ overflow-wrap: break-word !important; word-break: normal !important; hyphens: manual !important }";
        document.head.append(words);
      } else if (!large) words?.remove();
    };
    check();
    const t = setTimeout(check, 500);
    // (a resize reads the size once, in the next frame — never a style pass per resize event)
    let raf = 0;
    const onResize = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          check();
        });
    };
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(check);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
