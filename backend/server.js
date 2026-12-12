import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import { searchDuckDuckGo } from "./src/engines/duckduckgo.js";
import { searchWikipedia, getWikipediaSummary } from "./src/engines/wikipedia.js";
import { searchBrave } from "./src/engines/brave.js";
import { searchGoogle } from "./src/engines/google.js";
import { searchMojeek } from "./src/engines/mojeek.js";
import { searchMarginalia } from "./src/engines/marginalia.js";
import { searchHackerNews } from "./src/engines/hackernews.js";
import { searchStackExchange } from "./src/engines/stackexchange.js";
import { searchGitHub } from "./src/engines/github.js";
import { fuseResults, buildLens } from "./src/lib/fuse.js";
import { scoreQueryPrivacy, noTrackMiddleware } from "./src/lib/privacy.js";
import { resolveInstantAnswer } from "./src/lib/instantAnswers.js";
import { resolveBang } from "./src/lib/bangs.js";
import { synthesize } from "./src/lib/aiSummary.js";

const app = express();
const PORT = process.env.PORT || 8787;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.disable("x-powered-by");
// Hosts like Render/Railway/Fly sit behind one reverse proxy. Without this,
// every visitor looks like the same IP and shares ONE rate-limit bucket.
app.set("trust proxy", 1);
const IS_PROD = process.env.NODE_ENV === "production";
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'", ...ALLOWED_ORIGINS],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
      },
    },
    referrerPolicy: { policy: "no-referrer" },
  })
);
app.use(express.json({ limit: "16kb" }));
app.use(noTrackMiddleware);

// CORS: only configured origins are allowed. Open (any origin) ONLY in local
// dev when ALLOWED_ORIGINS is empty and NODE_ENV is not "production".
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const openDev = ALLOWED_ORIGINS.length === 0 && !IS_PROD;
  if (openDev || (origin && ALLOWED_ORIGINS.includes(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin || "*");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// No query strings, no user IDs, no cookies in the log line — timing +
// status only, and even that never includes what was searched for.
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
});

const searchLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests — slow down a little." },
});

// Optional convenience: if a sibling ../frontend directory exists, serve it
// as static files so `npm start` alone gives you the whole app at one URL
// (config.js's ASHKAI_API_BASE = "" then just works, same-origin). If
// you're hosting the frontend separately (a static host, a CDN), this is
// simply skipped — the API still works on its own.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");
if (fs.existsSync(path.join(FRONTEND_DIR, "index.html"))) {
  app.use(express.static(FRONTEND_DIR));
}

