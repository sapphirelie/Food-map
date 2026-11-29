// Supabase Edge Function：解析 Google 地圖分享連結（含 maps.app.goo.gl 短網址）
// 回傳 { name, address, lat, lng, finalUrl }
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED = /(^|\.)(goo\.gl|google\.com|google\.com\.tw|maps\.app\.goo\.gl|g\.co)$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function decodeHtml(s: string) {
  return s
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

function fromUrl(u: string) {
  const out: Record<string, unknown> = {};
  let s = u;
  try { s = decodeURIComponent(u); } catch (_) { /* ignore */ }
  const place = s.match(/\/maps\/place\/([^/@?]+)/);
  if (place) out.name = place[1].replace(/\+/g, " ").trim();
  let m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (!m) m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (!m) m = s.match(/[?&](?:q|ll|query|center|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (m) { out.lat = +m[1]; out.lng = +m[2]; }
  if (!out.name) {
    const q = s.match(/[?&](?:q|query)=([^&]+)/);
    if (q && !/^-?\d+\.\d+,/.test(q[1])) out.name = q[1].replace(/\+/g, " ").trim();
  }
  return out;
}

function fromHtml(html: string) {
  const out: Record<string, unknown> = {};
  const og = html.match(/<meta[^>]+content="([^"]+)"[^>]+(?:property="og:title"|itemprop="name")/) ||
    html.match(/<meta[^>]+(?:property="og:title"|itemprop="name")[^>]+content="([^"]+)"/);
  if (og) {
    const parts = decodeHtml(og[1]).split(" · ");
    if (parts[0] && !/^Google/.test(parts[0])) out.name = parts[0].trim();
    if (parts[1]) out.address = parts[1].trim();
  }
  let m = html.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (m) { out.lat = +m[1]; out.lng = +m[2]; return out; }
  m = html.match(/center=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/);
  if (m) { out.lat = +m[1]; out.lng = +m[2]; return out; }
  m = html.match(/APP_INITIALIZATION_STATE=\[\[\[[\d.]+,(-?\d+\.\d+),(-?\d+\.\d+)\]/);
  if (m) { out.lat = +m[2]; out.lng = +m[1]; }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { url } = await req.json();
    const u = new URL(String(url || ""));
    if (!/^https?:$/.test(u.protocol) || !ALLOWED.test(u.hostname)) return json({ error: "只接受 Google 地圖連結" }, 400);

    const res = await fetch(u.toString(), {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
        "Accept-Language": "zh-TW,zh;q=0.9",
        Cookie: "CONSENT=YES+",
      },
    });
    const finalUrl = res.url;
    const a = fromUrl(finalUrl);
    let b: Record<string, unknown> = {};
    if (a.lat == null || !a.name || !a.address) {
      const html = await res.text();
      b = fromHtml(html.slice(0, 600000));
    }
    return json({
      finalUrl,
      name: a.name || b.name || null,
      address: b.address || null,
      lat: a.lat ?? b.lat ?? null,
      lng: a.lng ?? b.lng ?? null,
    });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
