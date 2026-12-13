/** Settings → Booth → Reading size: how much the Booth's timers and the playing title grow. */
export type BoothScale = "l" | "xl" | undefined;
export const boothScaleFactor = (s: BoothScale): number => (s === "xl" ? 1.3 : s === "l" ? 1.15 : 1);
