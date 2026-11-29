import { db, me, store } from "./store.js";
import { esc, toast } from "./util.js";
import { closeSheet } from "./ui.js";
import { renderMap, destroyMap } from "./views-map.js";
import { renderPlaces, renderPlace, openPlaceForm } from "./views-places.js";
import { renderLog, renderStats, renderSettings } from "./views-other.js";

const view = document.getElementById("view");
const title = document.getElementById("pageTitle");
const backBtn = document.getElementById("backBtn");
const CFG = window.FOODMAP_CONFIG || {};

const TITLES = { map: "地圖", places: "店家", log: "用餐紀錄", stats: "統計", settings: "設定" };

function parseHash() {
  const h = location.hash.replace(/^#\/?/, "");
  const [name, id] = h.split("/");
  return { name: name || (db.places.some((p) => p.lat != null) ? "map" : "places"), id };
}

let lastRoute = "";
function render() {
  const { name, id } = parseHash();
  const routeKey = name + "/" + (id || "");
  if (name !== "map") destroyMap();
  view.classList.toggle("full", name === "map");
  title.textContent = name === "places" || name === "map" ? CFG.APP_NAME || "美食地圖" : TITLES[name] || "美食地圖";
  backBtn.hidden = !(name === "place" || name === "settings");
  document.querySelectorAll(".tabbar a").forEach((a) =>
    a.classList.toggle("active", a.dataset.tab === name || (name === "place" && a.dataset.tab === "places"))
  );
  const rerender = () => render();
  const keepScroll = routeKey === lastRoute ? window.scrollY : 0;
  switch (name) {
    case "map": renderMap(view); break;
    case "place": renderPlace(view, id, rerender); break;
    case "log": renderLog(view, rerender); break;
    case "stats": renderStats(view, rerender); break;
    case "settings": renderSettings(view, rerender, { onSignOut: signOut }); break;
    default: renderPlaces(view, rerender);
  }
  if (routeKey !== lastRoute) window.scrollTo(0, 0);
  else window.scrollTo(0, keepScroll);
  lastRoute = routeKey;
}

window.addEventListener("hashchange", () => { closeSheet(); render(); });
let navCount = 0;
window.addEventListener("hashchange", () => navCount++);
backBtn.addEventListener("click", () => {
  if (navCount > 0) history.back();
  else location.hash = "#/places";
});
document.getElementById("settingsBtn").addEventListener("click", () => (location.hash = "#/settings"));

/* ---------- 登入 ---------- */
const AUTH_ERR = {
  "Invalid login credentials": "Email 或密碼不對",
  "User already registered": "這個 Email 已經註冊過了，請直接登入",
  "Password should be at least 6 characters.": "密碼至少要 6 個字",
};
const authMsg = (e) => AUTH_ERR[e.message] || e.message;

function showLogin(msg = "") {
  const box = document.getElementById("login");
  box.hidden = false;
  let mode = "in";
  box.innerHTML = `
    <div class="box">
      <div class="logo">🍜</div>
      <h1>${esc(CFG.APP_NAME || "我們家的美食地圖")}</h1>
      <p id="lHint">用 Email 和密碼登入</p>
      ${msg ? `<div class="demo-banner" style="margin:0 0 14px">${msg}</div>` : ""}
      <div class="chips" style="justify-content:center;margin-bottom:12px">
        <button class="chip on" data-m="in">登入</button>
        <button class="chip" data-m="up">第一次使用</button>
      </div>
      <div class="field"><input class="input" id="lEmail" type="email" inputmode="email" autocomplete="email" placeholder="Email" value="${esc(localStorage.getItem("fm-email") || "")}" /></div>
      <div class="field"><input class="input" id="lPw" type="password" autocomplete="current-password" placeholder="密碼（至少 6 個字）" /></div>
      <div class="field" id="pw2Wrap" hidden><input class="input" id="lPw2" type="password" autocomplete="new-password" placeholder="再輸入一次密碼" /></div>
      <button class="btn primary block" id="lGo">登入</button>
      <p class="small muted" style="margin-top:16px">只有被加進家庭名單的 Email 才能看到資料。</p>
    </div>`;
  const $ = (s) => box.querySelector(s);
  box.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => {
    mode = b.dataset.m;
    box.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b));
    $("#pw2Wrap").hidden = mode === "in";
    $("#lGo").textContent = mode === "in" ? "登入" : "建立帳號並登入";
    $("#lHint").textContent = mode === "in" ? "用 Email 和密碼登入" : "用被加進家庭名單的 Email，自己設一組密碼";
    $("#lPw").autocomplete = mode === "in" ? "current-password" : "new-password";
  }));
  const go = async () => {
    const email = $("#lEmail").value.trim().toLowerCase();
    const pw = $("#lPw").value;
    if (!/^\S+@\S+\.\S+$/.test(email)) { toast("請輸入正確的 Email"); return; }
    if (pw.length < 6) { toast("密碼至少要 6 個字"); return; }
    if (mode === "up" && pw !== $("#lPw2").value) { toast("兩次密碼不一樣"); return; }
    $("#lGo").disabled = true;
    try {
      localStorage.setItem("fm-email", email);
      const r = mode === "in" ? await store.signIn(email, pw) : await store.signUp(email, pw);
      if (r.notMember) { await store.signOut(); showLogin("這個 Email 還沒被加入家庭名單，請管理者到「設定 → 家庭成員」把你加進去。"); return; }
      box.hidden = true;
      await start();
    } catch (e) {
      toast(authMsg(e), 5000);
      $("#lGo").disabled = false;
    }
  };
  $("#lGo").onclick = go;
  $("#lPw").addEventListener("keydown", (e) => { if (e.key === "Enter" && mode === "in") go(); });
}

async function signOut() {
  await store.signOut();
  location.hash = "";
  location.reload();
}

/* ---------- 啟動 ---------- */
async function start() {
  await store.loadAll();
  const shared = takeShare();
  render();
  if (shared) openPlaceForm(null, (p) => p && (location.hash = `#/place/${p.id}`), shared);
}

function takeShare() {
  // Android 從 Google 地圖「分享」到這個 App 時會帶 ?title=&text=&url=
  const q = new URLSearchParams(location.search);
  if (!q.has("text") && !q.has("url") && !q.has("title")) return "";
  const text = [q.get("title"), q.get("text"), q.get("url")].filter(Boolean).join("\n");
  history.replaceState(null, "", location.pathname + "#/places");
  return text;
}

let hiddenAt = 0;
document.addEventListener("visibilitychange", async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (store.mode !== "cloud" || !me.id || Date.now() - hiddenAt < 60000) return;
  if (!document.getElementById("sheetWrap").hidden) return;
  try { await store.loadAll(); render(); } catch (e) {}
});

(async function boot() {
  document.getElementById("demoBanner").hidden = store.mode !== "demo";
  try {
    const r = await store.init();
    if (!r.loggedIn) return showLogin();
    if (r.notMember) { await store.signOut(); return showLogin("這個 Email 還沒被加入家庭名單，請管理者把你加進去。"); }
    await start();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="empty"><span class="big">😵</span>連不上資料庫<br><small>${esc(e.message || e)}</small><br><br><button class="btn" onclick="location.reload()">重新整理</button></div>`;
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
