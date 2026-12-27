import { create } from "zustand";

/**
 * Whether the full-screen Now Playing is up, and the preview's volume. Opening or closing it never touches the
 * player store (lib/player.ts): the song keeps playing exactly where it was.
 */
export const useNowPlayingUi = create<{
  open: boolean;
  volume: number;
  setOpen: (open: boolean) => void;
  setVolume: (v: number) => void;
}>()((set) => ({
  open: false,
  volume: 1,
  setOpen: (open) => set({ open }),
  setVolume: (volume) => set({ volume: Math.min(1, Math.max(0, volume)) }),
}));
