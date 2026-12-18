// When a press on a button or a row counts. Pure, so the rule can be tested without a screen.
//
// A tap that is meant lands and lifts on the same thing, in one place, and briefly. Everything else
// is something else: a finger that slid off a button, a thumb resting on the edge while the
// machine is held, a list being scrolled. Those must do nothing, so a press is acted on only when
// it is lifted, and only when all three hold.

/** How far a finger may drift between landing and lifting and still be a tap, in CSS px. */
export const TAP_SLOP_PX = 10

/**
 * The longest a finger may rest before lifting and still be a tap. A thumb resting on a button
 * while the tablet is held, then lifted, is not a press. A mouse button is held as long as it is
 * held, so the limit applies to touch and pen only.
 */
export const LONGEST_TAP_MS = 800

export interface PressPoint {
  x: number
  y: number
  /** Milliseconds, from the same clock at both ends (`event.timeStamp`). */
  t: number
}

export function isDeliberatePress(
  down: PressPoint,
  up: PressPoint,
  options: { touch: boolean; sameTarget: boolean }
): boolean {
  if (!options.sameTarget) return false
  if (Math.hypot(up.x - down.x, up.y - down.y) > TAP_SLOP_PX) return false
  return !options.touch || up.t - down.t <= LONGEST_TAP_MS
}
