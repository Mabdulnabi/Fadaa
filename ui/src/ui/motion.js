/* The three motion characters, as settings offer them. These are spring constants, not
 * durations, which is why the panel feels the way it does: a spring that is interrupted
 * half-way carries its velocity into the new target instead of restarting, so reaching for
 * the pager while it is still opening never produces a stutter. */
export const SPRING = {
  smooth: { type: 'spring', stiffness: 290, damping: 24, mass: 0.76 },
  snappy: { type: 'spring', stiffness: 380, damping: 27, mass: 0.68 },
  bouncy: { type: 'spring', stiffness: 260, damping: 19, mass: 0.78 },
};
/* A press is the one place a duration beats a spring: the button has to be back under the
 * finger before it lifts, and a spring's tail is longer than that. */
export const PRESS = { type: 'spring', stiffness: 700, damping: 30, mass: 0.5 };
export const FADE = { duration: 0.16, ease: 'easeOut' };
