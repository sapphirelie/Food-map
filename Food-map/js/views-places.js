import { db, me, store } from "./store.js";
import {
  CATEGORIES, esc, todayStr, fmtDate, agoText, daysAgo, placeRating, dishRating, displayStars, starsHtml, starInput,
  placeStats, dishOrderCount, memberName, ownerId, guessFromShareText, parseMapsUrl, googleMapsLink, navLink,
  osmSearch, osmReverse, toast,
} from "./util.js";
import { catEmoji, openSheet, closeSheet, confirmBox, bindStarInputs } from "./ui.js";
import { addTiles, pinIcon, DEFAULT_CENTER, itemsText } from "./views-map.js";

const listState = { q: "", chip: "all", sort: "recent" };

/* ================================================================== */
/* 店家列表                                                            */
/* ================================================================== */
export function renderPlaces(el, rerender) {
  const tags = [...new Set(db.places.flatMap((p) => p.tags || []))];
  const cats = CATEGORIES.filter((c) => db.places.some((p) => p.category === c));
  const chips = [["all", "全部"], ["top", "★4 以上"], ["stale", "好久沒去"], ...cats.map((c) => ["c:" + c, catEmoji(c) + " " + c]), ...tags.map((t) => ["t:" + t, "#" + t])];

  el.innerHTML = `
    <div class="toolbar">
      <div class="row">
        <input class="search grow" id="q" type="search" placeholder="搜尋店名、菜名、標籤" value="${esc(listState.q)}" />
        <select id="sort" aria-label="排序">
          ${[["recent", "最近去過"], ["count", "最常去"], ["stars", "評分最高"], ["name", "店名"], ["new", "最新加入"]]
            .map(([k, t]) => `<option value="${k}" ${listState.sort === k ? "selected" : ""}>${t}</option>`).join("")}
        </select>
      </div>
      <div class="chips">${chips.map(([k, t]) => `<button class="chip ${listState.chip === k ? "on" : ""}" data-chip="${esc(k)}">${esc(t)}</button>`).join("")}</div>
    </div>
    <div id="list"></div>
    <button class="fab" id="addPlace"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>新增店家</button>`;

  const draw = () => {
    const q = listState.q.trim().toLowerCase();
    let rows = db.places.map((p) => ({ p, r: placeRating(p.id), s: placeStats(p.id) }));
    if (q)
      rows = rows.filter(({ p }) =>
        [p.name, p.address, p.note, p.category, ...(p.tags || []), ...db.dishes.filter((d) => d.place_id === p.id).map((d) => d.name)]
          .join(" ").toLowerCase().includes(q)
      );
    const c = listState.chip;
    if (c === "top") rows = rows.filter((x) => displayStars(x.r) >= 4);
    else if (c === "stale") rows = rows.filter((x) => displayStars(x.r) >= 3 && daysAgo(x.s.last) > 45);
    else if (c.startsWith("c:")) rows = rows.filter((x) => x.p.category === c.slice(2));
    else if (c.startsWith("t:")) rows = rows.filter((x) => (x.p.tags || []).includes(c.slice(2)));

    const by = {
      recent: (a, b) => (b.s.last || "").localeCompare(a.s.last || ""),
      count: (a, b) => b.s.count - a.s.count,
      stars: (a, b) => displayStars(b.r) - displayStars(a.r) || b.s.count - a.s.count,
      name: (a, b) => a.p.name.localeCompare(b.p.name, "zh-Hant"),
      new: (a, b) => (b.p.created_at || "").localeCompare(a.p.created_at || ""),
    }[listState.sort];
    rows.sort(by);

    const list = el.querySelector("#list");
    if (!db.places.length) {
      list.innerHTML = `<div class="empty"><span class="big">🍜</span>還沒有店家<br>按右下角「新增店家」，貼上 Google 地圖的分享連結就能快速建立。</div>`;
      return;
    }
    if (!rows.length) {
      list.innerHTML = `<div class="empty">找不到符合的店家</div>`;
      return;
    }
    list.innerHTML = rows
      .map(({ p, r, s }) => `
        <a class="card place-item" href="#/place/${p.id}">
          <div class="place-badge">${catEmoji(p.category)}</div>
          <div class="grow">
            <h3>${esc(p.name)}</h3>
            <div class="row" style="gap:6px">${starsHtml(displayStars(r))}${r.count > 1 ? `<span class="small muted">全家 ${r.avg.toFixed(1)}</span>` : ""}</div>
            <div class="meta">${s.count ? `上次 ${agoText(s.last)}` : "還沒去過"}${(p.tags || []).length ? " · " + p.tags.map((t) => "#" + esc(t)).join(" ") : ""}</div>
          </div>
          <div class="count"><b>${s.count}</b>次</div>
        </a>`)
      .join("");
  };
  draw();

  const qi = el.querySelector("#q");
  qi.addEventListener("input", () => { listState.q = qi.value; draw(); });
  el.querySelector("#sort").addEventListener("change", (e) => { listState.sort = e.target.value; draw(); });
  el.querySelectorAll("[data-chip]").forEach((b) =>
    b.addEventListener("click", () => {
      listState.chip = listState.chip === b.dataset.chip ? "all" : b.dataset.chip;
      el.querySelectorAll("[data-chip]").forEach((x) => x.classList.toggle("on", x.dataset.chip === listState.chip));
      draw();
    })
  );
  el.querySelector("#addPlace").addEventListener("click", () => openPlaceForm(null, (p) => (location.hash = `#/place/${p.id}`)));
}

