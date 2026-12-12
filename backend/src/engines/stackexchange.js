// Stack Overflow questions via the official Stack Exchange API (key-free tier).
import { getJson, isHttp, stripTags } from "./util.js";

export function parseSE(data) {
  return (data?.items || [])
    .filter((i) => isHttp(i.link))
    .map((i) => ({
      url: i.link,
      title: stripTags(i.title),
      snippet: `${i.answer_count ?? 0} answers${i.is_answered ? " (answered)" : ""} · ${(i.tags || []).slice(0, 4).join(", ")}`,
    }));
}

export async function searchStackExchange(query) {
  const data = await getJson(
    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&pagesize=8&site=stackoverflow&q=${encodeURIComponent(query)}`
  );
  return parseSE(data);
}
