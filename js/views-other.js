import { db, me, store } from "./store.js";
import {
  CATEGORIES, esc, fmtDate, agoText, daysAgo, placeRating, dishRating, displayStars, starsHtml, placeStats,
  memberName, toast, todayStr,
} from "./util.js";
import { catEmoji, confirmBox } from "./ui.js";
import { itemsText } from "./views-map.js";
import { openPickPlace } from "./views-places.js";

/* ================================================================== */
/* 紀錄（時間軸）                                                       */
/* ================================================================== */
let logLimit = 60;
export function renderLog(el, rerender) {
  const visits = [...db.visits].sort((a, b) => b.visited_on.localeCompare(a.visited_on) || (b.created_at || "").localeCompare(a.created_at || ""));
  let html = "";
  if (!visits.length) {
    html = `<div class="empty"><span class="big">📒</span>還沒有用餐紀錄<br>吃完按「記一筆」，或在店家頁按「今天來吃」。</div>`;
  } else {
    let lastMonth = "", lastDay = "";
    visits.slice(0, logLimit).forEach((v) => {
      const p = db.places.find((x) => x.id === v.place_id);
      if (!p) return;
      const month = v.visited_on.slice(0, 7);
      if (month !== lastMonth) {
        const n = visits.filter((x) => x.visited_on.startsWith(month)).length;
        const [y, m] = month.split("-");
        html += `<div class="section-title">${+y === new Date().getFullYear() ? "" : y + " 年 "}${+m} 月 <span class="sub">${n} 次</span></div>`;
        lastMonth = month;
        lastDay = "";
      }
      if (v.visited_on !== lastDay) {
        html += `<div class="day-group">${fmtDate(v.visited_on)}</div>`;
        lastDay = v.visited_on;
      }
      html += `<a class="card visit" href="#/place/${p.id}" style="display:block;text-decoration:none">
        <div class="row"><span style="font-size:20px">${catEmoji(p.category)}</span><span class="date grow">${esc(p.name)}</span>${starsHtml(displayStars(placeRating(p.id)))}</div>
        <div class="items">${esc(itemsText(v.id)) || '<span class="muted">（沒有記菜色）</span>'}</div>
        ${v.note ? `<div class="vnote">${esc(v.note)}</div>` : ""}
      </a>`;
    });
    if (visits.length > logLimit) html += `<button class="btn block" id="more" style="margin-top:14px">顯示更多</button>`;
  }
  el.innerHTML = html + `<button class="fab" id="addVisit"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>記一筆</button>`;
  el.querySelector("#more")?.addEventListener("click", () => { logLimit += 100; rerender(); });
  el.querySelector("#addVisit").addEventListener("click", () => {
    if (!db.places.length) { location.hash = "#/places"; toast("先新增一家店吧"); return; }
    openPickPlace(rerender);
  });
}

/* ================================================================== */
/* 統計                                                                */
/* ================================================================== */
const statState = { period: "90", basis: "main", minStars: 0, cat: "" };

function rankList(items, valFmt = (v) => `${v} 次`) {
  if (!items.length) return `<div class="muted small" style="padding:6px 0">這段期間還沒有資料</div>`;
  const max = Math.max(...items.map((x) => x.v));
  return items.map((x, i) => `
    <a class="rank" ${x.href ? `href="${x.href}"` : ""}>
      <span class="no">${i + 1}</span>
      <div class="grow"><div><b>${esc(x.label)}</b>${x.sub ? ` <span class="small muted">${esc(x.sub)}</span>` : ""}</div>
        <div class="bar"><i style="width:${Math.max(6, (x.v / max) * 100)}%"></i></div></div>
      <span class="val">${valFmt(x.v)}</span>
    </a>`).join("");
}