/* ================================================================== */
/* 店家詳細                                                            */
/* ================================================================== */
export function renderPlace(el, id, rerender) {
  const p = db.places.find((x) => x.id === id);
  if (!p) {
    el.innerHTML = `<div class="empty">找不到這家店（可能已刪除）<br><br><a class="btn" href="#/places">回店家列表</a></div>`;
    return;
  }
  document.getElementById("pageTitle").textContent = p.name;
  const r = placeRating(p.id);
  const st = placeStats(p.id);
  const owner = ownerId();
  const iAmMain = !owner || owner === me.id;

  const dishes = db.dishes
    .filter((d) => d.place_id === p.id)
    .map((d) => ({ d, n: dishOrderCount(d.id), r: dishRating(d.id) }))
    .sort((a, b) => b.n - a.n || displayStars(b.r) - displayStars(a.r) || a.d.name.localeCompare(b.d.name, "zh-Hant"));
  const maxN = Math.max(0, ...dishes.map((x) => x.n));

  const others = r.rows.filter((x) => x.user_id !== me.id);

  el.innerHTML = `
    <div class="card hero">
      <div class="row" style="flex-wrap:wrap;gap:4px">
        <span class="tag cat">${catEmoji(p.category)} ${esc(p.category || "未分類")}</span>
        ${(p.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}
      </div>
      <h2>${esc(p.name)}</h2>
      ${p.address ? `<div class="addr">${esc(p.address)}</div>` : ""}
      <div class="small muted">${st.count ? `去過 ${st.count} 次 · 上次 ${agoText(st.last)}` : "還沒去過"}</div>

      <div class="rating-box">
        ${!iAmMain ? `<div class="label">主評分（${esc(memberName(owner))}）</div><div>${starsHtml(r.main, "lg")}</div>` : ""}
        <div class="label">${iAmMain ? "我的評分（主分數）" : "我的評分"}</div>
        ${starInput(r.mine, `data-place="${p.id}"`)}
      </div>
      ${others.length ? `<div class="family-ratings">${others.map((x) => `<span>${esc(memberName(x.user_id))} ${starsHtml(x.stars)}</span>`).join("")}<span class="muted">全家平均 ${r.avg.toFixed(1)}</span></div>` : ""}

      <div class="quick-actions">
        <button class="btn primary" id="ateHere">🍽 今天來吃</button>
        <a class="btn" href="${esc(googleMapsLink(p))}" target="_blank" rel="noopener">Google 地圖</a>
        <a class="btn" href="${esc(navLink(p))}" target="_blank" rel="noopener">導航</a>
      </div>
      ${p.note ? `<div class="note-box">${esc(p.note)}</div>` : ""}
      ${p.lat != null ? `<div class="mini-map sm" id="pMap"></div>` : `<div class="hint small muted" style="margin-top:10px">還沒設定位置，編輯店家就能放上地圖。</div>`}
      <div style="margin-top:10px;text-align:right"><button class="btn sm" id="editPlace">✏️ 編輯店家</button></div>
    </div>

    <div class="section-title">菜單 <span class="sub">${dishes.length} 道</span>
      <button class="btn sm soft right" id="addDish">＋ 加菜色</button></div>
    <div class="card">
      ${dishes.length ? dishes.map(({ d, n, r: dr }) => `
        <div class="dish">
          <div class="grow" data-edit-dish="${d.id}" style="cursor:pointer">
            <div class="name">${esc(d.name)}${n >= 2 && n === maxN ? `<span class="badge-hot">最常點</span>` : ""}</div>
            <div class="sub">${d.price != null && d.price !== "" ? `$${esc(d.price)}` : ""}${dr.count > 1 ? ` · 全家 ${dr.avg.toFixed(1)}★` : ""}${d.note ? ` · ${esc(d.note)}` : ""}</div>
          </div>
          ${starInput(dr.mine, `data-dish="${d.id}"`, "sm")}
          <div class="times"><b>${n}</b>次</div>
        </div>`).join("") : `<div class="muted small" style="padding:6px 2px">還沒有菜色。可以先加幾道常點的，之後記錄時直接勾選；記錄時新打的菜名也會自動存進菜單。</div>`}
    </div>

    <div class="section-title">用餐紀錄 <span class="sub">${st.count} 次</span></div>
    ${st.visits.length ? st.visits.map((v) => `
      <div class="card visit" data-visit="${v.id}" style="cursor:pointer">
        <div class="row"><span class="date grow">${fmtDate(v.visited_on)}</span><span class="small muted">${esc(memberName(v.created_by))}記錄</span></div>
        <div class="items">${esc(itemsText(v.id)) || '<span class="muted">（沒有記菜色）</span>'}</div>
        ${v.note ? `<div class="vnote">${esc(v.note)}</div>` : ""}
      </div>`).join("") : `<div class="card muted small">還沒有紀錄，按「今天來吃」記第一筆。</div>`}
  `;

  if (p.lat != null) {
    const m = L.map(el.querySelector("#pMap"), { zoomControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false, attributionControl: false });
    addTiles(m);
    m.setView([p.lat, p.lng], 16);
    L.marker([p.lat, p.lng], { icon: pinIcon(p, false) }).addTo(m);
    m.on("click", () => window.open(googleMapsLink(p), "_blank"));
    setTimeout(() => m.invalidateSize(), 50);
  }

  bindStarInputs(el, async (wrap, val) => {
    try {
      if (wrap.dataset.place) await store.ratePlace(wrap.dataset.place, val);
      if (wrap.dataset.dish) await store.rateDish(wrap.dataset.dish, val);
      toast(val ? `已評 ${val} 顆星` : "已清除評分");
      rerender();
    } catch (e) {
      toast("儲存失敗：" + e.message);
    }
  });
  el.querySelector("#ateHere").addEventListener("click", () => openVisitForm({ place_id: p.id }, rerender));
  el.querySelector("#editPlace").addEventListener("click", () =>
    openPlaceForm(p, (saved) => (saved ? rerender() : (location.hash = "#/places")))
  );
  el.querySelector("#addDish").addEventListener("click", () => openDishForm({ place_id: p.id }, rerender));
  el.querySelectorAll("[data-edit-dish]").forEach((x) =>
    x.addEventListener("click", () => openDishForm(db.dishes.find((d) => d.id === x.dataset.editDish), rerender))
  );
  el.querySelectorAll("[data-visit]").forEach((x) =>
    x.addEventListener("click", () => openVisitForm(db.visits.find((v) => v.id === x.dataset.visit), rerender))
  );
}

