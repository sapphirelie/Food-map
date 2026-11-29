// 資料層：Supabase（全家共用）或示範模式（localStorage，只存在這台裝置）
const CFG = window.FOODMAP_CONFIG || {};
const DEMO_KEY = "foodmap-demo-v1";

export const db = {
  members: [],
  places: [],
  dishes: [],
  visits: [],
  visitItems: [],
  placeRatings: [],
  dishRatings: [],
};
export const me = { id: null, email: null, name: "", isOwner: false };

const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
const nowIso = () => new Date().toISOString();

function replaceIn(arr, row, key = "id") {
  const i = arr.findIndex((r) => r[key] === row[key]);
  if (i >= 0) arr[i] = row;
  else arr.push(row);
}

/* ------------------------------------------------------------------ */
/* 示範模式                                                            */
/* ------------------------------------------------------------------ */
function demoSeed() {
  const today = new Date();
  const d = (n) => {
    const t = new Date(today);
    t.setDate(t.getDate() - n);
    return t.toISOString().slice(0, 10);
  };
  const P = (id, name, address, lat, lng, category, tags, note = "") => ({
    id, name, address, lat, lng, category, tags, note, google_url: "", created_by: "demo-me", created_at: nowIso(),
  });
  const places = [
    P("p1", "阿婆麵線", "台北市大同區民生西路", 25.0573, 121.5135, "小吃", ["小孩愛吃", "早午餐"], "大腸要另外加"),
    P("p2", "巷口拉麵", "台北市大安區復興南路一段", 25.0412, 121.5437, "日式", ["排隊"], "平日中午比較好排"),
    P("p3", "老王牛肉麵", "台北市中正區桃源街", 25.0425, 121.5089, "中式", ["請客"]),
    P("p4", "好日子早餐", "台北市信義區松仁路", 25.0352, 121.5683, "早餐", ["早午餐", "近家裡"]),
  ];
  const D = (id, place_id, name, price) => ({ id, place_id, name, price, note: "", created_at: nowIso() });
  const dishes = [
    D("d1", "p1", "大腸麵線(大)", 75), D("d2", "p1", "臭豆腐", 60), D("d3", "p1", "豬血湯", 40),
    D("d4", "p2", "豚骨拉麵", 260), D("d5", "p2", "叉燒飯", 120), D("d6", "p2", "溏心蛋", 30),
    D("d7", "p3", "紅燒牛肉麵", 220), D("d8", "p3", "清燉牛肉麵", 240), D("d9", "p3", "燙青菜", 50),
    D("d10", "p4", "蘿蔔糕加蛋", 50), D("d11", "p4", "鮪魚蛋餅", 45), D("d12", "p4", "大冰奶", 35),
  ];
  const visits = [];
  const visitItems = [];
  const V = (n, place_id, items, note = "") => {
    const id = "v" + (visits.length + 1);
    visits.push({ id, place_id, visited_on: d(n), note, created_by: "demo-me", created_at: nowIso() });
    items.forEach(([dish_id, qty]) => visitItems.push({ id: uid(), visit_id: id, dish_id, qty }));
  };
  V(0, "p4", [["d10", 2], ["d12", 2]]);
  V(2, "p2", [["d4", 2], ["d6", 2]], "湯頭這次偏鹹");
  V(5, "p1", [["d1", 1], ["d2", 1]]);
  V(9, "p4", [["d11", 2], ["d12", 1]]);
  V(16, "p3", [["d7", 2], ["d9", 1]]);
  V(23, "p2", [["d4", 1], ["d5", 1]]);
  V(40, "p1", [["d1", 2], ["d3", 1]]);
  V(80, "p3", [["d8", 1], ["d7", 1]]);
  const R = (place_id, user_id, stars) => ({ place_id, user_id, stars, updated_at: nowIso() });
  const placeRatings = [
    R("p1", "demo-me", 4), R("p2", "demo-me", 5), R("p3", "demo-me", 4), R("p4", "demo-me", 3),
    R("p2", "demo-fam", 4), R("p3", "demo-fam", 5), R("p1", "demo-fam", 5),
  ];
  const DR = (dish_id, user_id, stars) => ({ dish_id, user_id, stars, updated_at: nowIso() });
  const dishRatings = [
    DR("d1", "demo-me", 5), DR("d2", "demo-me", 3), DR("d4", "demo-me", 5), DR("d5", "demo-me", 2),
    DR("d7", "demo-me", 4), DR("d10", "demo-me", 4), DR("d4", "demo-fam", 4),
  ];
  const members = [
    { email: "me@example.com", display_name: "我", is_owner: true, user_id: "demo-me" },
    { email: "family@example.com", display_name: "家人", is_owner: false, user_id: "demo-fam" },
  ];
  return { members, places, dishes, visits, visitItems, placeRatings, dishRatings };
}

