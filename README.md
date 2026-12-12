<div align="center">

<img src="assets/hero.svg" alt="Media buyer toolkit · AIO: the media buyer’s kit, inside Chrome" width="100%">

<a href="#install">Install</a> ·
<a href="#platforms">Platforms</a> ·
<a href="#real-world-tests">Real-world tests</a> ·
<a href="#features">Features</a> ·
<a href="#where-files-go">Files</a>

</div>

---

A Chrome extension that puts a media buyer’s daily tools in one place: download creatives and VSLs, analyze the Meta Ad Library, take full-page screenshots, open sites as a phone and speed up videos.

- No account, no subscription, no server: everything runs in the browser and goes straight to `Downloads/AIO/`.
- Interface in **English** (default), **Portuguese** and **German**. Change it in Settings › General.

<p align="center"><img src="assets/screen-page.png" alt="A page with the download button over an image and the AIO bar at the bottom" width="820"></p>

---

## Install

Not on the Chrome Web Store yet. To install from source:

```sh
cd extension
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick `extension/build/chrome`.
3. Pin the AIO icon to the Chrome toolbar.

To update: run `npm run build`, click reload on the extension’s card and reload any open pages.

---

## Platforms

Current version (0.1):

| Platform | Support |
|---|---|
| **Any website** | ✅ Images, videos (MP4, WebM, HLS, DASH), screenshots, mobile mode, speed, unlock, anti-redirect |
| **VSLs (VTurb and HLS players)** | ✅ Full video download and speed up to 16× |
| **Meta Ad Library** | ✅ Per-ad X-ray, downloads and bulk capture with a spreadsheet |
| **Instagram** | ✅ Photos, videos, carousels and ad data |
| **TikTok** | ✅ Original video, no watermark |
| **Facebook** (feed, posts, Reels) | ❌ Not supported yet |
| **Threads** | ❌ Not supported yet |
| **X (Twitter)** | ❌ Not supported yet |
| **YouTube** and DRM-protected video | ⛔ Out of scope |

---

## Real-world tests

Run with the current version on live pages, nothing staged.

**Ad Library: 414 of ~414 ads captured.** The panel scrolled an advertiser’s library to the end on its own, counted 438 ads including variations and stopped when the list ended. Every ad got the frame with status, days running and platforms.

<p align="center"><img src="assets/real-ad-library-414.jpg" alt="Live Ad Library with the AIO panel showing 414 of ~414 ads captured" width="820"></p>

**Ad menu: download, copy text and ID.** "Download" saved the original image, 1122 × 1402.

<p align="center"><img src="assets/real-ad-library-menu.jpg" alt="Menu on a live ad with images, copy text, copy ID and landing page" width="820"></p>

**51-minute VSL: downloaded in ~40 seconds and watched at 16×.** VTurb player (HLS). Result: a 51:35 MP4, 290 MB, video and audio merged without re-encoding.

<p align="center"><img src="assets/real-vsl-16x.jpg" alt="Live VSL playing at 16× with the AIO download progress toast" width="820"></p>

<table>
<tr>
<td width="50%" valign="top"><b>Full-page screenshot</b><br>One image, 1280 × 2166, top to bottom.<br><br><img src="assets/real-full-page-screenshot.jpg" alt="Full-page screenshot of a live landing page, top to bottom" width="100%"></td>
<td width="50%" valign="top"><b>Instagram carousel</b><br>"Whole carousel" saved all 4 items (720 × 900 videos with audio) from an @natgeo post.<br><br><img src="assets/real-instagram-carousel.jpg" alt="AIO menu on a live Instagram carousel with the whole carousel option, 4 items" width="100%"></td>
</tr>
</table>

<sub>Screenshots of public third-party pages, shown only to demonstrate the tool. Some were taken with the interface in Portuguese.</sub>

---

## Features

<img src="assets/feature-01-images.svg" alt="01 · Hover download: hover any image and save it at full resolution." width="100%">

Hover an image or video: **Download** saves it at the highest resolution; **Options** saves as PNG, JPG or WebP, copies the image or link, or opens it in a new tab.

<img src="assets/feature-02-videos.svg" alt="02 · Videos and VSLs: HLS, DASH and VTurb become a single MP4." width="100%">

Downloads the page’s video at the best quality, VTurb VSLs included. Separate video and audio tracks are merged into one MP4 without re-encoding.

<img src="assets/feature-03-tiktok.svg" alt="03 · TikTok original: the platform’s own file, no watermark." width="100%">

Downloads the original MP4 of the video on screen, at the highest resolution and without the watermark.

<img src="assets/feature-04-adframe.svg" alt="04 · Ad X-ray: status, days running, format and platforms at a glance." width="100%">

In the Ad Library, every ad shows its status, days running, variations, format and which of Meta’s 6 placements it runs on (color = yes, gray = no). The "⋯" menu downloads the cover, copies the text or ID and opens the landing page.

<p align="center"><img src="assets/screen-ad-frame.png" alt="AIO frame on an ad: active, days running, platform icons and Download video button" width="420"></p>

<img src="assets/feature-05-bulk.svg" alt="05 · Bulk capture: scrolls the whole library and saves it all with a spreadsheet." width="100%">

The panel scrolls the library on its own up to the total it reports (e.g. "~414 results") and stops when the list ends. **Download all** saves videos, images and `ads.csv`, from the longest-running ad to the newest.

<p align="center"><img src="assets/screen-bulk-capture.png" alt="Bulk capture panel with the count, scrolling and Download all" width="360"></p>

<img src="assets/feature-06-screenshot.svg" alt="06 · Full-page screenshot: one click, one image, top to bottom." width="100%">

One click saves the whole page as a single image. Sticky headers show up once, and very long pages are split into parts. It can also capture just the visible area, as PNG or JPG.

<img src="assets/feature-07-mobile.svg" alt="07 · Real mobile mode: the site serves its phone version, not a zoom." width="100%">

Opens the page in a phone-sized window with DevTools emulation (User-Agent, 3x screen, touch), so the site serves its real mobile version. iPhone or Android.

<img src="assets/feature-08-speed.svg" alt="08 · Speed up to 16×: watch the whole VSL and see when the button shows up." width="100%">

Speeds up every video in the tab, including iframes and locked players. A button scheduled for minute 40 shows up after two and a half minutes at 16×. The page clock speeds up too (up to 100×), for countdowns that don’t depend on the video.

<img src="assets/feature-09-unlock.svg" alt="09 · Unlock: right click, copy and DevTools back on." width="100%">

Re-enables right click, text selection and shortcuts (Cmd+C, Cmd+U, F12), and disarms the most common anti-DevTools tricks.

<img src="assets/feature-10-redirect.svg" alt="10 · Anti-redirect: no page leaves unless you let it." width="100%">

Holds links, forms and automatic redirects and asks first: **Allow**, **Always on this site** or **Block**.

<img src="assets/feature-11-instagram.svg" alt="11 · Instagram: posts, carousels and ad data for your spreadsheet." width="100%">

In the feed, on profiles and on posts, the button downloads the photo or video at full resolution (not the thumbnail), or the **whole carousel** at once.

**Copy ad data.** On sponsored posts the menu adds this option. It copies one tab-separated row, ready to paste into a competitor research spreadsheet:

| Column | Content |
|---|---|
| 1 | Today’s date |
| 2 | The advertiser’s Ad Library link (all of the page’s ads) |
| 3 | The advertiser’s Instagram profile |
| 4 | Empty, for your notes |
| 5 | Post link |
| 6 | The ad’s landing page, with Facebook’s redirect stripped |

Fields without a link become `X`. To find the landing page, AIO follows the ad’s link, which counts as a click on the ad.

<img src="assets/feature-12-dock.svg" alt="12 · Floating bar: everything one click away, in any corner of the screen." width="100%">

A translucent glass bar in any of 8 screen positions (upright on the sides). Collapse it or hide it per site.

### Also included

| | |
|---|---|
| **Batch popup** | Lists the page’s images to download many at once and shows detected videos. |
| **Tidy file names** | A folder per site, with date and name. Adjustable template (`{site}/{date}_{name}`). |
| **Sticky speed** | Applies to the whole tab and survives reloads. |
| **Sites without buttons** | Turn off the buttons or the bar on specific domains. |

---

## Where files go

Everything goes to `Downloads/AIO/`. Folder names follow the interface language (shown here in English).

| What | Where |
|---|---|
| Images | `AIO/<site>/<date>_<name>` |
| Videos | `AIO/Videos/<site>/...` |
| Screenshots | `AIO/Screenshots/<site>/<date>_<time> - <title>.png` |
| Ads | `AIO/Ads/<advertiser>/<start>_<ID>.<ext>` |
| Bulk capture | `AIO/Ads/<search> <date> <time>/` + `ads.csv` |
| TikTok | `AIO/TikTok/<author>/<date> - <caption> - @<author> - <id>.mp4` |
| Instagram | `AIO/Instagram/<user>/<post date>_<n> - @<user>.<ext>` |

---

## Privacy and permissions

AIO has no server and no tracking: it only talks to the sites you visit and saves everything to your computer.

| Permission | Why |
|---|---|
| `downloads` | Save files. |
| `webRequest`, `<all_urls>` | Detect videos and show the buttons on any site. |
| `debugger` | Mobile mode and high-resolution screenshots (Chrome shows a "started debugging this browser" notice). |
| `scripting`, `activeTab` | Speed, unlock and anti-redirect. |
| `offscreen` | Merge video and audio into one MP4. |
| `declarativeNetRequestWithHostAccess` | Download videos that require the site’s origin header. |
| `storage`, `clipboardWrite` | Store settings and copy images, links and data. |

Only download what you have the right to use, and follow each platform’s terms.

---

## Development

[WXT](https://wxt.dev) + TypeScript, Manifest V3.

```sh
cd extension
npm run dev      # Chrome with live reload
npm run check    # type check
npm run build    # extension/build/chrome
npm run zip      # package for distribution
```

| Folder | Contents |
|---|---|
| `core/` | Settings, file naming, messaging and the design system (`design/tokens.css`, `design/components.css`) |
| `core/i18n.ts` | Languages. Each screen has an `i18n.ts` next to it with its strings in English, Portuguese and German |
| `entrypoints/` | Background, popup, settings, offscreen document and page scripts |
| `modules/images/` | Buttons over images and videos, download and conversion |
| `modules/video/` | Network detection, HLS and DASH parsers, video and audio merge into MP4 |
| `modules/adlib/` | Ad Library. Meta’s internal format is handled in `parse.ts`: if Meta changes something, the fix goes there |
| `modules/instagram/`, `modules/tiktok/` | Post parsing and best-quality selection |
| `modules/dock/`, `modules/shot/` | The bar (8 positions) and full-page screenshots |
| `modules/speed/`, `modules/guard/`, `modules/mobile/` | Speed, unlock, anti-redirect and mobile mode |
| `public/` | Icons, the Inter Tight font and `_locales/` (extension name and description) |

---

<div align="center">

**Media buyer toolkit · AIO** · Created by [MarcosMidnight.com](https://marcosmidnight.com)

[marsantosandr@icloud.com](mailto:marsantosandr@icloud.com) · [WhatsApp +55 82 9908-3115](https://wa.me/558299083115)
<br><sub>Includes the Inter Tight font (SIL Open Font License, <a href="extension/public/fonts/OFL.txt">OFL.txt</a>) and <a href="https://github.com/videojs/mux.js">mux.js</a> (Apache-2.0).</sub>

</div>
