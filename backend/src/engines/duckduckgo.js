import * as cheerio from "cheerio";
import { cleanUrl } from "../lib/privacy.js";

// DuckDuckGo's key-less HTML endpoint. AshKai queries it server-side so the
// client's IP and browser fingerprint never reach DuckDuckGo directly.
// It rotates its outbound User-Agent and sends headers that make the
// request look like a normal browser hit (DuckDuckGo otherwise tends to
// serve an empty/anomaly page to obvious script traffic instead of an
// error — which shows up as "zero results, no crash").
const ENDPOINT = "https://html.duckduckgo.com/html/";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
];
const pickUA = () => USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

const LITE = "https://lite.duckduckgo.com/lite/";

/** Fallback endpoint with simpler markup; sometimes works when /html is challenged. */
export function parseLite(html) {
  const $ = cheerio.load(html);
  const out = [];
  $("a.result-link").each((_, a) => {
    let href = $(a).attr("href") || "";
    const title = $(a).text().trim();
    if (href.startsWith("//")) href = "https:" + href;
    try {
      const u = new URL(href);
      const real = u.searchParams.get("uddg");
      if (real) href = real;
    } catch { /* keep */ }
    if (!title || !/^https?:\/\//i.test(href)) return;
    const snippet = $(a).closest("tr").next().find("td.result-snippet").text().trim();
    out.push({ url: cleanUrl(href), title, snippet });
  });
  return out;
}

async function searchLite(query, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(LITE, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": pickUA(), Referer: "https://lite.duckduckgo.com/" },
      body: new URLSearchParams({ q: query }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseLite(await res.text());
  } finally {
    clearTimeout(timer);
  }
}

export async function searchDuckDuckGo(query, { timeoutMs = 6000 } = {}) {
  let primaryError = null;
  try {
    const r = await searchDuckDuckGoHtml(query, { timeoutMs });
    if (r.length) return r;
  } catch (e) {
    primaryError = e;
  }
  try {
    const r = await searchLite(query, timeoutMs);
    if (r.length) return r;
  } catch (e) {
    if (!primaryError) primaryError = e;
  }
  if (primaryError) throw primaryError;
  throw new Error("blocked or challenged (0 results)");
}

async function searchDuckDuckGoHtml(query, { timeoutMs = 6000 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": pickUA(),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://duckduckgo.com/",
        // kl=wt-wt ("no region") is what DuckDuckGo's own homepage sets by
        // default — sending it makes the request look like a normal
        // browser session instead of a bare script hit.
        "Cookie": "kl=wt-wt",
      },
      body: new URLSearchParams({ q: query }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const html = await res.text();
    const $ = cheerio.load(html);
    const results = [];

    $(".result").each((_, el) => {
      const titleEl = $(el).find(".result__title a").first();
      const title = titleEl.text().trim();
      let href = titleEl.attr("href") || "";
      const snippet = $(el).find(".result__snippet").text().trim();
      if (!title || !href) return;

      if (href.startsWith("//duckduckgo.com/l/")) {
        try {
          const wrapped = new URL("https:" + href);
          const real = wrapped.searchParams.get("uddg");
          if (real) href = decodeURIComponent(real);
        } catch {
          /* keep original href */
        }
      }

      results.push({ url: cleanUrl(href), title, snippet });
    });

    // Zero parsed results with a 200 status usually means DuckDuckGo served
    // an anomaly/CAPTCHA page instead of real results — log it distinctly
    // so it's diagnosable from server logs without ever logging the query.
    if (results.length === 0) {
      console.warn("DuckDuckGo returned 0 parseable results (likely rate-limited or challenged).");
    }

    return results.slice(0, 15);
  } finally {
    clearTimeout(timeout);
  }
}