export function renderStats(el, rerender) {
  const periodDays = statState.period === "all" ? Infinity
    : statState.period === "year" ? daysAgo(`${new Date().getFullYear()}-01-01`) : +statState.period;
  const visits = db.visits.filter((v) => daysAgo(v.visited_on) <= periodDays);
  const vIds = new Set(visits.map((v) => v.id));
  const items = db.visitItems.filter((i) => vIds.has(i.visit_id));
  const score = (sum) => (statState.basis === "main" ? displayStars(sum) : sum.avg);

  // 最常去
  const placeCount = {};
  visits.forEach((v) => (placeCount[v.place_id] = (placeCount[v.place_id] || 0) + 1));
  const topPlaces = Object.entries(placeCount)
    .map(([id, v]) => ({ p: db.places.find((x) => x.id === id), v }))
    .filter((x) => x.p).sort((a, b) => b.v - a.v).slice(0, 8)
    .map(({ p, v }) => ({ label: p.name, v, href: `#/place/${p.id}` }));

  // 最常點
  const dishCount = {};
  items.forEach((i) => (dishCount[i.dish_id] = (dishCount[i.dish_id] || 0) + (i.qty || 1)));
  const topDishes = Object.entries(dishCount)
    .map(([id, v]) => ({ d: db.dishes.find((x) => x.id === id), v }))
    .filter((x) => x.d).sort((a, b) => b.v - a.v).slice(0, 10)
    .map(({ d, v }) => {
      const p = db.places.find((x) => x.id === d.place_id);
      return { label: d.name, sub: p?.name || "", v, href: p ? `#/place/${p.id}` : "" };
    });

  // 類型
  const catCount = {};
  visits.forEach((v) => {
    const c = db.places.find((x) => x.id === v.place_id)?.category || "其他";
    catCount[c] = (catCount[c] || 0) + 1;
  });
  const topCats = Object.entries(catCount).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ label: `${catEmoji(c)} ${c}`, v }));

  // 好久沒去
  const stale = db.places
    .map((p) => ({ p, s: placeStats(p.id), sc: score(placeRating(p.id)) }))
    .filter((x) => x.sc >= 4 && daysAgo(x.s.last) > 60)
    .sort((a, b) => b.sc - a.sc || daysAgo(b.s.last) - daysAgo(a.s.last)).slice(0, 8);

  // 最愛的菜
  const favDishes = db.dishes
    .map((d) => ({ d, sc: score(dishRating(d.id)) }))
    .filter((x) => x.sc >= 4).sort((a, b) => b.sc - a.sc).slice(0, 10);

  const spent = items.reduce((s, i) => {
    const d = db.dishes.find((x) => x.id === i.dish_id);
    return s + (d && d.price ? +d.price * (i.qty || 1) : 0);
  }, 0);

  const cats = CATEGORIES.filter((c) => db.places.some((p) => p.category === c));
  el.innerHTML = `
    <div class="chips" style="margin-top:4px">
      ${[["30", "近 30 天"], ["90", "近 3 個月"], ["year", "今年"], ["all", "全部"]]
        .map(([k, t]) => `<button class="chip ${statState.period === k ? "on" : ""}" data-period="${k}">${t}</button>`).join("")}
    </div>
    <div class="stat-grid" style="margin-top:8px">
      <div class="stat"><b>${visits.length}</b><span>外食次數</span></div>
      <div class="stat"><b>${Object.keys(placeCount).length}</b><span>去過幾家</span></div>
      <div class="stat"><b>${spent ? "$" + Math.round(spent).toLocaleString() : Object.keys(dishCount).length}</b><span>${spent ? "估計花費" : "吃過幾道菜"}</span></div>
    </div>

    <div class="section-title">🎲 今天吃什麼？</div>
    <div class="card picker">
      <div class="chips" style="justify-content:center;flex-wrap:wrap">
        ${[[0, "不限"], [3, "★3+"], [4, "★4+"], [5, "★5"]].map(([k, t]) => `<button class="chip ${statState.minStars === k ? "on" : ""}" data-min="${k}">${t}</button>`).join("")}
      </div>
      <select class="input" id="pickCat" style="margin-top:6px">
        <option value="">所有類型</option>${cats.map((c) => `<option ${statState.cat === c ? "selected" : ""}>${c}</option>`).join("")}
      </select>
      <div class="result" id="pickResult">　</div>
      <div class="small muted" id="pickMeta">　</div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="pickBtn">抽一家</button>
        <a class="btn" id="pickGo" hidden>查看店家</a>
      </div>
    </div>

    <div class="section-title">最常去的店</div>
    <div class="card">${rankList(topPlaces)}</div>

    <div class="section-title">最常點的菜</div>
    <div class="card">${rankList(topDishes)}</div>

    <div class="section-title">最常吃的類型</div>
    <div class="card">${rankList(topCats)}</div>

    <div class="section-title">評分依據
      <select id="basis" class="right" style="height:34px;border-radius:10px;border:1px solid var(--line);background:#fff;padding:0 8px">
        <option value="main" ${statState.basis === "main" ? "selected" : ""}>主評分</option>
        <option value="avg" ${statState.basis === "avg" ? "selected" : ""}>全家平均</option>
      </select>
    </div>

    <div class="section-title">💤 好吃但好久沒去 <span class="sub">4★ 以上、超過 2 個月</span></div>
    <div class="card">${stale.length ? stale.map(({ p, s, sc }) => `
      <a class="rank" href="#/place/${p.id}"><span style="font-size:20px">${catEmoji(p.category)}</span>
        <div class="grow"><b>${esc(p.name)}</b><div class="small muted">${s.last ? `上次 ${agoText(s.last)}` : "還沒去過"}</div></div>
        ${starsHtml(sc)}</a>`).join("") : `<div class="muted small" style="padding:6px 0">沒有，最近都有去 👍</div>`}</div>

    <div class="section-title">❤️ 最愛的菜</div>
    <div class="card">${favDishes.length ? favDishes.map(({ d, sc }) => {
      const p = db.places.find((x) => x.id === d.place_id);
      return `<a class="rank" href="#/place/${p?.id}"><div class="grow"><b>${esc(d.name)}</b> <span class="small muted">${esc(p?.name || "")}</span></div>${starsHtml(sc)}</a>`;
    }).join("") : `<div class="muted small" style="padding:6px 0">幫菜色打星之後會出現在這裡</div>`}</div>
  `;

  el.querySelectorAll("[data-period]").forEach((b) => b.addEventListener("click", () => { statState.period = b.dataset.period; rerender(); }));
  el.querySelector("#basis").addEventListener("change", (e) => { statState.basis = e.target.value; rerender(); });
  el.querySelectorAll("[data-min]").forEach((b) => b.addEventListener("click", () => {
    statState.minStars = +b.dataset.min;
    el.querySelectorAll("[data-min]").forEach((x) => x.classList.toggle("on", +x.dataset.min === statState.minStars));
  }));
  el.querySelector("#pickCat").addEventListener("change", (e) => (statState.cat = e.target.value));

  el.querySelector("#pickBtn").addEventListener("click", () => {
    const pool = db.places.filter((p) =>
      (!statState.cat || p.category === statState.cat) && (!statState.minStars || score(placeRating(p.id)) >= statState.minStars)
    );
    const res = el.querySelector("#pickResult");
    const meta = el.querySelector("#pickMeta");
    const go = el.querySelector("#pickGo");
    if (!pool.length) { res.textContent = "沒有符合的店"; meta.textContent = "試試放寬條件"; go.hidden = true; return; }
    // 比較久沒去的店機率高一點
    const weights = pool.map((p) => Math.min(6, 1 + daysAgo(placeStats(p.id).last) / 14));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total, pick = pool[0];
    for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) { pick = pool[i]; break; } }
    res.classList.add("spin");
    let n = 0;
    const t = setInterval(() => {
      res.textContent = pool[Math.floor(Math.random() * pool.length)].name;
      if (++n > 12) {
        clearInterval(t);
        res.classList.remove("spin");
        res.textContent = `${catEmoji(pick.category)} ${pick.name}`;
        const s = placeStats(pick.id);
        meta.textContent = s.last ? `上次去是 ${agoText(s.last)}` : "還沒去過，試試看！";
        go.href = `#/place/${pick.id}`;
        go.hidden = false;
      }
    }, 70);
  });
}

