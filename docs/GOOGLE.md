# Google: counting visitors and being found

| Tool | What it does | What is already in the code |
| --- | --- | --- |
| Tag Manager (`GTM-NGTKF4JQ`) | Loads the counting code | Google's tag on the website's pages: `src/components/GoogleTag.tsx` |
| Analytics | Shows visitors, pages, ads and demo requests | A `generate_lead` signal after every "Book a demo" request |
| Search Console | Puts the site into Google's search and shows what people searched for | `/sitemap.xml`, `/robots.txt`, titles and descriptions |

**The tag works only on nafaro.app.** On Hostinger's temporary address, in tests and on your own computer it isn't in the page, so trial visits are never counted. It is switched on by building with `APP_URL=https://nafaro.app`. No other setting is needed.

## Can be done before the launch

### Analytics

1. On [analytics.google.com](https://analytics.google.com) make a property called Nafaro: time zone Pakistan, currency Pakistani rupee.
2. Choose **Web**, enter `nafaro.app` and create the stream. Copy its **Measurement ID**, which starts with `G-`.

### Tag Manager: connect Analytics

3. On [tagmanager.google.com](https://tagmanager.google.com) open the container `GTM-NGTKF4JQ`. **Tags → New → Tag Configuration → Google Analytics**, and paste the `G-` ID. If you are offered several kinds, take the one that asks only for a Tag ID (it may be called **Google Tag**).
4. Under **Triggering** choose **Initialization - All Pages**, and **Save**.

### Tag Manager: count demo requests

5. **Tags → New → Tag Configuration → Google Analytics → Google Analytics: GA4 Event**. Measurement ID: the same `G-` ID. Event name: `generate_lead`.
6. Under **Triggering** press **+**, choose **Custom Event**, enter the event name `generate_lead`, and **Save** both.
7. Press **Submit**, then **Publish**. **Until it is published nothing is counted.**

### Search Console: prove the domain is yours

8. On [search.google.com/search-console](https://search.google.com/search-console) press **Add property**, choose **Domain** and enter `nafaro.app`. Copy the text it gives, which starts with `google-site-verification=`.
9. Where the domain's DNS is managed (at Hostinger: **Domains → nafaro.app → DNS**) add a record: type **TXT**, name **@**, value the copied text. Leave the other records alone.
10. After a few minutes press **Verify**. Leave the record there for good.

This way needs nothing in the code, and it covers `www` and every page at once.

## After nafaro.app is online

11. Search Console → **Sitemaps**: send `https://nafaro.app/sitemap.xml`. Then paste `https://nafaro.app` into the bar at the top and press **Request indexing**.
12. Open nafaro.app on your phone and look at Analytics → **Reports → Realtime**. You should see yourself within a minute or so. A browser that blocks ads also blocks this.
13. Send one demo request. When `generate_lead` shows in Analytics under **Admin → Events**, mark it as a **key event**. That can take a day.

## Rules for the code

- The tag is on the website's pages only (`TAG_PAGES` in `src/lib/google.ts`), never on the dashboard, sign-in, `/admin`, members' fee pages or the entrance page. Their addresses and texts would tell Google about gyms and members, and their security rules don't let Google in either.
- The tag stays in the browser until a page is loaded again. So a link between the website and the rest of Nafaro is a plain `<a>`, not Next's `<Link>`.
- Nothing a visitor types goes into `dataLayer`. Don't switch on "user-provided data" in Analytics or Tag Manager: the privacy policy says it isn't collected.
- The security rules allow what Google lists for Analytics **without** ad features. Google Ads or Meta tags, and Tag Manager's Preview window in full, need more addresses in `GOOGLE_MAY`, and ad tags need new words in the privacy policy.
