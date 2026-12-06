import { Fragment, type ReactNode } from "react";
import { type MsgKey, t } from "./index";

/**
 * 2026-12 (the DJ walkthrough, item 33) — a sentence with names in it. Orchestras, singers and titles are Spanish
 * whatever the app's language: inside an upper-cased label a Turkish page would otherwise write "CARLOS Dİ SARLİ"
 * (the dotted İ of Turkish capitals). The placeholders listed in `names` are wrapped in `lang="es"`, so
 * `text-transform` capitalises them the Spanish way; the rest of the sentence keeps the page's language.
 */
export function tNames(key: MsgKey, vars: Record<string, unknown>, names: readonly string[]): ReactNode {
  const rest: Record<string, unknown> = { ...vars };
  for (const n of names) delete rest[n];
  // the other placeholders are filled as always; the names are left as `{name}` marks to split on
  const parts = t(key, rest).split(/(\{\w+\})/);
  return parts.map((p, i) => {
    const m = p.match(/^\{(\w+)\}$/);
    if (m && names.includes(m[1]!))
      return (
        // the pieces of one sentence never reorder
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
        <span key={i} lang="es">
          {String(vars[m[1]!] ?? "")}
        </span>
      );
    // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** a name on its own: Spanish capitals inside an upper-cased label */
export const Es = ({ children }: { children: ReactNode }) => <span lang="es">{children}</span>;
