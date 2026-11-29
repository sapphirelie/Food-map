// 共用 UI：底部表單（sheet）、確認框、分類圖示
const EMOJI = {
  中式: "🥢", 台式小吃: "🍢", 日式: "🍣", 韓式: "🥘", "泰式/東南亞": "🍛", 西式: "🍝",
  火鍋: "🍲", 燒烤: "🍖", 早餐: "🍳", 甜點飲料: "🧋", 咖啡: "☕", 其他: "🍽️",
};
export const catEmoji = (c) => EMOJI[c] || "🍽️";

const COLORS = ["#cfc3b8", "#cfc3b8", "#f0b45a", "#f08f4a", "#e2553b", "#c0392b"];
export const starColor = (n) => COLORS[Math.round(n || 0)];

let onCloseCb = null;
export function openSheet(html, mount, onClose) {
  const wrap = document.getElementById("sheetWrap");
  const body = document.getElementById("sheetBody");
  body.innerHTML = html;
  wrap.hidden = false;
  wrap.querySelector(".sheet").scrollTop = 0;
  document.body.style.overflow = "hidden";
  onCloseCb = onClose || null;
  if (mount) mount(body);
}
export function closeSheet() {
  const wrap = document.getElementById("sheetWrap");
  if (wrap.hidden) return;
  wrap.hidden = true;
  document.getElementById("sheetBody").innerHTML = "";
  document.body.style.overflow = "";
  const cb = onCloseCb;
  onCloseCb = null;
  if (cb) cb();
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeSheet();
});

export function confirmBox(message, okText = "確定", danger = true) {
  return new Promise((resolve) => {
    let answered = false;
    openSheet(
      `<h2>${message}</h2>
       <div class="btn-row" style="margin-top:8px">
         <button class="btn" data-no>取消</button>
         <button class="btn ${danger ? "primary" : "primary"}" data-yes>${okText}</button>
       </div>`,
      (el) => {
        el.querySelector("[data-no]").onclick = () => { answered = true; closeSheet(); resolve(false); };
        el.querySelector("[data-yes]").onclick = () => { answered = true; closeSheet(); resolve(true); };
      },
      () => { if (!answered) resolve(false); }
    );
  });
}

/** 綁定星星輸入：點同一顆再點一次 = 清除 */
export function bindStarInputs(root, onChange) {
  root.querySelectorAll(".star-input").forEach((wrap) => {
    wrap.addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-star]");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const cur = wrap.querySelectorAll("button.on").length;
      const n = +b.dataset.star;
      const val = n === cur ? 0 : n;
      wrap.querySelectorAll("button").forEach((x) => x.classList.toggle("on", +x.dataset.star <= val));
      await onChange(wrap, val);
    });
  });
}