/* ================================================================== */
/* 設定                                                                */
/* ================================================================== */
export function renderSettings(el, rerender, { onSignOut }) {
  const members = [...db.members].sort((a, b) => (b.is_owner ? 1 : 0) - (a.is_owner ? 1 : 0));
  el.innerHTML = `
    <div class="section-title">我</div>
    <div class="card">
      <div class="field" style="margin:0"><label>我的名字（家人看到的）</label>
        <div class="inline-add"><input class="input" id="myName" value="${esc(me.name)}" /><button class="btn sm" id="saveName" style="height:46px">儲存</button></div>
      </div>
      <div class="small muted" style="margin-top:10px">${store.mode === "demo" ? "示範模式（資料只存在這台裝置）" : `已登入：${esc(me.email)}${me.isOwner ? "（管理者）" : ""}`}</div>
    </div>

    <div class="section-title">家庭成員 <span class="sub">${members.length} 人</span></div>
    <div class="card" style="padding:4px 14px">
      ${members.map((m) => `<div class="list-row">
        <div class="grow"><b>${esc(m.display_name || m.email)}</b>${m.is_owner ? ' <span class="tag cat">主評分</span>' : ""}
          <div class="small muted">${esc(m.email)}${m.user_id ? "" : " · 還沒登入過"}</div></div>
        ${me.isOwner && !m.is_owner ? `<button class="btn sm danger" data-rm="${esc(m.email)}">移除</button>` : ""}
      </div>`).join("")}
      ${me.isOwner ? `<div style="padding:10px 0">
        <div class="field" style="margin-bottom:8px"><label>加入家人</label>
          <input class="input" id="mEmail" type="email" placeholder="家人的 Email" autocomplete="off" />
        </div>
        <div class="inline-add"><input class="input" id="mName" placeholder="稱呼，例如：媽媽" /><button class="btn sm primary" id="mAdd" style="height:46px">加入</button></div>
        <div class="hint small muted" style="margin-top:6px">加入後，請家人打開網站選「第一次使用」，用這個 Email 自己設密碼，就能一起記錄、評分。</div>
      </div>` : ""}
    </div>

    <div class="section-title">資料</div>
    <div class="card">
      <div class="btn-row">
        <button class="btn" id="exp">⬇️ 匯出備份</button>
        <label class="btn" style="cursor:pointer">⬆️ 匯入備份<input type="file" id="imp" accept="application/json,.json" hidden /></label>
      </div>
      <div class="hint small muted" style="margin-top:8px">建議每隔一陣子匯出一次備份。示範模式的資料也可以匯出，之後在雲端版匯入。</div>
      ${store.mode === "demo" ? `<div class="btn-row" style="margin-top:10px">
        <button class="btn" id="demoReset">重設示範資料</button>
        <button class="btn danger" id="demoClear">清空，開始自己用</button></div>` : ""}
    </div>

    <div class="section-title">加到手機主畫面</div>
    <div class="card small" style="line-height:1.8">
      <b>iPhone：</b>用 Safari 打開 → 下方「分享」→「加入主畫面」<br>
      <b>Android：</b>用 Chrome 打開 → 右上「⋮」→「加到主畫面」或「安裝應用程式」。裝好後，在 Google 地圖按「分享」可以直接分享到美食地圖。
    </div>

    ${store.mode === "cloud" ? `<button class="btn block" id="logout" style="margin-top:20px">登出</button>` : ""}
    <div class="small muted" style="text-align:center;margin:22px 0 0">美食地圖 v1.0</div>
  `;
  const $ = (s) => el.querySelector(s);
  $("#saveName").addEventListener("click", async () => {
    const n = $("#myName").value.trim();
    if (!n) return;
    try { await store.renameMe(n); toast("已儲存"); rerender(); } catch (e) { toast("失敗：" + e.message); }
  });
  $("#mAdd")?.addEventListener("click", async () => {
    const email = $("#mEmail").value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) { toast("Email 格式不對"); return; }
    try { await store.addMember(email, $("#mName").value.trim() || email.split("@")[0]); toast("已加入"); rerender(); }
    catch (e) { toast("失敗：" + e.message); }
  });
  el.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await confirmBox(`把 ${esc(b.dataset.rm)} 移出家庭名單？<br><small class="muted">他之前的紀錄和評分會保留</small>`, "移除"))) return;
    try { await store.removeMember(b.dataset.rm); toast("已移除"); rerender(); } catch (e) { toast("失敗：" + e.message); }
  }));
  $("#exp").addEventListener("click", () => {
    const data = { app: "food-map", version: 1, exported_at: new Date().toISOString(), meId: me.id, ...db };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `美食地圖備份-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });
  $("#imp").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== "food-map") throw new Error("不是美食地圖的備份檔");
      if (!(await confirmBox(`匯入 ${data.places.length} 家店、${data.visits.length} 筆紀錄？<br><small class="muted">會加在現有資料後面，不會覆蓋</small>`, "匯入", false))) return;
      toast("匯入中…", 60000);
      const n = await importData(data);
      toast(`已匯入 ${n} 家店`);
      rerender();
    } catch (err) {
      toast("匯入失敗：" + err.message);
    }
  });
  $("#demoReset")?.addEventListener("click", async () => {
    if (!(await confirmBox("重設成示範資料？現在的資料會被清掉。", "重設"))) return;
    store.resetDemo();
    location.reload();
  });
  $("#demoClear")?.addEventListener("click", async () => {
    if (!(await confirmBox("清空所有示範資料？<br><small class='muted'>清空後資料只存在這台裝置，換手機或清除瀏覽器資料就會不見，記得定期匯出備份。</small>", "清空"))) return;
    Object.assign(store.data, { places: [], dishes: [], visits: [], visitItems: [], placeRatings: [], dishRatings: [],
      members: [{ email: "me@example.com", display_name: me.name || "我", is_owner: true, user_id: "demo-me" }] });
    store.save();
    location.reload();
  });
  $("#logout")?.addEventListener("click", onSignOut);
}

async function importData(data) {
  const placeMap = {}, dishMap = {};
  for (const p of data.places || []) {
    const { id, created_by, created_at, updated_at, ...rest } = p;
    const saved = await store.upsertPlace(rest);
    placeMap[id] = saved.id;
  }
  for (const d of data.dishes || []) {
    if (!placeMap[d.place_id]) continue;
    const { id, created_at, created_by, ...rest } = d;
    const saved = await store.upsertDish({ ...rest, place_id: placeMap[d.place_id] });
    dishMap[id] = saved.id;
  }
  for (const v of data.visits || []) {
    if (!placeMap[v.place_id]) continue;
    const items = (data.visitItems || []).filter((i) => i.visit_id === v.id && dishMap[i.dish_id]).map((i) => ({ dish_id: dishMap[i.dish_id], qty: i.qty || 1 }));
    await store.saveVisit({ place_id: placeMap[v.place_id], visited_on: v.visited_on, note: v.note || "" }, items);
  }
  for (const r of data.placeRatings || []) if (r.user_id === data.meId && placeMap[r.place_id]) await store.ratePlace(placeMap[r.place_id], r.stars);
  for (const r of data.dishRatings || []) if (r.user_id === data.meId && dishMap[r.dish_id]) await store.rateDish(dishMap[r.dish_id], r.stars);
  return Object.keys(placeMap).length;
}
