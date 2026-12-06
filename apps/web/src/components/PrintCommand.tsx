"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { printHref } from "@/lib/printNight";

/**
 * 2026-12 — the Mac app's File → Print Set List… (`export.print`, apps/desktop/src-tauri/src/menu.rs) on every
 * page, mounted once in the layout: it opens the set list (app/print) and its print dialog. It used to print
 * whatever page was open (the Compose screen, dark, with the sidebar). On the print page it prints straight away.
 */
export function PrintCommand() {
  const router = useRouter();
  useEffect(() => {
    const onCommand = (e: Event) => {
      if ((e as CustomEvent<{ id?: string }>).detail?.id !== "export.print") return;
      e.preventDefault();
      if (location.pathname.replace(/\/+$/, "") === "/print") window.print();
      else router.push(printHref({ go: true }));
    };
    window.addEventListener("tdj:command", onCommand);
    return () => window.removeEventListener("tdj:command", onCommand);
  }, [router]);
  return null;
}
