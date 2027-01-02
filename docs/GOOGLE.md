# Google: counting visitors and being found

| Tool | What it does | State |
| --- | --- | --- |
| Tag Manager (`GTM-NGTKF4JQ`) | Loads the counting code | Google's tag is on the website's pages: `src/components/GoogleTag.tsx` |
| Analytics (`G-2CKG4JFZX8`) | Shows visitors, pages, ads and demo requests | Already connected and published inside the container (seen 29 December 2026). Every sent "Book a demo" form counts as `generate_lead` |
| Search Console | Puts the site into Google's search and shows what people searched for | `/sitemap.xml`, `/robots.txt`, titles and descriptions are ready. The steps below are left |

**The tag works only on nafaro.app.** On Hostinger's temporary address, in tests and on your own computer it isn't in the page, so trial visits are never counted. It is switched on by building with `APP_URL=https://nafaro.app`. No other setting is needed.

Nafaro also keeps its own count, which needs nothing from Google: visits, sign-ups and how much gyms use the dashboard are under **Admin → Visits and usage** (`src/server/visits.ts`). It stores daily totals only. The two counts differ, because Google recognises a returning visitor and ad blockers hide some visits from it.

## Search Console: prove the domain is yours (can be done before the launch)

1. On [search.google.com/search-console](https://search.google.com/search-console) press **Add property**, choose **Domain** and enter `nafaro.app`. Copy the text it gives, which starts with `google-site-verification=`.
2. Where the domain's DNS is managed (at Hostinger: **Domains → nafaro.app → DNS**) add a record: type **TXT**, name **@**, value the copied text. Leave the other records alone.
3. After a few minutes press **Verify**. Leave the record there for good.

This way needs nothing in the code, and it covers `www` and every page at once.

## After nafaro.app is online

4. Search Console → **Sitemaps**: send `https://nafaro.app/sitemap.xml`. Then paste `https://nafaro.app` into the bar at the top and press **Request indexing**.
5. Open nafaro.app on your phone and look at Analytics → **Reports → Realtime**. You should see yourself within a minute or so. A browser that blocks ads also blocks this.
6. Send one demo request. When `generate_lead` shows in Analytics under **Admin → Events**, mark it as a **key event**. It can take a day to appear.

Don't add a second Analytics tag, or a tag for `generate_lead`, in Tag Manager: everything would be counted twice.

## Rules for the code

- The tag is on the website's pages only (`TAG_PAGES` in `src/lib/google.ts`), never on the dashboard, sign-in, `/admin`, members' fee pages or the entrance page. Their addresses and texts would tell Google about gyms and members, and their security rules don't let Google in either.
- The tag stays in the browser until a page is loaded again. So a link between the website and the rest of Nafaro is a plain `<a>`, not Next's `<Link>`.
- Nothing a visitor types is ever given to `gtag()` or `dataLayer`. Leave "user-provided data" off in Analytics and Tag Manager: the privacy policy says that what people type isn't sent.
- The security rules allow what Google lists for Analytics **without** ad features. Google Ads or Meta tags, and Tag Manager's Preview window in full, need more addresses in `GOOGLE_MAY`, and ad tags need new words in the privacy policy.
