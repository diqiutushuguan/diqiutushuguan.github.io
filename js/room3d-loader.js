/* ============================================================
   3D 层入口

   首帧之前由 index.html 里的内联脚本探测 WebGL 并给 <body> 加
   is-room-pending（页面先压黑，避免白 → 黑闪烁），同时把结果写进
   window.__fuutoRoomState。这里只负责把 room3d.js 拉起来，并在失败时
   把状态改回 off，让页面退回白色 CSS 外观。
   ============================================================ */

(function () {
  "use strict";

  function off() {
    document.body.classList.remove("is-room-pending", "has-room3d");
    window.__fuutoRoomState = "off";
    window.dispatchEvent(new CustomEvent("fuuto:room-off", { detail: {} }));
  }

  if (window.__fuutoRoomState !== "pending") {
    off();
    return;
  }

  import("./room3d.js").catch(function (error) {
    if (window.__fuutoRoomState === "ready") return;
    if (window.console && console.warn) console.warn("[room3d] 模块载入失败：", error);
    off();
  });
})();
