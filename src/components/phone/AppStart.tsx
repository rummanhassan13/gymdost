import { introLogo } from "../landing/intro";
import { LETTER_O, LETTERS } from "../logo-shapes";
import { watchInstall } from "./install-watch";
import { playOpening } from "./opening";

const OPENING = `(${playOpening})(${introLogo},${JSON.stringify({ letters: LETTERS, o: LETTER_O })})`;
const WATCH = `(${watchInstall})()`;

/** Has to run before anything else on the page: catches Chrome's offer to install, so our own button can make it. */
export const InstallWatch = () => <script dangerouslySetInnerHTML={{ __html: WATCH }} />;

/**
 * The first thing in every page of the installed app: charcoal from the first moment, so the phone's own splash runs into
 * the logo animation without a flash, and the animation itself. In a browser tab neither shows.
 */
export function Opening() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: "@media (display-mode:standalone){html:not([data-open]),html:not([data-open]) body{background:#18252b}}" }} />
      <div id="nafaro-opening" hidden aria-hidden suppressHydrationWarning className="fixed inset-0 z-[70] touch-none overflow-hidden">
        <div data-back="" suppressHydrationWarning className="absolute inset-0 bg-iron" />
        <canvas suppressHydrationWarning className="absolute inset-0 size-full" />
      </div>
      <script dangerouslySetInnerHTML={{ __html: OPENING }} />
    </>
  );
}
