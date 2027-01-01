/**
 * Sync codes (docs/SYNC.md). A code is the only secret of a sync space: every device that knows it derives the same
 * space id and the same encryption key from it (crypto.ts), so whoever runs the server never sees the code or the
 * data. It reads `tango-k7m2-9qxr-…`: 26 random Crockford base32 characters (130 bits) and 2 check characters, in
 * groups of four. The alphabet has no i, l, o or u, and the reader forgives them (i/l → 1, o → 0), case, spaces and
 * dashes, so a code typed from a phone screen still works. It is language-neutral on purpose: no English words on
 * a Turkish screen.
 */
export const CODE_PREFIX = "tango";
/** Crockford base32, lowercase */
export const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
/** random characters (5 bits each: 130 bits) */
export const DATA_CHARS = 26;
const CHECK_CHARS = 2;
const GROUP = 4;

const charValue = (c: string) => ALPHABET.indexOf(c);

/** two check characters: weighted sums mod 31 (a prime above the length), so any single typo or swap is caught */
function check(data: string): string {
  let a = 0;
  let b = 0;
  for (let i = 0; i < data.length; i++) {
    const v = charValue(data[i]!);
    a = (a + v * (i + 1)) % 31;
    b = (b + v * (i + 1) * (i + 1)) % 31;
  }
  return ALPHABET[a]! + ALPHABET[b]!;
}

/** `tango-` and the 28 characters in groups of four */
export function formatCode(canonical: string): string {
  const full = canonical + check(canonical);
  const groups = full.match(new RegExp(`.{1,${GROUP}}`, "g")) ?? [];
  return [CODE_PREFIX, ...groups].join("-");
}

/** A new code from the system's random source. */
export function newCode(random: (n: number) => Uint8Array = randomBytes): string {
  const bytes = random(DATA_CHARS);
  let s = "";
  // 256 is a multiple of 32: the low five bits of a uniform byte are uniform
  for (const b of bytes) s += ALPHABET[b & 31];
  return formatCode(s);
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/**
 * The code's 26 random characters, from anything a person may paste: the code as shown, without dashes, in capitals,
 * or a link that carries it (`tdj://sync#tango-…`, `…/settings#sync=tango-…`). Null when it is not a valid code (a
 * wrong length or a typo the check characters catch).
 */
export function parseCode(input: string): string | null {
  if (typeof input !== "string") return null;
  let s = input.trim().toLowerCase();
  const hash = s.lastIndexOf("#");
  if (hash >= 0) s = s.slice(hash + 1);
  s = s.replace(/^sync=/, "");
  s = s.replace(new RegExp(`^${CODE_PREFIX}`), "");
  s = s
    .replace(/[\s\-_.]/g, "")
    .replace(/[il]/g, "1")
    .replace(/o/g, "0");
  if (s.length !== DATA_CHARS + CHECK_CHARS) return null;
  if ([...s].some((c) => charValue(c) < 0)) return null;
  const data = s.slice(0, DATA_CHARS);
  return check(data) === s.slice(DATA_CHARS) ? data : null;
}

/** The code as it is shown, from any accepted spelling (null when invalid). */
export function normalizeCode(input: string): string | null {
  const c = parseCode(input);
  return c ? formatCode(c) : null;
}

/** What the QR code holds: the app's link (the camera on an iPhone or iPad opens T-DJ on it). */
export function codeLink(code: string): string {
  return `tdj://sync#${normalizeCode(code) ?? code}`;
}

/**
 * The same code as a web address: `https://<a T-DJ site>/settings#sync=<code>` (a phone's camera opens it in the
 * browser; no app needed). The code is in the fragment, which a browser never sends to a server; it must never be
 * moved into the path or the query.
 */
export function webLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/settings#sync=${normalizeCode(code) ?? code}`;
}

/** the code a link's fragment carries (`#sync=…`, alone or among other `&` parts), or null */
export function codeFromHash(hash: string): string | null {
  const m = /(?:^#?|&)sync=([^&]+)/.exec(hash);
  if (!m) return null;
  try {
    return normalizeCode(decodeURIComponent(m[1]!));
  } catch {
    return null;
  }
}

/** only the characters of a code as typed so far: no link, prefix or separators, look-alikes mapped */
function typedChars(input: string): string {
  let s = input.trim().toLowerCase();
  const hash = s.lastIndexOf("#");
  if (hash >= 0) s = s.slice(hash + 1);
  s = s.replace(/^sync=/, "").replace(/[\s\-_.]/g, "");
  if (s.startsWith(CODE_PREFIX)) s = s.slice(CODE_PREFIX.length);
  // a prefix still being typed ("t", "tan"…) is not part of the code
  else if (CODE_PREFIX.startsWith(s)) return "";
  return s.replace(/[il]/g, "1").replace(/o/g, "0");
}

export type CodeProblem = "empty" | "short" | "long" | "chars" | "typo";

/**
 * Why what was typed is not a code yet (null: it is one). `short` carries how many characters are still missing, so
 * the field can say "4 more characters" instead of "wrong".
 */
export function codeProblem(input: string): { problem: CodeProblem; missing?: number } | null {
  if (parseCode(input)) return null;
  const s = typedChars(input);
  const total = DATA_CHARS + CHECK_CHARS;
  if (!s) return { problem: "empty" };
  if ([...s].some((c) => charValue(c) < 0)) return { problem: "chars" };
  if (s.length < total) return { problem: "short", missing: total - s.length };
  if (s.length > total) return { problem: "long" };
  return { problem: "typo" };
}

/**
 * What the field shows while a code is typed or pasted: lower case, `tango-` and groups of four, look-alikes
 * mapped; a pasted link becomes its code. Text with characters that are in no code is left as typed (the field then
 * says so): nothing is dropped silently.
 */
export function formatTyping(input: string): string {
  const whole = normalizeCode(input);
  if (whole) return whole;
  const s = typedChars(input);
  if (!s)
    return input
      .trim()
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .slice(0, CODE_PREFIX.length);
  if ([...s].some((c) => charValue(c) < 0)) return input;
  const groups = s.match(new RegExp(`.{1,${GROUP}}`, "g")) ?? [];
  return [CODE_PREFIX, ...groups].join("-");
}

/**
 * DJ round 5: the join field. `tango-` is fixed text beside it, so the field holds only the code's body; what is
 * typed there is always the body (a first "t" is a code character, never the prefix being typed). A pasted whole
 * code, or a link, still reads as itself.
 */
export function fromJoinField(typed: string): string {
  const s = typed.trim().toLowerCase();
  if (!s) return "";
  if (s.includes("#") || s.replace(/[\s\-_.]/g, "").startsWith(CODE_PREFIX)) return formatTyping(typed);
  return formatTyping(`${CODE_PREFIX}-${typed}`);
}
/** what the field shows: the code without its fixed `tango-` */
export function joinFieldValue(code: string): string {
  return code.startsWith(`${CODE_PREFIX}-`)
    ? code.slice(CODE_PREFIX.length + 1)
    : code === CODE_PREFIX
      ? ""
      : code;
}
/** Join is on only for a code that reads (length and check characters) */
export const canJoin = (code: string): boolean => parseCode(code) !== null;