/* ================================================================== */
/* 新增 / 編輯店家                                                     */
/* ================================================================== */
export function openPlaceForm(place, done, prefillText = "") {
  const isNew = !place;
  const p = place ? { ...place } : { name: "", address: "", lat: null, lng: null, google_url: "", category: "", tags: [], note: "" };
  const allTags = [...new Set(db.places.flatMap((x) => x.tags || []))];

  openSheet(
    `<h2>${isNew ? "新增店家" : "編輯店家"}</h2>
    <div class="field">
      <label>Google 地圖連結（建議）</label>
      <textarea class="input" id="fLink" rows="2" placeholder="在 Google 地圖按「分享」→「複製連結」，貼在這裡">${esc(prefillText || p.google_url || "")}</textarea>
      <div class="loc-status" id="linkStatus"></div>
    </div>
    <div class="field"><label>店名 *</label><input class="input" id="fName" value="${esc(p.name)}" placeholder="例如：巷口拉麵" /></div>
    <div class="field"><label>類型</label>
      <div class="chips" id="fCat" style="flex-wrap:wrap">${CATEGORIES.map((c) => `<button type="button" class="chip ${p.category === c ? "on" : ""}" data-cat="${c}">${catEmoji(c)} ${c}</button>`).join("")}</div>
    </div>
    <div class="field"><label>標籤</label>
      <input class="input" id="fTags" value="${esc((p.tags || []).join(" "))}" placeholder="用空白分開，例如：小孩愛吃 請客 近家裡" />
      ${allTags.length ? `<div class="chips" id="tagSug" style="flex-wrap:wrap;margin-top:6px">${allTags.map((t) => `<button type="button" class="chip" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}</div>` : ""}
    </div>
    <div class="field"><label>位置</label>
      <div class="inline-add">
        <input class="input" id="fSearch" placeholder="找不到位置？輸入店名或地址搜尋" />
        <button type="button" class="btn sm" id="btnSearch" style="height:46px">搜尋</button>
      </div>
      <div class="osm-results" id="osmRes"></div>
      <div class="mini-map" id="fMap"></div>
      <div class="row" style="margin-top:6px">
        <div class="loc-status grow" id="locStatus"></div>
        <button type="button" class="btn sm" id="btnHere">📍 用目前位置</button>
      </div>
      <div class="hint">點地圖或拖曳圖釘可以微調位置。</div>
    </div>
    <div class="field"><label>地址</label><input class="input" id="fAddr" value="${esc(p.address || "")}" /></div>
    <div class="field"><label>備註</label><textarea class="input" id="fNote" placeholder="營業時間、要不要訂位、停車…">${esc(p.note || "")}</textarea></div>
    <button class="btn primary block" id="fSave">儲存</button>
    ${!isNew ? `<button class="btn block danger" id="fDel" style="margin-top:10px;border:0;background:none">刪除這家店</button>` : ""}
    `,
    (el) => {
      const $ = (s) => el.querySelector(s);
      const map = L.map($("#fMap"), { zoomControl: false, attributionControl: false });
      addTiles(map);
      let marker = null;
      const setLoc = (lat, lng, fly = true) => {
        p.lat = +(+lat).toFixed(7);
        p.lng = +(+lng).toFixed(7);
        if (!marker) {
          marker = L.marker([p.lat, p.lng], { draggable: true }).addTo(map);
          marker.on("dragend", () => { const ll = marker.getLatLng(); setLoc(ll.lat, ll.lng, false); });
        } else marker.setLatLng([p.lat, p.lng]);
        if (fly) map.setView([p.lat, p.lng], 17);
        $("#locStatus").textContent = "✓ 已設定位置";
        $("#locStatus").className = "loc-status grow ok";
      };
      const fillAddr = async () => {
        if (!$("#fAddr").value && p.lat != null) {
          const a = await osmReverse(p.lat, p.lng);
          if (a && !$("#fAddr").value) $("#fAddr").value = a;
        }
      };
      if (p.lat != null) setLoc(p.lat, p.lng);
      else {
        const withLoc = db.places.filter((x) => x.lat != null);
        map.setView(withLoc.length ? [withLoc[0].lat, withLoc[0].lng] : DEFAULT_CENTER, 13);
        $("#locStatus").textContent = "還沒設定位置";
      }
      setTimeout(() => map.invalidateSize(), 80);
      map.on("click", (e) => { setLoc(e.latlng.lat, e.latlng.lng, false); fillAddr(); });

      // 類型
      $("#fCat").addEventListener("click", (e) => {
        const b = e.target.closest("[data-cat]");
        if (!b) return;
        p.category = p.category === b.dataset.cat ? "" : b.dataset.cat;
        el.querySelectorAll("[data-cat]").forEach((x) => x.classList.toggle("on", x.dataset.cat === p.category));
      });
      // 標籤建議
      $("#tagSug")?.addEventListener("click", (e) => {
        const b = e.target.closest("[data-tag]");
        if (!b) return;
        const cur = $("#fTags").value.split(/[\s,，、]+/).filter(Boolean);
        if (!cur.includes(b.dataset.tag)) cur.push(b.dataset.tag);
        $("#fTags").value = cur.join(" ");
      });

      // 位置搜尋
      const showResults = (list) => {
        $("#osmRes").innerHTML = list.length
          ? list.map((x, i) => `<button type="button" data-i="${i}">${esc(x.name)}<small>${esc(x.address)}</small></button>`).join("")
          : `<div class="small muted" style="padding:4px">找不到，試試輸入地址，或直接點地圖放圖釘。</div>`;
        $("#osmRes").querySelectorAll("[data-i]").forEach((b) =>
          b.addEventListener("click", () => {
            const x = list[+b.dataset.i];
            setLoc(x.lat, x.lng);
            if (!$("#fAddr").value) $("#fAddr").value = x.address.split(",").reverse().map((s) => s.trim()).filter((s) => !/^\d{3,6}$/.test(s) && s !== "臺灣" && s !== "台灣").join("");
            if (!$("#fName").value) $("#fName").value = x.name;
            $("#osmRes").innerHTML = "";
          })
        );
      };
      const doSearch = async (q) => {
        if (!q) return;
        $("#osmRes").innerHTML = `<div class="small muted" style="padding:4px">搜尋中…</div>`;
        try { showResults(await osmSearch(q)); } catch (e) { showResults([]); }
      };
      $("#btnSearch").addEventListener("click", () => doSearch($("#fSearch").value.trim() || $("#fName").value.trim()));
      $("#fSearch").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doSearch($("#fSearch").value.trim()); } });
      $("#btnHere").addEventListener("click", () => {
        navigator.geolocation?.getCurrentPosition(
          (pos) => { setLoc(pos.coords.latitude, pos.coords.longitude); fillAddr(); },
          () => toast("無法取得目前位置"),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      });

      // Google 地圖連結
      let lastLink = "";
      const handleLink = async () => {
        const text = $("#fLink").value.trim();
        if (!text || text === lastLink) return;
        lastLink = text;
        const g = guessFromShareText(text);
        if (!g.url) { $("#linkStatus").textContent = "沒有找到網址"; return; }
        p.google_url = g.url;
        const status = $("#linkStatus");
        status.className = "loc-status";
        let info = { ...parseMapsUrl(g.url) };
        if (g.name) info.name = g.name; // 分享文字第一行就是店名，比網址裡的更準
        if (g.address && !info.address) info.address = g.address;
        if (info.lat == null) {
          status.textContent = "讀取連結中…";
          const r = await store.resolveMapLink(g.url);
          if (r) info = { ...r, name: info.name || r.name, address: info.address || r.address };
        }
        if (info.name && !$("#fName").value) $("#fName").value = info.name;
        if (info.address && !$("#fAddr").value) $("#fAddr").value = info.address;
        if (info.lat != null) {
          setLoc(info.lat, info.lng);
          status.textContent = "✓ 已從連結讀到位置";
          status.className = "loc-status ok";
          fillAddr();
        } else {
          status.textContent = info.name
            ? "已讀到店名，位置請用下方搜尋或點地圖設定"
            : store.mode === "demo"
              ? "示範模式無法讀取短網址，請在下方搜尋位置"
              : "讀不到這個連結的位置，請在下方搜尋或點地圖";
          if (info.name || $("#fName").value) {
            $("#fSearch").value = info.name || $("#fName").value;
            doSearch($("#fSearch").value);
          }
        }
      };
      $("#fLink").addEventListener("paste", () => setTimeout(handleLink, 30));
      $("#fLink").addEventListener("change", handleLink);
      $("#fLink").addEventListener("blur", handleLink);
      if (prefillText) handleLink();

      $("#fSave").addEventListener("click", async () => {
        const name = $("#fName").value.trim();
        if (!name) { toast("請輸入店名"); $("#fName").focus(); return; }
        const row = {
          id: p.id, name, address: $("#fAddr").value.trim(), lat: p.lat, lng: p.lng,
          google_url: p.google_url || "", category: p.category || "",
          tags: [...new Set($("#fTags").value.split(/[\s,，、#]+/).map((s) => s.trim()).filter(Boolean))],
          note: $("#fNote").value.trim(),
        };
        if (!row.id) delete row.id;
        if (p.created_by) row.created_by = p.created_by;
        if (p.created_at) row.created_at = p.created_at;
        $("#fSave").disabled = true;
        try {
          const saved = await store.upsertPlace(row);
          closeSheet();
          toast(isNew ? "已新增店家" : "已儲存");
          done?.(saved);
        } catch (e) {
          $("#fSave").disabled = false;
          toast("儲存失敗：" + e.message);
        }
      });
      $("#fDel")?.addEventListener("click", async () => {
        const n = placeStats(p.id).count;
        if (!(await confirmBox(`確定刪除「${esc(p.name)}」？${n ? `<br><small class="muted">${n} 筆用餐紀錄和菜單也會一起刪除</small>` : ""}`, "刪除"))) {
          openPlaceForm(place, done);
          return;
        }
        try {
          await store.deletePlace(p.id);
          toast("已刪除");
          done?.(null);
        } catch (e) {
          toast("刪除失敗：" + e.message);
        }
      });
    }
  );
}

/* ================================================================== */
/* 菜色                                                                */
/* ================================================================== */
export function openDishForm(dish, done) {
  const isNew = !dish.id;
  openSheet(
    `<h2>${isNew ? "加菜色" : "編輯菜色"}</h2>
     <div class="field"><label>菜名 *</label><input class="input" id="dName" value="${esc(dish.name || "")}" /></div>
     <div class="field"><label>價格</label><input class="input" id="dPrice" type="number" inputmode="decimal" value="${esc(dish.price ?? "")}" placeholder="可不填" /></div>
     <div class="field"><label>備註</label><input class="input" id="dNote" value="${esc(dish.note || "")}" placeholder="例如：要去冰、小辣" /></div>
     ${isNew ? `<div class="field"><label>一次加很多道？每行一道，價格用空白隔開</label>
       <textarea class="input" id="dBulk" placeholder="紅燒牛肉麵 220&#10;清燉牛肉麵 240&#10;燙青菜 50"></textarea></div>` : ""}
     <button class="btn primary block" id="dSave">儲存</button>
     ${!isNew ? `<button class="btn block danger" id="dDel" style="margin-top:10px;border:0;background:none">刪除這道菜</button>` : ""}`,
    (el) => {
      const $ = (s) => el.querySelector(s);
      if (isNew) setTimeout(() => $("#dName").focus(), 250);
      $("#dSave").addEventListener("click", async () => {
        const rows = [];
        const name = $("#dName").value.trim();
        if (name) rows.push({ name, price: $("#dPrice").value === "" ? null : +$("#dPrice").value, note: $("#dNote").value.trim() });
        if (isNew) {
          $("#dBulk").value.split("\n").map((s) => s.trim()).filter(Boolean).forEach((line) => {
            const m = line.match(/^(.*?)[\s$＄]*(\d+(?:\.\d+)?)\s*元?$/);
            rows.push(m && m[1].trim() ? { name: m[1].trim(), price: +m[2], note: "" } : { name: line, price: null, note: "" });
          });
        }
        if (!rows.length) { toast("請輸入菜名"); return; }
        $("#dSave").disabled = true;
        try {
          for (const r of rows) {
            await store.upsertDish({ ...(isNew ? {} : { id: dish.id, created_at: dish.created_at }), place_id: dish.place_id, ...r });
          }
          closeSheet();
          toast(rows.length > 1 ? `已加入 ${rows.length} 道菜` : "已儲存");
          done?.();
        } catch (e) {
          $("#dSave").disabled = false;
          toast("儲存失敗：" + e.message);
        }
      });
      $("#dDel")?.addEventListener("click", async () => {
        const n = dishOrderCount(dish.id);
        if (!(await confirmBox(`刪除「${esc(dish.name)}」？${n ? `<br><small class="muted">過去 ${n} 次點餐紀錄裡的這道菜也會移除</small>` : ""}`, "刪除"))) {
          openDishForm(dish, done);
          return;
        }
        await store.deleteDish(dish.id);
        toast("已刪除");
        done?.();
      });
    }
  );
}

/* ================================================================== */
/* 用餐紀錄（今天吃了什麼）                                             */
/* ================================================================== */
export function openVisitForm(visit, done) {
  const isNew = !visit.id;
  const p = db.places.find((x) => x.id === visit.place_id);
  const qty = {};
  if (!isNew) db.visitItems.filter((i) => i.visit_id === visit.id).forEach((i) => (qty[i.dish_id] = (qty[i.dish_id] || 0) + (i.qty || 1)));

  const dishRows = () => {
    const ds = db.dishes
      .filter((d) => d.place_id === p.id)
      .map((d) => ({ d, n: dishOrderCount(d.id) }))
      .sort((a, b) => b.n - a.n || a.d.name.localeCompare(b.d.name, "zh-Hant"));
    if (!ds.length) return `<div class="muted small" style="padding:8px 2px">這家店還沒有菜單，在下面輸入今天點的菜，會自動存進菜單。</div>`;
    return ds.map(({ d, n }) => {
      const q = qty[d.id] || 0;
      return `<div class="order-dish ${q ? "picked" : ""}" data-id="${d.id}">
        <div class="grow" data-toggle>
          <div class="name" style="font-weight:600">${esc(d.name)}</div>
          <div class="small muted">${d.price != null ? "$" + esc(d.price) + " · " : ""}點過 ${n} 次</div>
        </div>
        <div class="stepper ${q ? "" : "zero"}">
          <button type="button" data-d="-1" aria-label="減少">−</button><span class="q">${q}</span><button type="button" data-d="1" aria-label="增加">＋</button>
        </div>
      </div>`;
    }).join("");
  };

  openSheet(
    `<h2>${isNew ? "今天吃了什麼？" : "編輯紀錄"}</h2>
     <div class="row" style="margin:-6px 0 14px"><span class="tag cat">${catEmoji(p.category)} ${esc(p.name)}</span></div>
     <div class="field"><label>日期</label><input class="input" type="date" id="vDate" value="${visit.visited_on || todayStr()}" max="${todayStr()}" /></div>
     <div class="field"><label>點了哪些（點一下勾選，＋− 調整份數）</label>
       <div class="card" id="vDishes" style="padding:4px 10px">${dishRows()}</div>
     </div>
     <div class="field"><label>加一道新的菜</label>
       <div class="inline-add">
         <input class="input" id="vNew" placeholder="菜名" />
         <input class="input price" id="vNewPrice" type="number" inputmode="decimal" placeholder="價格" />
         <button type="button" class="btn sm" id="vAdd" style="height:46px">加入</button>
       </div>
     </div>
     <div class="field"><label>備註</label><textarea class="input" id="vNote" placeholder="今天好吃嗎？有什麼要記得的？">${esc(visit.note || "")}</textarea></div>
     <button class="btn primary block" id="vSave">儲存紀錄</button>
     ${!isNew ? `<button class="btn block danger" id="vDel" style="margin-top:10px;border:0;background:none">刪除這筆紀錄</button>` : ""}`,
    (el) => {
      const $ = (s) => el.querySelector(s);
      const redraw = () => { $("#vDishes").innerHTML = dishRows(); };
      $("#vDishes").addEventListener("click", (e) => {
        const row = e.target.closest(".order-dish");
        if (!row) return;
        const id = row.dataset.id;
        const b = e.target.closest("[data-d]");
        if (b) qty[id] = Math.max(0, (qty[id] || 0) + +b.dataset.d);
        else if (e.target.closest("[data-toggle]")) qty[id] = qty[id] ? 0 : 1;
        else return;
        redraw();
      });
      const addNew = async () => {
        const name = $("#vNew").value.trim();
        if (!name) return;
        const exist = db.dishes.find((d) => d.place_id === p.id && d.name === name);
        try {
          const d = exist || (await store.upsertDish({ place_id: p.id, name, price: $("#vNewPrice").value === "" ? null : +$("#vNewPrice").value, note: "" }));
          qty[d.id] = (qty[d.id] || 0) + 1;
          $("#vNew").value = "";
          $("#vNewPrice").value = "";
          redraw();
          $("#vNew").focus();
        } catch (e) {
          toast("加入失敗：" + e.message);
        }
      };
      $("#vAdd").addEventListener("click", addNew);
      $("#vNew").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addNew(); } });

      $("#vSave").addEventListener("click", async () => {
        if ($("#vNew").value.trim()) await addNew();
        const items = Object.entries(qty).filter(([, q]) => q > 0).map(([dish_id, q]) => ({ dish_id, qty: q }));
        const row = { place_id: p.id, visited_on: $("#vDate").value || todayStr(), note: $("#vNote").value.trim() };
        if (!isNew) Object.assign(row, { id: visit.id, created_by: visit.created_by, created_at: visit.created_at });
        $("#vSave").disabled = true;
        try {
          await store.saveVisit(row, items);
          closeSheet();
          toast(isNew ? "已記錄！記得幫今天的菜打星 ⭐" : "已儲存");
          done?.();
        } catch (e) {
          $("#vSave").disabled = false;
          toast("儲存失敗：" + e.message);
        }
      });
      $("#vDel")?.addEventListener("click", async () => {
        if (!(await confirmBox(`刪除 ${fmtDate(visit.visited_on)} 在「${esc(p.name)}」的紀錄？`, "刪除"))) {
          openVisitForm(visit, done);
          return;
        }
        await store.deleteVisit(visit.id);
        toast("已刪除");
        done?.();
      });
    }
  );
}

/** 從「紀錄」頁新增：先選店家 */
export function openPickPlace(done) {
  const rows = db.places
    .map((p) => ({ p, s: placeStats(p.id) }))
    .sort((a, b) => (b.s.last || "").localeCompare(a.s.last || "") || b.s.count - a.s.count);
  openSheet(
    `<h2>在哪裡吃？</h2>
     <input class="search" id="pq" type="search" placeholder="搜尋店家" />
     <div id="pl" style="margin-top:10px"></div>
     <button class="btn block" id="pNew" style="margin-top:12px">＋ 新的店家</button>`,
    (el) => {
      const draw = () => {
        const q = el.querySelector("#pq").value.trim().toLowerCase();
        const list = rows.filter(({ p }) => !q || p.name.toLowerCase().includes(q));
        el.querySelector("#pl").innerHTML = list.length
          ? `<div class="card" style="padding:2px 12px">${list.map(({ p, s }) => `
            <div class="list-row" data-id="${p.id}" style="cursor:pointer">
              <span style="font-size:22px">${catEmoji(p.category)}</span>
              <div class="grow"><b>${esc(p.name)}</b><div class="small muted">${s.count ? `上次 ${agoText(s.last)}` : "還沒去過"}</div></div>
            </div>`).join("")}</div>`
          : `<div class="muted small" style="padding:8px">找不到，按下面新增</div>`;
        el.querySelectorAll("[data-id]").forEach((r) =>
          r.addEventListener("click", () => openVisitForm({ place_id: r.dataset.id }, done))
        );
      };
      draw();
      el.querySelector("#pq").addEventListener("input", draw);
      el.querySelector("#pNew").addEventListener("click", () =>
        openPlaceForm(null, (p) => p && openVisitForm({ place_id: p.id }, done))
      );
    }
  );
}
