// Mojeek: an independent crawler/index with its own results (not a Google/Bing
// resell). Key-free HTML results; markup parsed defensively.
import * as cheerio from "cheerio";
import { getText, isHttp } from "./util.js";
import { cleanUrl } from "../lib/privacy.js";

export function parseMojeek(html) {
  const $ = cheerio.load(html);
  const out = [];
  $("ul.results-standard > li, ul.results > li").each((_, el) => {
    const a = $(el).find("a.title, h2 a").first();
    const url = a.attr("href");
    const title = a.text().trim();
    if (!title || !isHttp(url)) return;
    out.push({ url: cleanUrl(url), title, snippet: $(el).find("p.s").first().text().trim() });
  });
  return out;
}

export async function searchMojeek(query) {
  const html = await getText(`https://www.mojeek.com/search?q=${encodeURIComponent(query)}`);
  const results = parseMojeek(html);
  if (results.length === 0 && /captcha|blocked|unusual traffic/i.test(html)) throw new Error("blocked");
  return results.slice(0, 10);
}