const demo = {
  mode: "demo",
  data: null,
  save() {
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(this.data)); } catch (e) { console.warn(e); }
  },
  async init() {
    let raw = null;
    try { raw = localStorage.getItem(DEMO_KEY); } catch (e) {}
    this.data = raw ? JSON.parse(raw) : demoSeed();
    this.save();
    Object.assign(me, { id: "demo-me", email: "me@example.com", name: "我", isOwner: true });
    return { loggedIn: true };
  },
  async loadAll() {
    for (const k of Object.keys(db)) db[k] = this.data[k] || [];
  },
  resetDemo() {
    try { localStorage.removeItem(DEMO_KEY); } catch (e) {}
  },
  async upsertPlace(p) {
    const row = { ...p, id: p.id || uid(), created_by: p.created_by || me.id, created_at: p.created_at || nowIso() };
    replaceIn(db.places, row);
    this.save();
    return row;
  },
  async deletePlace(id) {
    const dishIds = db.dishes.filter((d) => d.place_id === id).map((d) => d.id);
    const visitIds = db.visits.filter((v) => v.place_id === id).map((v) => v.id);
    db.places = this.data.places = db.places.filter((p) => p.id !== id);
    db.dishes = this.data.dishes = db.dishes.filter((d) => d.place_id !== id);
    db.visits = this.data.visits = db.visits.filter((v) => v.place_id !== id);
    db.visitItems = this.data.visitItems = db.visitItems.filter((i) => !visitIds.includes(i.visit_id) && !dishIds.includes(i.dish_id));
    db.placeRatings = this.data.placeRatings = db.placeRatings.filter((r) => r.place_id !== id);
    db.dishRatings = this.data.dishRatings = db.dishRatings.filter((r) => !dishIds.includes(r.dish_id));
    this.save();
  },
  async upsertDish(d) {
    const row = { ...d, id: d.id || uid(), created_at: d.created_at || nowIso() };
    replaceIn(db.dishes, row);
    this.save();
    return row;
  },
  async deleteDish(id) {
    db.dishes = this.data.dishes = db.dishes.filter((d) => d.id !== id);
    db.visitItems = this.data.visitItems = db.visitItems.filter((i) => i.dish_id !== id);
    db.dishRatings = this.data.dishRatings = db.dishRatings.filter((r) => r.dish_id !== id);
    this.save();
  },
  async saveVisit(v, items) {
    const row = { ...v, id: v.id || uid(), created_by: v.created_by || me.id, created_at: v.created_at || nowIso() };
    replaceIn(db.visits, row);
    db.visitItems = this.data.visitItems = db.visitItems
      .filter((i) => i.visit_id !== row.id)
      .concat(items.map((i) => ({ id: uid(), visit_id: row.id, dish_id: i.dish_id, qty: i.qty })));
    this.save();
    return row;
  },
  async deleteVisit(id) {
    db.visits = this.data.visits = db.visits.filter((v) => v.id !== id);
    db.visitItems = this.data.visitItems = db.visitItems.filter((i) => i.visit_id !== id);
    this.save();
  },
  async ratePlace(place_id, stars) {
    db.placeRatings = this.data.placeRatings = db.placeRatings.filter((r) => !(r.place_id === place_id && r.user_id === me.id));
    if (stars) db.placeRatings.push({ place_id, user_id: me.id, stars, updated_at: nowIso() });
    this.save();
  },
  async rateDish(dish_id, stars) {
    db.dishRatings = this.data.dishRatings = db.dishRatings.filter((r) => !(r.dish_id === dish_id && r.user_id === me.id));
    if (stars) db.dishRatings.push({ dish_id, user_id: me.id, stars, updated_at: nowIso() });
    this.save();
  },
  async addMember(email, display_name) {
    replaceIn(db.members, { email, display_name, is_owner: false, user_id: null }, "email");
    this.save();
  },
  async removeMember(email) {
    db.members = this.data.members = db.members.filter((m) => m.email !== email);
    this.save();
  },
  async renameMe(name) {
    const m = db.members.find((x) => x.user_id === me.id);
    if (m) m.display_name = name;
    me.name = name;
    this.save();
  },
  async resolveMapLink() {
    return null; // 示範模式沒有雲端解析，改由前端解析長網址
  },
};

