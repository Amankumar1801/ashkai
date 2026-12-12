// GitHub repositories via the official search API (unauthenticated, low limit).
import { getJson, isHttp, stripTags } from "./util.js";

export function parseGitHub(data) {
  return (data?.items || [])
    .filter((r) => isHttp(r.html_url))
    .map((r) => ({
      url: r.html_url,
      title: r.full_name,
      snippet: `${stripTags(r.description || "No description")} (${r.stargazers_count ?? 0} stars)`,
    }));
}

export async function searchGitHub(query) {
  const data = await getJson(
    `https://api.github.com/search/repositories?per_page=8&q=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/vnd.github+json" } }
  );
  return parseGitHub(data);
}
