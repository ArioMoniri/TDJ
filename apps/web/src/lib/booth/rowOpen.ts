/**
 * The row's number (or Now's "Song info") opens the song sheet, and nothing else: before the night it used to put the
 * playhead on the row too, so closing the sheet with Cancel / Esc left the start position on that row (a cortina,
 * on iPad) and tanda 1 never played. Starting somewhere else is the sheet's own "Start the night here".
 */
export function openSongSheet(_b: { started: boolean }, i: number, show: (i: number) => void): void {
  show(i);
}
