/**
 * The first-launch welcome (components/Welcome.tsx): when it may show. Pure, so the rules are tested (welcome.test.ts).
 * Shown once per device, never during a night (Booth live, or a night-time page), never to someone who already has
 * nights, and not in automated browsers unless a spec forces it (localStorage WELCOME_FORCE).
 */
export const WELCOME_SEEN = "tdj-welcome-v1";
export const WELCOME_FORCE = "tdj-welcome-force";

export type WelcomeContext = {
  seen: boolean;
  automated: boolean;
  forced: boolean;
  path: string;
  nightLive: boolean;
  hasHistory: boolean;
};

const NIGHT_PAGES = ["/booth", "/screen", "/print", "/singer", "/callback"];

export function shouldShowWelcome(c: WelcomeContext): boolean {
  if (c.seen || c.nightLive || c.hasHistory) return false;
  if (NIGHT_PAGES.some((p) => c.path === p || c.path.startsWith(`${p}/`))) return false;
  if (c.automated && !c.forced) return false;
  return true;
}
