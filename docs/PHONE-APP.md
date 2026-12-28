# The phone app

The app is the dashboard itself, put on the phone's home screen as a "web app". There is no app store, and an update is there the next time somebody opens it. Read on 28 December 2026; phones change, so check again when steps stop matching.

## What a gym owner taps

First open **`https://your-address/get-app`** on the phone. From a computer: sign in, then **Get the phone app** at the bottom of the side menu, and scan the code with the phone's camera. The dashboard on a phone also offers it by itself, on Today and under More. Each place shows only the steps for the phone in your hand.

| Phone and browser | Taps |
| --- | --- |
| Android, Chrome | **Install the app** on our page, then **Install** in Chrome's own question. No question? Three dots at the top right → **Add to home screen** → **Install** |
| Samsung phone, Samsung's browser | The button on our page where it appears. Otherwise menu at the bottom right → **Add page to** → **Home screen** → **Add** |
| Android, Firefox | Three dots → **Add app to Home screen** (or **Install**). Chrome gives the better app |
| iPhone on iOS 27, Safari | Small button at the left end of the address bar → **Share** → **Add to Home Screen** → leave **Open as Web App** on → **Add** |
| iPhone on iOS 26, Safari | Three dots at the right end of the address bar → **Share** → **Add to Home Screen** → leave **Open as Web App** on → **Add** |
| Older iPhone, Safari | **Share** at the bottom → **Add to Home Screen** → **Add** |
| iPhone, Chrome | **Share** at the right end of the address bar → **Add to Home Screen** → **Add** |
| iPad | **Share** at the top → the same |
| Inside Instagram, Facebook and other apps | Not possible there. Three dots → **Open in external browser**, then as above |

**Add to Home Screen** is missing on an iPhone? At the bottom of that list tap **Edit Actions** and add it.

On an iPhone the app may ask to sign in once more after it was added. After signing in inside the app it stays signed in, up to a year, as long as it is opened at least once in 60 days (`src/server/auth.ts`).

## The facts behind it

**Android**
- Chrome offers to install when the site is on https, has a manifest with a name, icons of 192 and 512 px, `start_url` and `display`, the person has tapped the page once and looked at it for 30 seconds, and it isn't installed yet ([web.dev](https://web.dev/articles/install-criteria)). So the button can take half a minute to appear; until then we show the steps.
- A service worker is not required to be installable ([MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_Installable), 10 December 2026). An older Chrome article says that Chrome's own prompt still wanted one with a fetch handler ([Chrome](https://developer.chrome.com/blog/update-install-criteria)). Ours has one, so both are met.
- `beforeinstallprompt` works, but MDN now calls it the older way, beside `navigator.install()` and `<install>`. We found no list of browsers that have those yet.
- Chrome's bigger install window shows pictures: JPEG or PNG, 320 to 3840 px, long side at most 2.3 times the short one, all of one kind with the same shape, up to 8 ([web.dev](https://web.dev/articles/web-apps/richer-install-ui)). `narrow` ones are for phones. We have none yet: the pictures on the website show the dashboard from before the phone app.
- Only Chrome on phones with Google's services, and Samsung's browser on Samsung phones, make a real app of it. Others make a shortcut with the browser's little badge (MDN, same page).
- Holding the icon shows at most 3 shortcuts ([web.dev](https://web.dev/learn/pwa/enhancements)).
- Chrome's menu words: [Chrome](https://developer.chrome.com/blog/how_chrome_helps_users_install_the_apps_they_value). A page can ask whether its own app is installed, in Chrome 84 and later on Android ([Chrome](https://developer.chrome.com/docs/capabilities/get-installed-related-apps)).
- Not confirmed by the maker: Samsung's menu words come from [Tom's Guide](https://www.tomsguide.com/phones/you-can-add-a-website-shortcut-to-your-android-home-screen-heres-how) (22 May 2025), Firefox's from a question on its [help forum](https://support.mozilla.org/eu/questions/1528296) (August 2025). A developer reports that Samsung's browser 27 no longer hands pages the offer to install ([forum](https://forum.developer.samsung.com/t/in-android-samsung-internet-browser-of-version-27-x-not-fired-befo/38806)), so there the steps matter.

**iPhone and iPad**
- A page can't ask to be installed. The steps are in [Apple's guide](https://support.apple.com/guide/iphone/iphea86e5236/ios) (iOS 27). Where the small menu sits: [Cult of Mac](https://www.cultofmac.com/news/safari-features-ios-27). iOS 26: [MacRumors](https://www.macrumors.com/how-to/save-safari-bookmark-web-app-iphone-home-screen/). Chrome on an iPhone: [Google](https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DiOS). Other browsers can since iOS 16.4 (MDN).
- Since iOS 26 every site added to the home screen opens as an app unless **Open as Web App** is switched off, and no manifest or service worker is needed ([WebKit](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)).
- The app keeps its own storage, apart from Safari's ("by design", [WebKit](https://bugs.webkit.org/show_bug.cgi?id=181849)). Sign-in cookies are copied once, when it is added, since iOS 17.2, says [Maximiliano Firtman's list](https://firt.dev/notes/pwa-ios/) (13 October 2026); Apple doesn't promise it. That is why we say "if it asks, sign in once more".
- While the app starts, the iPhone shows a picture that must have exactly the screen's size (`apple-touch-startup-image`), or else white ([web.dev](https://web.dev/learn/pwa/enhancements)). It only looks for them when the old tag `apple-mobile-web-app-capable` is there (Firtman). `black-translucent` is still the only way to draw under the clock (same list). Both are read when the app is added: after changing them, it has to be removed and added again.
- Known faults on Apple's side, still open: a short white flash between the startup picture and the first page in dark mode ([311569](https://bugs.webkit.org/show_bug.cgi?id=311569)); a strip at the bottom that the app can't use on some iOS 26 and 27 versions, most on the iPhone Duo and lying sideways ([313800](https://bugs.webkit.org/show_bug.cgi?id=313800), [336512](https://bugs.webkit.org/show_bug.cgi?id=336512)).

## How it is built

| Piece | Where |
| --- | --- |
| Which pages belong to the app, startup picture sizes | `src/lib/phone-app.ts`. Used by the dashboard, the sign-in pages and `/get-app`, never by the website or members' pages (`/p`, `/c`) |
| Name, icon, shortcuts | `src/app/nafaro.webmanifest`. Icons are made by `scripts/app-pictures.ts` |
| Service worker and the "No connection" page | `src/components/phone/worker.ts`, sent by `src/app/sw.js`. It controls `/app` only |
| Logo animation at every opening | `src/components/phone/opening.ts`, drawn by the website's `intro.ts` |
| Offering it | `src/components/phone/install.tsx`, the steps in `which.ts` |

**The service worker keeps no gym data.** It stores our own program files and nothing else: no pages, no answers from `/api`, no receipt pictures. A phone without a connection shows "No connection", not old figures. A new version online needs nothing special: pages always come from the server, and program files have new names. If a CDN stands in front of the server, it must not keep `/sw.js`. To get rid of the worker one day, don't just delete the file: send one that calls `self.registration.unregister()`.

**Try on a real phone before gyms get it:** installing on one Android and one iPhone, the opening (no white flash), sign-in kept after closing the app, flight mode, and the shortcuts.
