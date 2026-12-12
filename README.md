# AshKai

A private meta-search engine. AshKai queries several independent search
engines on your behalf, blends their results into one ranking, and keeps
nothing about you afterward — no query logs, no cookies, no accounts, no
tracking pixels, not even a request to Google Fonts (the fonts are
bundled in the repo).

It's a real, runnable full-stack app: a Node/Express backend that talks to
upstream engines server-side (so your IP and browser fingerprint never
reach them directly), and a plain HTML/CSS/JS frontend with no build step
and no framework.

## What it has that a private search engine should have

- **No query logs.** The server logs method/path/status/timing only — never
  the search text or client IP. Proxy IP headers are used in memory for
  rate limiting and are not written to logs.
- **No cookies, no accounts, no tracking.**
- **Server-side search.** Your browser never queries search providers
  directly — AshKai's server does, so providers see the server's IP, not yours.
- **Tracking-parameter stripping.** `utm_*`, `fbclid`, `gclid`, `msclkid`
  and similar are stripped from every result URL before you see it.
- **Rate limiting** on both API routes, to keep one client from hammering
  upstream engines on everyone's behalf.
- **Bang shortcuts** (`!w query`, `!gh query`, `!yt query`, …) that jump
  straight to a site's own search.
- **Instant answers** for calculator expressions, unit conversions, and
  the time are computed locally, but the current server flow also sends
  their queries to configured providers.

## What makes it stand on its own

- **Rank fusion, not "pick one engine."** Results from every engine are
  merged with Reciprocal Rank Fusion (the same family of technique
  SearXNG and academic meta-search systems use — see
  `backend/src/lib/fuse.js`), so a page multiple independent engines
  agree on consistently outranks a page only one engine (or one SEO
  campaign) pushed to the top.
- **The Ledger.** Every search opens a small inspector panel showing
  *exactly* what happened: which engines answered, which were
  unreachable, and — per engine — the unblended top results, so you can
  see where the engines actually disagree (a real, visible filter-bubble
  check) instead of trusting one hidden ranking.
- **A query exposure score.** AshKai flags patterns such as an email, a
  phone number, a street address, or a first-person medical or legal
  question. The advisory score is computed after provider requests and
  does not block or alter the query.
- **A local, encrypted search vault.** Opt-in, off by
  default. If you turn it on, your recent searches are kept — AES-GCM
  encrypted — only in your own browser's `localStorage`, and every entry
  is pruned after 24 hours when the vault is next read. The encryption
  key is stored alongside the ciphertext, so it protects against casual
  inspection, not someone with access to your unlocked browser profile.
  AshKai's server never sees the vault.
- **Optional one-click synthesis.** If you add your own Anthropic API
  key, a "Summarize top results" button appears that asks Claude to
  write one short, source-cited paragraph from the top results for the
  query you're already looking at — never run automatically, never used
  to re-rank anything.
- **Self-hosted fonts.** Even the typefaces are bundled as local `.woff2`
  files, so loading the page never pings Google Fonts.
- **An offline mini-game, always available.** Same genre as the browser's
  dino game (endless side-scrolling dodge), different world: a padlock
  outrunning "beacons" (jump) and "scanners" (duck) instead of cacti and
  pterodactyls. Pure canvas, zero dependencies, zero network calls — so
  unlike the dino game, it's playable any time, connection or not, not
  only when a page fails to load. High score saved locally, same as
  everything else here. See `frontend/game.js`.
- **Installable, and the whole app works offline — not just the game.**
  AshKai is a real PWA: `manifest.json` + `frontend/sw.js` cache the app
  shell (HTML/CSS/JS/fonts/icons), so it can be added to your home
  screen/dock and opens instantly with zero connection. `/api/*` is
  deliberately never cached — search needs live data, and a cached
  search result would just be a stale one.
- **Query cloaking.** An opt-in toggle in the Ledger that fires 2–3
  randomized decoy searches alongside every real one, so no single
  engine sees a clean signal of what you're actually interested in.
  Honest framing, not oversold: it adds noise to pattern-based
  profiling, it doesn't hide or alter your real query, which still goes
  through normally either way.
- **Panic wipe.** One button (or press Escape twice quickly) instantly
  clears the vault and pinboard and jumps back to the homepage. Built
  for a shared or borrowed computer moment, not a security boundary.
- **Your own custom bangs.** Define shortcuts like `!mypy` →
  `https://github.com/search?q={q}+language:python` in the hero page.
  Saved only in your browser and checked *before* a query ever reaches
  AshKai's server — a custom bang never touches the backend at all.
- **Local-only autocomplete.** Suggestions are drawn exclusively from
  your own encrypted vault, decrypted and filtered entirely client-side.
  If the vault's off or empty, there's nothing to suggest — every other
  engine's autocomplete watches your keystrokes server-side; this one
  structurally can't.
- **Search the past.** A Ledger toggle that opens results via the
  Wayback Machine's most recent snapshot instead of the live page. The
  one deliberate exception to "no third-party requests" — it's an
  explicit, opt-in click, not something that happens on every search.
- **A local Pinboard.** Pin specific results (not whole searches) with
  your own comma-separated tags, and export the whole thing as a JSON
  file you own — no account, no sync, no cloud.

## Architecture

