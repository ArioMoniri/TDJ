/**
 * The README hero's beats, in seconds (Hero.tsx plays them; apps/web/scripts/media-hero.ts thins the GIF's frames
 * while the camera moves). The page holds, the camera goes in to the laptop, the recording plays, and the opening
 * page is pushed back in: the last frame is the first, so the GIF loops without a jump.
 */
export const HERO_FPS = 30;
export const HERO_W = 1920;
export const HERO_H = 1200;
/** the opening page held still, then the push in */
export const HOLD = 1.2;
export const PUSH_IN = 0.9;
export const INTRO = HOLD + PUSH_IN;
/** the opening page pushed back in, then held */
export const PUSH_OUT = 0.9;
export const OUTRO = PUSH_OUT + 0.3;
