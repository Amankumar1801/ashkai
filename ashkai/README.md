![AshKai branded banner artwork](../docs/media/ashkai-banner.svg)

# AshKai v2 — Private Meta-Search

**A self-hosted search interface that combines independent providers and shows its work.**

This standalone version of AshKai is in the `ashkai/` directory of the
repository. A Node.js/Express backend fetches results from enabled
providers, merges them with Reciprocal Rank Fusion, and serves a
no-build HTML/CSS/JavaScript frontend.

AshKai avoids writing search queries to its application request logs, but
it is not an anonymity service. Enabled search providers receive submitted
queries, and the server uses client connection details in memory for rate
limiting. Read [Privacy and limitations](#privacy-and-limitations) before
deploying it publicly.

## Demo

[![Watch the AshKai demo video](../docs/media/demo-preview.svg)](../docs/media/ashkai-demo.mp4)

The preview graphic is project artwork, not a screenshot of the running
app.

## Features

- Search DuckDuckGo and Wikipedia by default; optionally enable Brave
  Search and Google Programmable Search with your own credentials.
- Combine provider rankings with Reciprocal Rank Fusion and inspect
  provider results and status in the Ledger.
- Use bang shortcuts, calculator and unit-conversion answers, and
  server-time results.
- Keep optional history and custom shortcuts in browser storage; the
  vault is AES-GCM encrypted, but its key is stored beside the data.
- Install the frontend as a PWA. Its app shell and canvas runner can work
  offline after caching; search and summaries still require a connection.
- Request an optional Anthropic summary with a click. This sends the query
  and result excerpts to Anthropic and requires a server-side API key.

## Search flow

```mermaid
flowchart LR
    Browser[Browser UI] -->|POST /api/search| Server[AshKai server]
    Server --> DDG[DuckDuckGo]
    Server --> Wiki[Wikipedia]
    Server -. optional .-> Brave[Brave Search]
    Server -. optional .-> Google[Google Search]
    DDG --> Merge[Independent settlement + rank fusion]
    Wiki --> Merge
    Brave --> Merge
    Google --> Merge
    Merge -->|Results + Ledger| Browser
    Browser -->|Explicit summary request| Server
    Server -. API key configured .-> Anthropic[Anthropic]
```

### Privacy and limitations

- Search requests use `POST /api/search`, so query text is in the request
  body rather than that API request's URL. The interface also places the
  current search in the browser address bar/history as `?q=...`; a browser
  default-search URL may likewise appear in hosting access logs.
- Search terms go to the configured providers, which apply their own
  retention policies. The server sees the query and uses client connection
  details in memory for rate limiting.
- The query exposure score is advisory and calculated after provider
  requests. Calculator, conversion, and time answers are computed locally,
  but the current server flow still sends those queries to enabled search
  providers.
- Optional cloaking adds decoy searches but does not hide the real query.
  Optional synthesis sends query and result excerpts to Anthropic only
  after a user action.
- Vault entries are pruned the next time vault data is read, not by a
  background timer while the app is closed. The key is stored alongside
  the encrypted entries.
- DuckDuckGo uses an HTML endpoint and may be challenged or rate-limited.
  Third-party provider availability and API quotas are outside AshKai's
  control.

## Run locally

**Requirements:** Node.js 18 or later and npm.

From the repository root:

```bash
cd ashkai/backend
cp .env.example .env
npm install
npm start
```

If `ashkai/backend/.env` already exists, keep it instead of overwriting
your local settings. In PowerShell, create a new file with
`Copy-Item .env.example .env`. Open <http://localhost:8787>; the backend
serves the sibling `frontend/` directory. API credentials are optional for
local development.

For automatic reload during development, use `npm run dev`.

### Optional configuration

The tracked [`backend/.env.example`](backend/.env.example) contains
variable names and empty API-key fields, not credentials.

| Variable | Purpose |
| --- | --- |
| `PORT` | Backend port; defaults to `8787`. |
| `NODE_ENV` | Set to `production` for deployment. |
| `BRAVE_API_KEY` | Enables Brave Search. |
| `GOOGLE_API_KEY` and `GOOGLE_CSE_ID` | Enable Google Programmable Search. |
| `ANTHROPIC_API_KEY` | Enables user-requested summaries. |
| `ASHKAI_SUMMARY_MODEL` | Optional model override. |
| `ALLOWED_ORIGINS` | Allowed origins for a separately hosted frontend. |

### Docker Compose

Run from the `ashkai/` directory. Compose expects `backend/.env`; create
it from the example only if one does not already exist:

```bash
cd ashkai
cp backend/.env.example backend/.env
docker compose up --build
```

For a public deployment, use HTTPS and set `NODE_ENV=production`. Set
`ALLOWED_ORIGINS` for a separately hosted frontend; this is a CORS setting,
not authentication. Keep `ANTHROPIC_API_KEY` blank on public instances
unless you intentionally want visitors to use your API credit.

## Repository map

```text
ashkai/
├── backend/
│   ├── server.js
│   └── src/
│       ├── engines/       Provider integrations
│       └── lib/           Fusion, privacy helpers, bangs, answers, summaries
├── frontend/              UI, PWA shell, icons, fonts, offline game
├── Dockerfile
├── docker-compose.yml
└── README.md
```

This repository also contains a separate application at the root
(`backend/` and `frontend/`). The root-level README documents that
application; this guide documents only the `ashkai/` version.

## Development

The backend package defines `npm start` and `npm run dev`. No automated
test script is included in this archive.

## License

No license file is included. Ask the repository owner before redistributing
or reusing this project.