```
ashkai/
  backend/
    server.js              Express app, routes, wiring
    src/engines/
      duckduckgo.js, wikipedia.js, mojeek.js
      marginalia.js, hackernews.js, stackexchange.js, github.js
      brave.js, google.js    optional APIs (keys required)
    src/lib/
      fuse.js                Reciprocal Rank Fusion + dedup + the Lens view
      privacy.js              URL tracking-param stripping + query privacy score
      instantAnswers.js       calculator / unit conversion / time
      bangs.js                 !bang shortcuts
      aiSummary.js              optional Claude-powered synthesis
  frontend/
    index.html, style.css, app.js, config.js, game.js, fonts/
    manifest.json, sw.js, icons/         PWA — installable, works offline
  Dockerfile, docker-compose.yml
```

Request flow for a normal search:

```
browser --POST /api/search {q}--> AshKai server
                                        |-- bang? --> redirect, done
                                        |-- instant answer? (local, always runs)
                                        |-- 7 key-free engines --\
                                        |-- Brave / Google (opt.) ---> Promise.allSettled --> fuse --> response
```

Every engine call is wrapped in `Promise.allSettled` with its own timeout,
so one slow or blocked engine never breaks the others — you get a partial
blend instead of an error, and the Ledger tells you which engine failed.

## Quickstart (local)

Requires Node 22+.

```bash
cd backend
cp .env.example .env      # defaults work with zero keys
npm ci
npm start
```

Open **http://localhost:8787** — the backend serves the frontend itself,
so that's the whole app, no separate frontend server needed. Try a plain
query, `!w graph theory`, `5 km to miles`, or `12 * (7 + 3)`.

For auto-reload while you work on the backend: `npm run dev`.

## Configuration

All optional — AshKai works with zero API keys. See `backend/.env.example`:

| Variable | Effect |
|---|---|
| `PORT` | Backend port (default `8787`) |
| `BRAVE_API_KEY` | Adds Brave's independent index to the blend |
| `GOOGLE_API_KEY` + `GOOGLE_CSE_ID` | Adds Google's official Programmable Search (100 free queries/day) — a real API, not a scrape |
| `ANTHROPIC_API_KEY` | Enables the "Synthesize" button |
| `ASHKAI_SUMMARY_MODEL` | Model for synthesis (default `claude-haiku-4-5-20251001`) |
| `NODE_ENV` | Set to `production` for public deployments |
| `ALLOWED_ORIGINS` | Exact comma-separated browser origins for a separately hosted frontend. In production, blank disables cross-origin browser access; CORS is not authentication. |
| `ASHKAI_DISABLE_ENGINES` | Optional comma-separated list of engines to disable |

DuckDuckGo, Wikipedia, Mojeek, Marginalia, Hacker News, Stack Exchange, and
GitHub search work without provider API keys. Brave and Google are optional.

If you host the frontend separately from the backend, edit
`frontend/config.js` and set `window.ASHKAI_API_BASE` to your backend's
URL.

## Deploying it as a live app

Pick whichever you're already comfortable with — the app is a single
Node process, so any of these work:

- **Render / Railway / Fly.io** — connect the repo, set the root/start
  command to `cd backend && npm ci && npm start`, set `NODE_ENV=production`,
  and add any required secrets as environment variables. All three have free
  or low-cost tiers.
- **Docker anywhere** (a VPS, Fly, Railway, your own box):
  ```bash
  docker compose up --build -d
  ```
- **A plain VPS**: install Node 22+, clone the repo, `cd backend && npm
  ci`, set `NODE_ENV=production`, then run it under `pm2` or a `systemd` unit so it survives
  reboots; put it behind Caddy or nginx for TLS.

For a separately hosted frontend, set `ALLOWED_ORIGINS` to its exact origin
(including scheme and port, if any). Same-origin deployments need no CORS
entry. CORS is a browser restriction, not API authentication.

## Extending it

- **Add another engine:** create `backend/src/engines/yourengine.js`
  exporting an async function that returns `[{url, title, snippet}, ...]`,
  then add it to the `engineCalls` array in `server.js`. `fuseResults()`
  picks it up automatically.
- **Add a bang:** add one line to `BANGS` in `backend/src/lib/bangs.js`.
- **Change the fusion weighting:** `fuse.js`'s `K` constant controls how
  much the top of each engine's list dominates — lower it to trust
  top-ranked results more, raise it to flatten the blend.

## Known limitations, honestly

- DuckDuckGo's HTML endpoint isn't an official API — it's the same
  approach SearXNG and similar projects use. It can go quiet (return zero
  results with no error) if DuckDuckGo rate-limits or challenges the
  request, which is more likely from a datacenter/cloud IP than from
  your own machine. The Ledger panel shows this honestly: an engine
  chip reading "no results" (amber) means it was reachable but came back
  empty — check the terminal running the server for a matching warning
  log. If you're seeing only Wikipedia results, this is almost always
  why. **Fix:** add a `GOOGLE_API_KEY`/`GOOGLE_CSE_ID` or `BRAVE_API_KEY`
  in `.env` — both are official APIs, not scrapes, so they don't have
  this problem, and results will immediately get more diverse.
- The search vault's encryption key lives in the same browser storage as
  the data it protects (see the comment in `app.js`) — it guards against
  casual inspection and guarantees auto-expiry, not against someone with
  access to your unlocked device.
- No JavaScript-rendered engines are scraped (by design — server-side
  headless browsing is heavier, slower, and a bigger attack surface for
  little relevance gain over the nine sources already available).
