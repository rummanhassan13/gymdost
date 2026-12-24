import { LETTER_O, LETTERS } from "../logo-shapes";
import { introLogo, playIntro } from "./intro";

/**
 * The logo animation over the page on a visitor's first visit. It has to be the first thing in the page: the script runs
 * while the rest is still arriving, so there is no flash of the page before it. The page itself is never held back, a tap,
 * a key or a scroll closes the animation, and without JavaScript it never shows. Moving here from another page of the
 * site doesn't start it, because the browser only runs this script when the page is opened.
 */
const SCRIPT = `(${playIntro})(${introLogo},${JSON.stringify({ letters: LETTERS, o: LETTER_O })})`;

export function Intro() {
  return (
    <>
      <div id="nafaro-intro" hidden suppressHydrationWarning className="fixed inset-0 z-50 touch-none overflow-hidden">
        <div data-back="" suppressHydrationWarning className="absolute inset-0 bg-iron" />
        <canvas aria-hidden suppressHydrationWarning className="absolute inset-0 size-full" />
        <button type="button" className="absolute bottom-8 left-1/2 -translate-x-1/2 rounded-[10px] px-4 py-2.5 text-[15px] font-medium text-white/75 hover:text-white">
          Skip
        </button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
