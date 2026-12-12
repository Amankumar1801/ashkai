// Marginalia: independent search engine focused on non-commercial, text-rich
// sites. Public API with the shared "public" key (rate-limited by them).
import { getJson, isHttp, stripTags } from "./util.js";
import { cleanUrl } from "../lib/privacy.js";

export function parseMarginalia(data) {
  return (data?.results || [])
    .filter((r) => isHttp(r.url))
    .map((r) => ({ url: cleanUrl(r.url), title: stripTags(r.title || r.url), snippet: stripTags(r.description || "") }));
}

export async function searchMarginalia(query) {
  const data = await getJson(
    `https://api.marginalia.nu/public/search/${encodeURIComponent(query)}?count=10`
  );
  return parseMarginalia(data).slice(0, 10);
}
