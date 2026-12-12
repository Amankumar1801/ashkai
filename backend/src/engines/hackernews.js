// Hacker News via Algolia's official, key-free API. Great for tech/startup links.
import { getJson, isHttp, stripTags } from "./util.js";
import { cleanUrl } from "../lib/privacy.js";

export function parseHN(data) {
  return (data?.hits || [])
    .filter((h) => h.title)
    .map((h) => ({
      url: isHttp(h.url) ? cleanUrl(h.url) : `https://news.ycombinator.com/item?id=${h.objectID}`,
      title: stripTags(h.title),
      snippet: `${h.points ?? 0} points, ${h.num_comments ?? 0} comments on Hacker News`,
    }));
}

export async function searchHackerNews(query) {
  const data = await getJson(
    `https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=8&query=${encodeURIComponent(query)}`
  );
  return parseHN(data);
}
