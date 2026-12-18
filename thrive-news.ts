// Thrive news proxy: a Supabase Edge Function named "thrive-news".
// It fetches Google News RSS for the app, so no outside feed service sees what anyone reads.
// It only accepts https://news.google.com/rss... addresses, so it cannot be used to reach other sites.
// Deploy:  supabase functions deploy thrive-news --no-verify-jwt
// (or in the dashboard: Edge Functions → Deploy a new function → name it thrive-news,
//  paste this file, and switch off "Verify JWT" so it also works before someone signs in).

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, ...extra } });

// Small in-memory cache: the same feed is fetched from Google at most once every 10 minutes per instance.
const cache = new Map<string, { at: number; items: unknown[] }>();
const TTL = 10 * 60 * 1000;

function decode(s: string): string {
  return s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .trim();
}
function pick(block: string, tag: string): string {
  const m = block.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">"));
  return m ? decode(m[1]) : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  let url: URL;
  try {
    const body = await req.json();
    url = new URL(String(body?.url || ""));
  } catch (_) {
    return reply({ error: "Send { url } with a Google News RSS address." }, 400);
  }
  if (url.protocol !== "https:" || url.hostname !== "news.google.com" || !url.pathname.startsWith("/rss")) {
    return reply({ error: "Only Google News RSS feeds are allowed." }, 400);
  }
  url.searchParams.delete("tv");
  url.hash = "";
  const key = url.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return reply({ items: hit.items, cached: true }, 200, { "Cache-Control": "max-age=300" });
  try {
    const upstream = await fetch(key, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; ThriveNews/1.0)", accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.5" },
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok) return reply({ error: "Google News returned HTTP " + upstream.status }, 502);
    const xml = await upstream.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 60).map((m) => ({
      title: pick(m[1], "title"),
      link: pick(m[1], "link"),
      pubDate: pick(m[1], "pubDate"),
      author: pick(m[1], "source"),
    })).filter((i) => i.title);
    cache.set(key, { at: Date.now(), items });
    if (cache.size > 300) cache.delete(cache.keys().next().value as string);
    return reply({ items }, 200, { "Cache-Control": "max-age=300" });
  } catch (_) {
    return reply({ error: "Could not reach Google News." }, 504);
  }
});
