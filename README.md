# VA Loan Star — John Allen (Barrett Financial Group)

A clean, rebranded copy of the original mortgage website, restructured into its own
self-contained folder. All references to the previous brand ("The Mortgage Affiliate",
"E Mortgage Capital", LenderHomePage, Loanzify, and their tracking) have been removed.
The design and page layouts are preserved; branding, contact details, and content are
now John Allen / VA Loan Star.

This folder (`va-loan-star/`) is complete on its own — you can move it out of the
current root and host it as the entire website.

---

## Brand & contact baked in

| | |
|---|---|
| Brand | **VA Loan Star** — "Home Loans by John Allen" |
| Loan officer | **John Allen**, NMLS **#1496638** |
| Brokerage | **Barrett Financial Group** (Company NMLS **#181106**) |
| Phone | **(619) 778-3339** |
| Email | **jallen@barrettfinancial.com** |
| Office | 3111 Camino Del Rio N Ste 905, San Diego, CA 92108 |
| Service area | San Diego & all of California |
| Apply | https://181106.my1003app.com/1496638/register |
| Domains (planned) | VALoanStar.com · JohnAllenLending.com · *(third TBD)* |

---

## ⚠️ Before you go live — checklist

These are the placeholders and items that still need your input. Search the code for
`TODO` to find the exact spots.

- [x] **Apply Now link.** ✅ Done — the "Start My Application"/"Start Your Application"
  buttons open John's Barrett application portal
  (`https://181106.my1003app.com/1496638/register`).
- [x] **Company NMLS + office address.** ✅ Done — confirmed Company NMLS **#181106** and
  added the office address **3111 Camino Del Rio N Ste 905, San Diego, CA 92108** to the
  footer of every page and the Contact page. *(Still have compliance review any
  California-required license/disclosure text in `legal.html`.)*
- [x] **Book-a-Call link.** ✅ Done — the "Pick a Time" button and footer calendar icon
  open John's Microsoft Bookings page.
- [x] **Social links.** ✅ Done — footer icons link to Barrett Financial Group's
  Facebook, Instagram, LinkedIn, and TikTok.
- [x] **Blog header images.** ✅ Done — each post has a branded header graphic
  (`assets/img/blog/<slug>.png`). To use a real photo instead, drop it in
  `assets/img/blog/` and point that post's `image` in `blog/posts.json` at it.
1. **Forms — one setup step left.** Every form (Quick Quote, Contact, the Purchase/Refinance
   questionnaires, calculator "Get Prequalified", and Leave a Review with photo) is built
   and tested end-to-end. Each submission goes to a free Google Apps Script that saves
   **every field** to a Google Sheet (Leads and Reviews tabs) **and** emails John. Visitors
   only see "Thank you" once it's actually saved; otherwise they get an error with John's
   phone/email. **Follow `CONNECT-THE-FORMS.md`** (≈15 min) to create the sheet, run the
   email test, deploy the script, and paste the URL into `assets/js/forms.js`. Until then,
   the forms politely tell visitors to call or email. (Kept to lead info only — no
   SSN/financials; those go through the application portal.)
- [x] **John's About bio.** ✅ Done — `about-us.html` now has John's own story (his text,
  with section headings and his VA philosophy as a pull quote), plus a page title and
  search description.
7. **Review the blog drafts.** The 12 starter articles are original drafts — read them and
   edit anything you'd like in John's voice.
- [ ] **Turn on John's blog dashboard (Sveltia CMS).** John writes & publishes posts from a
   built-in `/admin/` dashboard — WordPress-style, with a rich editor, image upload, and
   live preview. Posts **and photos are committed into the GitHub repo** (no Google/Drive).
   One-time setup in **SETUP-BLOG-CMS.md** (push to GitHub + Pages, set the repo in
   `admin/config.yml`, sign in with a GitHub token or OAuth). John's how-to is
   **ADD-A-BLOG-POST.md**. Sveltia is Decap-compatible — swap one line in `admin/index.html`
   to use Decap instead. Until it's connected, the site still shows the 12 starter posts.
8. **Review legal/compliance pages.** `legal.html`, `privacy-policy.html`,
   `accessibility-statement.html`, `testimonials.html`, and the loan-program descriptions
   were carried over and rebranded — have compliance review them. (The accessibility
   statement mentions a "UserWay" widget that is not currently installed.)
- [x] **Mortgage calculators.** ✅ Rebuilt as clean, self-contained tools (Payment,
  Affordability, Refinance, Extra-Payment) in `assets/js/calculators.js` — no external
  dependency (the old LenderHomePage widget is gone), and each one's **"Get Prequalified"**
  form feeds the same Google Sheet + email as the other lead forms (once the endpoint is
  connected).
9. **Third domain.** Add it when you have it (mainly affects any hard-coded domain in
   meta tags — currently minimal).

---

## Previewing the site locally

The blog reads `.md` files through the page, which browsers block over `file://`. So
preview through a tiny local server instead of double-clicking the HTML:

```bash
# from inside the va-loan-star folder (Node is required):
npx serve .
# ...or, with Python 3:
python -m http.server 8000
```

Then open `http://localhost:8000/`. (All the non-blog pages also work fine opened
directly, but use a server to see the blog.)

## Deploying

Upload the **entire contents** of `va-loan-star/` to any static host (Netlify, Vercel,
Cloudflare Pages, S3, cPanel, etc.) and point the domain(s) at it. No build step, no
server code, no database — it's plain HTML/CSS/JS.

---

## Folder structure

```
va-loan-star/
├── index.html, about-us.html, home-purchase.html, ...   core pages (root)
├── admin/                        John's blog dashboard — Sveltia CMS (index.html + config.yml)
├── blog.html                     blog index (starter posts + John's published posts)
├── blog/
│   ├── post.html                 single-article template (renders markdown)
│   └── posts.json                all blog posts (the dashboard edits this)
├── data/testimonials.json        reviews on testimonials.html (dashboard → Testimonials)
├── loan-programs/*.html          VA, FHA, USDA, Jumbo, Conventional, etc.
├── mortgage-basics/*.html        educational pages
├── mortgage-calculators/*.html   self-contained calculators (payment, affordability, refinance, extra-payment)
├── dl/*.pdf                      URLA loan-application PDFs
├── assets/
│   ├── css/app.css, blog.css, calculators.css
│   ├── js/app.js, blog.js, calculators.js, forms.js, masonry.js, testimonials.js
│   ├── docs/google-apps-script.gs   form backend (CONNECT-THE-FORMS.md)
│   ├── fonts/                    self-hosted Font Awesome
│   └── img/
│       ├── logo.svg, logo-white.svg, favicon.svg      VA Loan Star brand
│       ├── john-allen-headshot.png
│       ├── barrett-financial-group.png, equal-housing.png
│       └── cdn/                  page/banner images (localized, no external CDN)
├── ADD-A-BLOG-POST.md            no-code guide for John to publish articles and reviews
└── README.md                     this file
```

## Notes

- **Logo:** `assets/img/logo.svg` is a clean starter wordmark (star + "VA LOAN STAR").
  Swap in a professionally designed logo anytime by replacing that file (or update the
  `src` in the header of each page).
- **Fonts/icons** are self-hosted; the only external request is Google Fonts (Montserrat)
  referenced in `app.css`. You can self-host that too if you want zero external calls.
- Nothing tracks visitors — Google Analytics, Matomo, reCAPTCHA, and Calendly embeds
  were all removed.
