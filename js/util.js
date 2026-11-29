import { db, me } from "./store.js";

export const CATEGORIES = ["中式", "台式小吃", "日式", "韓式", "泰式/東南亞", "西式", "火鍋", "燒烤", "早餐", "甜點飲料", "咖啡", "其他"];

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const todayStr = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

export function daysAgo(dateStr) {
  if (!dateStr) return Infinity;
  const [y, m, d] = dateStr.split("-").map(Number);
  const then = new Date(y, m - 1, d);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((now - then) / 86400000);
}

export function fmtDate(dateStr, withWeekday = true) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wk = "日一二三四五六"[dt.getDay()];
  const n = daysAgo(dateStr);
  const rel = n === 0 ? "今天" : n === 1 ? "昨天" : n === 2 ? "前天" : "";
  const base = `${y === new Date().getFullYear() ? "" : y + "/"}${m}/${d}`;
  return rel ? `${rel} ${base}` : withWeekday ? `${base}（${wk}）` : base;
}

export function agoText(dateStr) {
  const n = daysAgo(dateStr);
  if (n === Infinity) return "還沒去過";
  if (n === 0) return "今天";
  if (n === 1) return "昨天";
  if (n < 7) return `${n} 天前`;
  if (n < 30) return `${Math.floor(n / 7)} 週前`;
  if (n < 365) return `${Math.floor(n / 30)} 個月前`;
  return `${Math.floor(n / 365)} 年前`;
}

export function memberName(userId) {
  if (userId === me.id) return me.name || "我";
  const m = db.members.find((x) => x.user_id === userId);
  return m?.display_name || "家人";
}

export const ownerId = () => db.members.find((m) => m.is_owner && m.user_id)?.user_id || null;

/* ---------- 評分 ---------- */
function ratingSummary(rows) {
  const owner = ownerId();
  const mine = rows.find((r) => r.user_id === me.id)?.stars || 0;
  const main = owner ? rows.find((r) => r.user_id === owner)?.stars || 0 : mine;
  const avg = rows.length ? rows.reduce((s, r) => s + r.stars, 0) / rows.length : 0;
  return { mine, main, avg, count: rows.length, rows };
}
export const placeRating = (placeId) => ratingSummary(db.placeRatings.filter((r) => r.place_id === placeId));
export const dishRating = (dishId) => ratingSummary(db.dishRatings.filter((r) => r.dish_id === dishId));

/** 顯示用分數：有主評分用主評分，否則用全家平均 */
export const displayStars = (sum) => sum.main || Math.round(sum.avg * 10) / 10;

export function starsHtml(n, cls = "") {
  const full = Math.round(n || 0);
  let s = "";
  for (let i = 1; i <= 5; i++) s += `<span class="${i <= full ? "on" : ""}">★</span>`;
  return `<span class="stars ${cls}" aria-label="${full} 顆星">${s}</span>`;
}

/** 可點的星星輸入 */
export function starInput(value, attrs = "", extraClass = "") {
  let s = "";
  for (let i = 1; i <= 5; i++)
    s += `<button type="button" class="${i <= value ? "on" : ""}" data-star="${i}" aria-label="${i} 顆星">★</button>`;
  return `<span class="star-input ${extraClass}" ${attrs}>${s}</span>`;
}

/* ---------- 統計 ---------- */
export function placeStats(placeId) {
  const visits = db.visits.filter((v) => v.place_id === placeId).sort((a, b) => (a.visited_on < b.visited_on ? 1 : -1));
  return { visits, count: visits.length, last: visits[0]?.visited_on || null };
}

export function dishOrderCount(dishId, sinceDays = Infinity) {
  const visitOk = new Set(db.visits.filter((v) => daysAgo(v.visited_on) <= sinceDays).map((v) => v.id));
  return db.visitItems.filter((i) => i.dish_id === dishId && visitOk.has(i.visit_id)).reduce((s, i) => s + (i.qty || 1), 0);
}

/* ---------- Google 地圖連結解析 ---------- */
export function extractUrl(text) {
  const m = String(text || "").match(/https?:\/\/[^\s]+/);
  return m ? m[0] : "";
}

/** 從 Google 地圖分享文字中拿店名（分享文字通常是「店名\n地址\n網址」或「店名 網址」） */
export function guessFromShareText(text) {
  const url = extractUrl(text);
  const rest = String(text || "").replace(url, "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return { url, name: rest[0] || "", address: rest[1] || "" };
}

export function parseMapsUrl(url) {
  const out = {};
  if (!url) return out;
  let u = url;
  try { u = decodeURIComponent(url); } catch (e) {}
  const place = u.match(/\/maps\/place\/([^/@?]+)/);
  if (place) out.name = place[1].replace(/\+/g, " ").trim();
  let m = u.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (!m) m = u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (!m) m = u.match(/[?&](?:q|ll|query|center|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (m) {
    out.lat = parseFloat(m[1]);
    out.lng = parseFloat(m[2]);
  }
  if (!out.name) {
    const q = u.match(/[?&](?:q|query)=([^&]+)/);
    if (q && !/^-?\d+\.\d+,/.test(q[1])) out.name = q[1].replace(/\+/g, " ").trim();
  }
  return out;
}

export function googleMapsLink(p) {
  if (p.google_url) return p.google_url;
  const q = p.address ? `${p.name || ""} ${p.address}` : p.lat != null ? `${p.lat},${p.lng}` : p.name || "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q.trim())}`;
}

export function navLink(p) {
  if (p.lat != null && p.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent((p.name || "") + " " + (p.address || ""))}`;
}

/* ---------- OpenStreetMap 搜尋（備用：沒有 Google 連結時找位置） ---------- */
export async function osmSearch(q) {
  const r = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=tw&accept-language=zh-TW&q=${encodeURIComponent(q)}`
  );
  if (!r.ok) return [];
  const list = await r.json();
  return list.map((x) => ({ name: x.name || x.display_name.split(",")[0], address: x.display_name, lat: +x.lat, lng: +x.lon }));
}

export async function osmReverse(lat, lng) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=zh-TW&lat=${lat}&lon=${lng}`
    );
    if (!r.ok) return "";
    const x = await r.json();
    const a = x.address || {};
    const parts = [a.city || a.county, a.suburb || a.city_district || a.town, a.road, a.house_number && a.house_number + "號"];
    const s = parts.filter(Boolean).join("");
    return s || x.display_name || "";
  } catch (e) {
    return "";
  }
}

export function toast(msg, ms = 2200) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), ms);
}
