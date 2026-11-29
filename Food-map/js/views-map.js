import { db } from "./store.js";
import { esc, placeRating, displayStars, placeStats, starsHtml, agoText, daysAgo, todayStr, fmtDate } from "./util.js";
import { catEmoji, starColor } from "./ui.js";

export const DEFAULT_CENTER = [25.0418, 121.5436]; // 台北

export function addTiles(map) {
  L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    maxZoom: 19,
    subdomains: "abcd",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  }).addTo(map);
}

export function pinIcon(place, withLabel = true) {
  const s = displayStars(placeRating(place.id));
  return L.divIcon({
    className: "",
    html: `<div class="pin" style="background:${starColor(s)}"><span>${catEmoji(place.category)}</span></div>${
      withLabel ? `<div class="pin-label">${esc(place.name)}</div>` : ""
    }`,
    iconSize: [34, 34],
    iconAnchor: [17, 40],
    popupAnchor: [0, -38],
  });
}

let mapView = { center: null, zoom: null };
let filter = { mode: "all", date: todayStr() };
let mapInstance = null;

export function destroyMap() {
  if (mapInstance) {
    mapView = { center: mapInstance.getCenter(), zoom: mapInstance.getZoom() };
    mapInstance.remove();
    mapInstance = null;
  }
}

function filteredPlaces() {
  const withLoc = db.places.filter((p) => p.lat != null && p.lng != null);
  const visitedIn = (pred) => {
    const ids = new Set(db.visits.filter(pred).map((v) => v.place_id));
    return withLoc.filter((p) => ids.has(p.id));
  };
  switch (filter.mode) {
    case "top":
      return withLoc.filter((p) => displayStars(placeRating(p.id)) >= 4);
    case "never":
      return withLoc.filter((p) => placeStats(p.id).count === 0);
    case "week":
      return visitedIn((v) => daysAgo(v.visited_on) < 7);
    case "month":
      return visitedIn((v) => daysAgo(v.visited_on) < 30);
    case "date":
      return visitedIn((v) => v.visited_on === filter.date);
    default:
      return withLoc;
  }
}

export function renderMap(el) {
  const modes = [
    ["all", "全部"], ["top", "★4 以上"], ["week", "這週去過"], ["month", "這個月"], ["date", "指定日期"], ["never", "還沒去過"],
  ];
  el.innerHTML = `
    <div class="map-wrap">
      <div id="map"></div>
      <div class="map-filters">
        <div class="chips">${modes
          .map(([k, t]) => `<button class="chip ${filter.mode === k ? "on" : ""}" data-mode="${k}">${t}</button>`)
          .join("")}</div>
        <div class="map-date" ${filter.mode === "date" ? "" : "hidden"}>
          <button class="chip" data-day="-1">‹</button>
          <input type="date" id="mapDate" value="${filter.date}" max="${todayStr()}" />
          <button class="chip" data-day="1">›</button>
        </div>
        <div class="map-date"><span class="info" id="mapInfo"></span></div>
      </div>
      <button class="locate-btn" id="locateBtn" aria-label="我的位置">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3 M12 19v3 M2 12h3 M19 12h3"/><circle cx="12" cy="12" r="7.5"/></svg>
      </button>
    </div>`;

  destroyMap();
  const map = (mapInstance = L.map("map", { zoomControl: false, attributionControl: true }));
  addTiles(map);
  L.control.zoom({ position: "bottomleft" }).addTo(map);

  const list = filteredPlaces();
  const group = L.featureGroup().addTo(map);
  list.forEach((p) => {
    const st = placeStats(p.id);
    const r = placeRating(p.id);
    const dayVisit = filter.mode === "date" ? db.visits.filter((v) => v.place_id === p.id && v.visited_on === filter.date) : [];
    const m = L.marker([p.lat, p.lng], { icon: pinIcon(p) }).addTo(group);
    m.bindPopup(
      `<div class="popup">
        <h4>${esc(p.name)}</h4>
        ${starsHtml(displayStars(r))}
        <div class="meta">${esc(p.category || "")}${p.category ? " · " : ""}${
          st.count ? `去過 ${st.count} 次 · 上次 ${agoText(st.last)}` : "還沒去過"
        }${dayVisit.length ? `<br>這天：${dayVisit.map((v) => esc(itemsText(v.id))).join("；")}` : ""}</div>
        <a class="btn sm primary" href="#/place/${p.id}">查看店家</a>
      </div>`
    );
  });

  const info = el.querySelector("#mapInfo");
  const noLoc = db.places.length - db.places.filter((p) => p.lat != null).length;
  if (filter.mode === "date") info.textContent = list.length ? `${fmtDate(filter.date)} 去了 ${list.length} 家` : `${fmtDate(filter.date)} 沒有紀錄`;
  else info.textContent = `${list.length} 家店${noLoc && filter.mode === "all" ? `（${noLoc} 家還沒設定位置）` : ""}`;

  const refit = () => {
    if (list.length) map.fitBounds(group.getBounds().pad(0.25), { maxZoom: 16 });
    else map.setView(DEFAULT_CENTER, 13);
  };
  if (mapView.center && filter._keep) map.setView(mapView.center, mapView.zoom);
  else refit();
  filter._keep = true;

  const toggleLabels = () => el.querySelector("#map").classList.toggle("no-labels", map.getZoom() < 14);
  map.on("zoomend", toggleLabels);
  toggleLabels();

  el.querySelectorAll("[data-mode]").forEach((b) =>
    b.addEventListener("click", () => {
      filter.mode = b.dataset.mode;
      filter._keep = false;
      renderMap(el);
    })
  );
  el.querySelectorAll("[data-day]").forEach((b) =>
    b.addEventListener("click", () => {
      const [y, m, d] = filter.date.split("-").map(Number);
      const t = new Date(y, m - 1, d + +b.dataset.day);
      const s = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
      if (s > todayStr()) return;
      filter.date = s;
      filter._keep = false;
      renderMap(el);
    })
  );
  const di = el.querySelector("#mapDate");
  di?.addEventListener("change", () => {
    if (!di.value) return;
    filter.date = di.value;
    filter._keep = false;
    renderMap(el);
  });

  let meMarker = null;
  el.querySelector("#locateBtn").addEventListener("click", () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ll = [pos.coords.latitude, pos.coords.longitude];
        if (meMarker) meMarker.remove();
        meMarker = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#2f7cf6", fillOpacity: 1 }).addTo(map);
        map.setView(ll, 15);
      },
      () => alert("無法取得位置，請確認瀏覽器有允許定位。"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  setTimeout(() => map.invalidateSize(), 50);
}

export function itemsText(visitId) {
  return db.visitItems
    .filter((i) => i.visit_id === visitId)
    .map((i) => {
      const d = db.dishes.find((x) => x.id === i.dish_id);
      return d ? d.name + (i.qty > 1 ? ` ×${i.qty}` : "") : null;
    })
    .filter(Boolean)
    .join("、");
}
