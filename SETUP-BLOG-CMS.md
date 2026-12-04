# One-time setup: John's blog dashboard (Sveltia CMS on GitHub Pages)

This connects the `/admin/` dashboard so John can write posts himself, with everything
(posts **and** photos) saved into your GitHub repo. It's free. You do this once.

The dashboard is **Sveltia CMS** — a modern, Decap-compatible editor chosen because it has
the simplest GitHub login for GitHub Pages. It's **already built** (`/admin/`, reading
`admin/config.yml`); it just needs your repo details and a login.

---

## Step 1 — Put the site on GitHub Pages

1. Create a GitHub repository and push the contents of the `va-loan-star/` folder to it.
2. **Settings → Pages** → deploy from your branch (e.g. `main`, root).
3. Point John's domain at it (**Settings → Pages → Custom domain** → `valoanstar.com`).
   A custom domain (or a `username.github.io` site) matters — the blog uses root-relative
   paths (`/assets/...`), which don't work under a `username.github.io/repo` project path.

## Step 2 — Tell the dashboard which repo to use

Open **`admin/config.yml`** and set:

```yaml
backend:
  name: github
  repo: your-github-username/your-repo   # <- your repo
  branch: main                            # <- your default branch
```

## Step 3 — Turn on the login (pick one)

### Option A — Personal Access Token (fastest, no server, great for one person)

Nothing to deploy. John just:
1. Creates a GitHub **fine-grained Personal Access Token** with **read/write access to the
   one repo** (GitHub → Settings → Developer settings → Personal access tokens).
2. Opens `/admin/`, clicks **"Sign In Using Access Token"**, and pastes it.

That's it — no OAuth app, no worker. (Downside: tokens can expire, so he may re-paste one
occasionally. Perfect for a single author.)

### Option B — "Sign In with GitHub" button (smoother for ongoing use)

For the one-click GitHub login button, set up Sveltia's OAuth helper — it provides a
ready-made **one-click Cloudflare Worker** (free) so you don't hand-build a server. Follow
the current steps in Sveltia's docs: **github.com/sveltia/sveltia-cms** (search their
README for "GitHub" / "authentication"). You'll create a GitHub OAuth App and deploy their
worker; then the "Sign In with GitHub" button works.

> Both options give John the same dashboard. Start with **Option A** to get going; move to
> **Option B** later if you want the smoother one-click sign-in.

## Step 4 — Test

Go to **your-domain.com/admin/**, sign in, and you'll see **Blog → Blog Posts** with the 12
starter posts. Add a test post → **Publish** → it appears on `/blog.html` after GitHub Pages
rebuilds (a minute or two). Give John the `/admin/` link to bookmark.

---

### Notes

- **Photos** John uploads are committed into **`assets/img/blog/`** in the repo — everything
  lives in your site now (no Google/Drive for the blog).
- **The contact/quote forms are separate** and still use their own Google Apps Script (see
  `CONNECT-THE-FORMS.md`). The CMS only handles blog content, not form submissions.
- All blog content lives in one file, **`blog/posts.json`**, which the dashboard edits for
  you — you never touch it by hand.
- **To switch back to Decap CMS** (the more established alternative): in `admin/index.html`,
  comment out the Sveltia line and uncomment the Decap line. Same config, same posts.
- `local_backend`/local testing: Sveltia has a **"Work with Local Repository"** button that
  lets you preview the editor against the site folder on your own computer (Chrome/Edge).