/* ------------------------------------------------------------------ */
/* Supabase                                                            */
/* ------------------------------------------------------------------ */
const cloud = {
  mode: "cloud",
  sb: null,
  async init() {
    this.sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "foodmap-auth" },
    });
    const { data } = await this.sb.auth.getSession();
    if (!data.session) return { loggedIn: false };
    return this._afterLogin(data.session.user);
  },
  async _afterLogin(user) {
    me.id = user.id;
    me.email = user.email;
    // 綁定 members 名單（第一次登入時把 user_id 寫進去）
    const { data: claimed, error } = await this.sb.rpc("claim_member");
    if (error) throw error;
    if (!claimed) return { loggedIn: true, notMember: true };
    return { loggedIn: true };
  },
  async signIn(email, password) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return this._afterLogin(data.user);
  },
  async signUp(email, password) {
    const { data, error } = await this.sb.auth.signUp({ email, password });
    if (error) throw error;
    if (!data.session) {
      throw new Error("帳號已建立，但 Supabase 還開著「Confirm email」。請管理者到 Authentication → Sign In / Providers → Email 把 Confirm email 關掉後再登入。");
    }
    return this._afterLogin(data.user);
  },
  async signOut() {
    await this.sb.auth.signOut();
  },
  async _all(table) {
    const out = [];
    const size = 1000;
    for (let from = 0; ; from += size) {
      const { data, error } = await this.sb.from(table).select("*").range(from, from + size - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < size) break;
    }
    return out;
  },
  async loadAll() {
    const [members, places, dishes, visits, visitItems, placeRatings, dishRatings] = await Promise.all([
      this._all("members"), this._all("places"), this._all("dishes"), this._all("visits"),
      this._all("visit_items"), this._all("place_ratings"), this._all("dish_ratings"),
    ]);
    Object.assign(db, { members, places, dishes, visits, visitItems, placeRatings, dishRatings });
    const m = members.find((x) => x.user_id === me.id);
    me.name = m?.display_name || (me.email || "").split("@")[0];
    me.isOwner = !!m?.is_owner;
  },
  _check({ data, error }) {
    if (error) throw error;
    return data;
  },
  async upsertPlace(p) {
    const row = { ...p };
    if (!row.id) delete row.id;
    row.updated_at = nowIso();
    const data = this._check(await this.sb.from("places").upsert(row).select().single());
    replaceIn(db.places, data);
    return data;
  },
  async deletePlace(id) {
    this._check(await this.sb.from("places").delete().eq("id", id));
    await this.loadAll();
  },
  async upsertDish(d) {
    const row = { ...d };
    if (!row.id) delete row.id;
    const data = this._check(await this.sb.from("dishes").upsert(row).select().single());
    replaceIn(db.dishes, data);
    return data;
  },
  async deleteDish(id) {
    this._check(await this.sb.from("dishes").delete().eq("id", id));
    db.dishes = db.dishes.filter((d) => d.id !== id);
    db.visitItems = db.visitItems.filter((i) => i.dish_id !== id);
    db.dishRatings = db.dishRatings.filter((r) => r.dish_id !== id);
  },
  async saveVisit(v, items) {
    const row = { ...v };
    if (!row.id) delete row.id;
    const visit = this._check(await this.sb.from("visits").upsert(row).select().single());
    this._check(await this.sb.from("visit_items").delete().eq("visit_id", visit.id));
    let newItems = [];
    if (items.length) {
      newItems = this._check(
        await this.sb.from("visit_items")
          .insert(items.map((i) => ({ visit_id: visit.id, dish_id: i.dish_id, qty: i.qty })))
          .select()
      );
    }
    replaceIn(db.visits, visit);
    db.visitItems = db.visitItems.filter((i) => i.visit_id !== visit.id).concat(newItems);
    return visit;
  },
  async deleteVisit(id) {
    this._check(await this.sb.from("visits").delete().eq("id", id));
    db.visits = db.visits.filter((v) => v.id !== id);
    db.visitItems = db.visitItems.filter((i) => i.visit_id !== id);
  },
  async ratePlace(place_id, stars) {
    if (stars) {
      this._check(await this.sb.from("place_ratings").upsert({ place_id, user_id: me.id, stars, updated_at: nowIso() }));
    } else {
      this._check(await this.sb.from("place_ratings").delete().eq("place_id", place_id).eq("user_id", me.id));
    }
    db.placeRatings = db.placeRatings.filter((r) => !(r.place_id === place_id && r.user_id === me.id));
    if (stars) db.placeRatings.push({ place_id, user_id: me.id, stars });
  },
  async rateDish(dish_id, stars) {
    if (stars) {
      this._check(await this.sb.from("dish_ratings").upsert({ dish_id, user_id: me.id, stars, updated_at: nowIso() }));
    } else {
      this._check(await this.sb.from("dish_ratings").delete().eq("dish_id", dish_id).eq("user_id", me.id));
    }
    db.dishRatings = db.dishRatings.filter((r) => !(r.dish_id === dish_id && r.user_id === me.id));
    if (stars) db.dishRatings.push({ dish_id, user_id: me.id, stars });
  },
  async addMember(email, display_name) {
    const data = this._check(
      await this.sb.from("members").upsert({ email: email.toLowerCase(), display_name }).select().single()
    );
    replaceIn(db.members, data, "email");
  },
  async removeMember(email) {
    this._check(await this.sb.from("members").delete().eq("email", email));
    db.members = db.members.filter((m) => m.email !== email);
  },
  async renameMe(name) {
    this._check(await this.sb.rpc("rename_me", { new_name: name }));
    const m = db.members.find((x) => x.user_id === me.id);
    if (m) m.display_name = name;
    me.name = name;
  },
  async resolveMapLink(url) {
    try {
      const { data, error } = await this.sb.functions.invoke("resolve-place", { body: { url } });
      if (error) return null;
      return data;
    } catch (e) {
      return null;
    }
  },
};

export const store = CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY ? cloud : demo;
