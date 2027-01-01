/**
 * Whether a mouse pointerover may start a hover hint. A touch screen emulates a mouse after a tap, and when the
 * layout moves under that still pointer (a sheet closing) Chromium sends it a pointerover long after the tap: on a
 * device without hover, a hint needs a mouse that really moved since the last touch (an iPad trackpad does).
 */
export function hoverHintAllowed(s: {
  canHover: boolean;
  width: number;
  sinceTouchMs: number;
  mouseMovedSinceTouch: boolean;
  touchSeen: boolean;
}): boolean {
  if (s.sinceTouchMs < 1000) return false;
  if (!s.canHover && s.width < 600) return false;
  if ((!s.canHover || s.touchSeen) && !s.mouseMovedSinceTouch) return false;
  return true;
}
