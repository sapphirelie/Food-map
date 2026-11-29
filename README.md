# 🍜 我們家的美食地圖

記錄全家喜歡的店、每次點了什麼、評分和統計。放在 GitHub Pages（免費），資料存在 Supabase（免費方案）。

- **店家**：貼 Google 地圖分享連結自動建檔，可設類型、標籤、星等、備註
- **地圖**：圖釘顏色代表評分，可篩選「★4 以上」「這週去過」「指定日期」「還沒去過」
- **紀錄**：按「今天來吃」直接勾選菜單，新打的菜名自動存進菜單
- **評分**：每個人都能打星，管理者的分數是主分數，也會顯示全家平均
- **統計**：最常去的店、最常點的菜、吃最多的類型、好吃但好久沒去、今天吃什麼（隨機抽）
- **Android 分享**：安裝到主畫面後，在 Google 地圖按「分享」可以直接傳給美食地圖

---

## 第一步：放上 GitHub Pages（5 分鐘，先用示範模式試玩）

1. 打開 https://github.com/sapphirelie/Food-map
2. 按 **Add file → Upload files**，把壓縮檔解開後**裡面的所有檔案和資料夾**拖進去（不是拖整個外層資料夾），按 **Commit changes**
3. 到 **Settings → Pages**：
   - Source 選 **Deploy from a branch**
   - Branch 選 **main**、資料夾 **/ (root)** → **Save**
4. 等 1～2 分鐘，打開 **https://sapphirelie.github.io/Food-map/**

這時是「示範模式」：裡面有幾家範例店家，資料只存在你這支手機，可以先試用。

> 💡 Mac 上 `.github` 資料夾預設是隱藏的，可能沒被拖上去。它只負責「每週戳一下 Supabase」，第三步再補也可以（見最下面）。

---

## 第二步：建立 Supabase 資料庫（10 分鐘，全家共用）

### 2-1 建專案
1. 到 https://supabase.com 註冊（可用 GitHub 帳號登入）
2. **New project**：名稱隨意，設一組資料庫密碼（記下來，之後用不太到），Region 選 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)** → Create

### 2-2 建資料表
1. 左邊選單 **SQL Editor → New query**
2. 打開這個專案裡的 `supabase/schema.sql`，整份複製貼上
3. **把最下面的 `YOUR_EMAIL@example.com` 改成你要登入用的 Email**
4. 按 **Run**，看到 Success 就好

### 2-3 登入設定（關掉 Email 驗證）
Supabase 內建的寄信服務只能寄給專案團隊成員，所以這個 App 用「Email + 密碼」登入，不寄信：

1. **Authentication → Sign In / Providers → Email**
2. 把 **Confirm email** 關掉 → Save

### 2-4 把連線資訊貼進 App
1. **Project Settings → API Keys**（或 Data API），複製：
   - **Project URL**（像 `https://xxxx.supabase.co`）
   - **Publishable key**（`sb_publishable_` 開頭；舊專案叫 **anon public** key）
2. 回到 GitHub，打開 `config.js` → 右上鉛筆 ✏️ 編輯，填進去：
   ```js
   SUPABASE_URL: "https://xxxx.supabase.co",
   SUPABASE_ANON_KEY: "sb_publishable_xxxx",
   ```
3. **Commit changes**，等 1 分鐘重新打開網站

> 這把 key 本來就是公開用的，放在網頁裡沒關係。資料有權限保護，不在家庭名單裡的人登入了也看不到。**另一把 secret key 絕對不要貼出來。**

### 2-5 登入、加家人
1. 打開網站 → 選「第一次使用」→ 用剛剛那個 Email 設密碼
2. 右上 ⚙️ **設定 → 家庭成員** → 輸入家人的 Email 和稱呼 → 加入
3. 家人打開網站 → 「第一次使用」→ 用那個 Email 自己設密碼（加進名單後請他們盡快設定）

示範模式時記的資料：在示範模式的「設定 → 匯出備份」，換到雲端版後「匯入備份」。

---

## 第三步（建議）：貼 Google 地圖短網址自動抓位置

手機上 Google 地圖分享出來的是 `maps.app.goo.gl/...` 短網址，網頁本身讀不到，需要一個小小的雲端程式幫忙：

1. Supabase 左邊 **Edge Functions → Deploy a new function → Via Editor**
2. 名稱填 **`resolve-place`**（要一模一樣）
3. 把 `supabase/functions/resolve-place/index.ts` 的內容整份貼上 → **Deploy**
4. 到這個 function 的 **Details / Settings**，把 **Verify JWT** 關掉 → Save

沒做這步也能用：貼連結後會讀到店名，位置用「搜尋」或點地圖設定。

### 每週自動喚醒（避免免費專案被暫停）
Supabase 免費專案一週沒人用會被暫停。如果 `.github/workflows/keepalive.yml` 有上傳成功就不用管；沒有的話：

1. GitHub repo → **Add file → Create new file**
2. 檔名打 `.github/workflows/keepalive.yml`
3. 內容貼上 `setup/keepalive.yml` → Commit
4. 到 **Actions** 分頁，如果有提示要啟用就按啟用；可以點 **keep-supabase-awake → Run workflow** 測一次

（就算真的被暫停，到 Supabase 後台按 **Restore** 就恢復，資料不會不見。）

---

## 加到手機主畫面
- **iPhone**：Safari 打開 → 分享 → 加入主畫面
- **Android**：Chrome 打開 → ⋮ → 加到主畫面 / 安裝應用程式

## 常見問題

**家人忘記密碼？** 到 Supabase → SQL Editor 執行（換成他的 Email 和新密碼）：
```sql
update auth.users set encrypted_password = extensions.crypt('新密碼', extensions.gen_salt('bf'))
where email = '家人的email';
```

**登入後顯示「還沒被加入家庭名單」？** 管理者到「設定 → 家庭成員」加入那個 Email（大小寫沒關係）。

**想改 App 名稱？** 改 `config.js` 的 `APP_NAME`。

**備份？** 設定 → 匯出備份，會下載一個 JSON 檔。免費方案沒有自動備份，建議偶爾匯出一次。

## 檔案說明
| 檔案 | 用途 |
|---|---|
| `index.html`、`css/`、`js/` | App 本體 |
| `config.js` | Supabase 連線設定 |
| `vendor/` | 地圖（Leaflet）和 Supabase 函式庫 |
| `supabase/schema.sql` | 資料庫結構和權限 |
| `supabase/functions/resolve-place/` | 解析 Google 地圖短網址 |
| `.github/workflows/keepalive.yml` | 每週喚醒 Supabase |
