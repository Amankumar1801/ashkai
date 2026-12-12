// Shared helpers for engine adapters. Every adapter THROWS on failure (so the
// Ledger can show "failed: HTTP 403") and returns [] only for a real "no results".
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export async function fetchWithTimeout(url, opts = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: controller.signal,
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } catch (err) {
    if (err.name === "AbortError") throw new Error("timeout");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const getJson = async (url, opts, t) => (await fetchWithTimeout(url, opts, t)).json();
export const getText = async (url, opts, t) => (await fetchWithTimeout(url, opts, t)).text();

export function decodeEntities(s = "") {
  return String(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");
}
export const stripTags = (s = "") => decodeEntities(String(s).replace(/<[^>]+>/g, "")).trim();
export const isHttp = (u) => /^https?:\/\//i.test(String(u || ""));
