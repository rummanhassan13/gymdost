import icon from "@/components/landing/img/app-icon-512.png";
import poster from "@/components/landing/img/tour-film-poster.webp";
import { COMPANY } from "@/lib/company";
import { FAQ } from "@/lib/faq";
import { FILM } from "@/lib/film";
import { FEATURES, PAGES, type PublicPage } from "@/lib/seo";
import { absolute } from "@/lib/site";
import { SOCIAL } from "@/lib/social";

const id = (name: string) => absolute("/") + `/#${name}`;
const ORGANIZATION = {
  "@type": "Organization", "@id": id("organization"), name: "Nafaro", url: absolute("/"), email: COMPANY.email,
  description: "Nafaro makes AI-powered gym management software for gyms in Pakistan.",
  logo: { "@type": "ImageObject", url: absolute(icon.src), width: icon.width, height: icon.height },
  areaServed: { "@type": "Country", name: "Pakistan" },
  contactPoint: { "@type": "ContactPoint", contactType: "sales", email: COMPANY.email, areaServed: "PK", availableLanguage: ["en", "ur"] },
  sameAs: SOCIAL.map((s) => s.url),
};
const WEBSITE = { "@type": "WebSite", "@id": id("website"), name: "Nafaro", url: absolute("/"), inLanguage: "en", publisher: { "@id": id("organization") } };

/* No ratings or reviews: there are none yet. No prices either, because they are a draft until launch; add `offers` when they are final. */
const HOME = [
  {
    "@type": "SoftwareApplication", "@id": id("software"), name: "Nafaro", url: absolute("/"), description: PAGES.home.description,
    applicationCategory: "BusinessApplication", applicationSubCategory: "Gym management software", operatingSystem: "Web", inLanguage: "en",
    featureList: FEATURES, image: absolute(PAGES.home.share.src), audience: { "@type": "BusinessAudience", audienceType: "Gym owners in Pakistan" }, publisher: { "@id": id("organization") },
  },
  { "@type": "FAQPage", "@id": id("questions"), mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  {
    "@type": "VideoObject", "@id": id("film"), name: FILM.name, description: FILM.about, thumbnailUrl: absolute(poster.src), contentUrl: absolute(FILM.file),
    uploadDate: `${FILM.uploaded}T00:00:00+05:00`, duration: `PT${FILM.seconds}S`, inLanguage: "ur", transcript: FILM.says, publisher: { "@id": id("organization") },
  },
];

/** Facts about the page in the form search engines and AI assistants read. Everything in it is also on the page itself. */
export function JsonLd({ page }: { page: PublicPage }) {
  const p = PAGES[page], url = absolute(p.path);
  const graph = [
    ORGANIZATION, WEBSITE,
    { "@type": "WebPage", "@id": `${url}${page === "home" ? "/" : ""}#page`, url, name: p.title, description: p.description, inLanguage: "en", dateModified: p.changed, isPartOf: { "@id": id("website") }, about: { "@id": id("organization") } },
    ...(page === "home" ? HOME : [{ "@type": "BreadcrumbList", itemListElement: [PAGES.home, p].map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, item: absolute(x.path) })) }]),
  ];
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c") }} />;
}
