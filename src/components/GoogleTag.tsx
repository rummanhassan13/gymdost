import { GOOGLE_TAG, googleTagOn } from "@/lib/google";

/** The code Google gave for the container, word for word. Part of SitePage, so it is on the website's pages and nowhere else. */
const START = `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`;

export function GoogleTag() {
  if (!googleTagOn()) return null;
  return (
    <>
      <script async src={`https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG}`} />
      <script dangerouslySetInnerHTML={{ __html: START }} />
    </>
  );
}
