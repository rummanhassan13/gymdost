"use client";
/** Leaving the private part of the site: nothing of it may stay in view, not while the next page loads and not after Back. */
let left = false;
export const hasLeft = () => left;
export const cover = () => { document.documentElement.style.visibility = "hidden"; };
export const uncover = () => { document.documentElement.style.visibility = ""; };

/** Hides the screen at once and goes to `to`, which takes this page's place in the history. */
export function leave(to: string) {
  if (left) return;
  left = true;
  cover();
  location.replace(to);
}
