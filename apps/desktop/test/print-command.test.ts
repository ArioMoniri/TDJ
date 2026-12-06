import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

/**
 * 2026-12 (function check: "Print / PDF set list is missing") — File → Print Set List… used to print whatever page
 * was open. The menu now hands `export.print` to the page (apps/web/src/components/PrintCommand.tsx), which opens
 * the set list and prints that; the shim covers a page whose listener has not loaded.
 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

function load(path = "/") {
  const calls: string[] = [];
  const assigned: string[] = [];
  let onCommand: ((e: unknown) => void) | undefined;
  const window: Record<string, unknown> = {
    __TAURI_INTERNALS__: {
      invoke: (cmd: string) => {
        calls.push(cmd);
        return Promise.resolve(null);
      },
    },
    fetch: () => Promise.resolve(),
    open: () => null,
    addEventListener: (ev: string, f: (e: unknown) => void) => {
      if (ev === "tdj:command") onCommand = f;
    },
  };
  runInNewContext(read("../ui/bridge-shim.js"), {
    window,
    document: { addEventListener: () => {}, activeElement: null, body: null },
    location: {
      protocol: "tauri:",
      host: "localhost",
      pathname: path,
      assign: (u: string) => assigned.push(u),
    },
    navigator: { platform: "MacIntel" },
    URL,
    Element: class {},
    KeyboardEvent: class {},
    setTimeout: (f: () => void) => f(),
    console,
  });
  return {
    calls,
    assigned,
    print: window.print as () => unknown,
    command: (id: string, defaultPrevented = false) => onCommand?.({ detail: { id }, defaultPrevented }),
  };
}

describe("File → Print Set List…", () => {
  it("is not printed natively from the menu: the page gets the command", () => {
    const lib = read("../src-tauri/src/lib.rs");
    expect(lib).not.toMatch(/"export\.print"\s*=>/);
    expect(read("../src-tauri/src/menu.rs")).toContain('"export.print"');
  });

  it("opens the set list and its print dialog when the page did not handle the command", () => {
    const s = load("/booth");
    s.command("export.print");
    expect(s.assigned).toEqual(["/print?go=1"]);
    // the page's own listener handled it: the shim stays out
    const handled = load("/booth");
    handled.command("export.print", true);
    expect(handled.assigned).toEqual([]);
  });

  it("the page's window.print is the native print command", () => {
    const s = load("/print");
    s.print();
    expect(s.calls).toEqual(["print_page"]);
  });

  it("iPhone and iPad are told where printing is, not promised a later build", () => {
    const rs = read("../src-tauri/src/commands.rs");
    const msg = /pub const PRINT_ON_MOBILE: &str =\s*"([^"]+)"/.exec(rs)?.[1] ?? "";
    expect(msg).toContain("Print / Save as PDF");
    expect(rs).not.toMatch(/next build/i);
  });
});