// OpenSearch descriptor: lets browsers offer AshKai as a search engine and
// lets people set it as default (also: Settings > Search engine > Add,
// URL https://YOUR-HOST/?q=%s). Built from the request's own host.
app.get("/opensearch.xml", (req, res) => {
  const base = `${req.protocol}://${req.get("host")}`.replace(/[<>&"']/g, "");
  res.type("application/opensearchdescription+xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>AshKai</ShortName>
  <Description>AshKai - private meta-search. No logs, no cookies, no account.</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Image width="48" height="48" type="image/png">${base}/icons/favicon-48.png</Image>
  <Url type="text/html" method="get" template="${base}/?q={searchTerms}"/>
</OpenSearchDescription>`
  );
});

app.get("/api/health", (req, res) =>
  res.json({
    ok: true,
    keyedEngines: { brave: Boolean(process.env.BRAVE_API_KEY), google: Boolean(process.env.GOOGLE_API_KEY && process.env.GOOGLE_CSE_ID) },
  })
);

// Which engines run. Key-free engines first; keyed ones only when configured.
// Turn any off with ASHKAI_DISABLE_ENGINES=github,stackexchange (comma list).
const DISABLED = new Set((process.env.ASHKAI_DISABLE_ENGINES || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));
function buildEngineCalls(query) {
  const all = [
    ["duckduckgo", () => searchDuckDuckGo(query)],
    ["wikipedia", () => searchWikipedia(query)],
    ["mojeek", () => searchMojeek(query)],
    ["marginalia", () => searchMarginalia(query)],
    ["hackernews", () => searchHackerNews(query)],
    ["stackexchange", () => searchStackExchange(query)],
    ["github", () => searchGitHub(query)],
  ];
  if (process.env.BRAVE_API_KEY) all.push(["brave", () => searchBrave(query, process.env.BRAVE_API_KEY)]);
  if (process.env.GOOGLE_API_KEY && process.env.GOOGLE_CSE_ID) {
    all.push(["google", () => searchGoogle(query, process.env.GOOGLE_API_KEY, process.env.GOOGLE_CSE_ID)]);
  }
  return all
    .filter(([name]) => !DISABLED.has(name))
    .map(([engine, run]) => ({ engine, promise: run() }));
}

// Search is POST on purpose: a GET puts the query in the URL, and hosting
// platforms commonly record full URLs in their access logs. A POST body is
// not part of those logs.
app.post("/api/search", searchLimiter, async (req, res) => {
  const raw = req.body && req.body.q;
  const query = typeof raw === "string" ? raw.trim() : "";
  if (!query) return res.status(400).json({ error: "Missing q" });
  if (query.length > 400) return res.status(400).json({ error: "Query too long" });

  // 1. Bang shortcut — short-circuit straight to a redirect target.
  const bang = resolveBang(query);
  if (bang) return res.json({ type: "bang", redirect: bang.url, bang: bang.bang });

  // 2. Instant answer — calculator / unit conversion / time.
  const instant = resolveInstantAnswer(query);

  // 3. Fire all engines in parallel; a slow/dead engine never blocks the rest.
  const engineCalls = buildEngineCalls(query);

  const settled = await Promise.allSettled(engineCalls.map((c) => c.promise));
  const engineResults = settled.map((outcome, i) => ({
    engine: engineCalls[i].engine,
    results: outcome.status === "fulfilled" ? outcome.value : [],
  }));
  const failedEngines = engineResults
    .filter((_, i) => settled[i].status === "rejected")
    .map((e) => e.engine);
  // Reason per failed engine ("HTTP 403", "timeout", ...). Never contains the query.
  const errors = {};
  settled.forEach((o, i) => {
    if (o.status === "rejected") errors[engineCalls[i].engine] = String(o.reason?.message || "error").slice(0, 60);
  });
  const emptyEngines = engineResults
    .filter((e, i) => settled[i].status === "fulfilled" && e.results.length === 0)
    .map((e) => e.engine);

  const fused = fuseResults(engineResults);
  const lens = buildLens(engineResults);
  const privacy = scoreQueryPrivacy(query);

  // 4. Wikipedia summary card runs alongside, best-effort.
  const wikiSummary = await getWikipediaSummary(query).catch(() => null);

  res.json({
    type: "results",
    query,
    instant,
    wikiSummary,
    results: fused.slice(0, 25),
    lens,
    privacy,
    engines: { queried: engineCalls.map((c) => c.engine), failed: failedEngines, empty: emptyEngines, errors },
    canSynthesize: Boolean(process.env.ANTHROPIC_API_KEY) && fused.length > 0,
  });
});

const synthLimiter = rateLimit({ windowMs: 60_000, limit: 10 });

app.post("/api/synthesize", synthLimiter, async (req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(404).json({ error: "Synthesize is not enabled on this server." });
  }
  const { query, results } = req.body || {};
  if (typeof query !== "string" || !query.trim() || query.length > 400 ||
      !Array.isArray(results) || results.length === 0) {
    return res.status(400).json({ error: "Missing query or results." });
  }
  // Never trust the client body: cap size, force plain strings, http(s) URLs only.
  const clean = results.slice(0, 6).map((r) => ({
    title: String((r && r.title) || "").slice(0, 200),
    snippet: String((r && r.snippet) || "").slice(0, 400),
    url: /^https?:\/\//i.test(String(r && r.url)) ? String(r.url).slice(0, 300) : "",
  }));
  try {
    const summary = await synthesize(query.trim(), clean, process.env.ANTHROPIC_API_KEY);
    res.json({ summary });
  } catch (err) {
    console.error("synthesize failed:", err.message);
    res.status(502).json({ error: "Synthesis failed." });
  }
});

app.use((req, res) => res.status(404).json({ error: "Not found" }));

app.listen(PORT, () => {
  console.log(`AshKai backend listening on :${PORT} — no query logs, no cookies, no tracking.`);
});
