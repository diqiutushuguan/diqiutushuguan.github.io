/* ============================================================
   風都図書館 — ROOM LOADER / 3D 场景按需加载
   ------------------------------------------------------------
   先检查 WebGL，再在页面空闲时加载 Three.js。
   加载失败、WebGL 不可用或带 ?no3d=1 时，保留原来的纯 CSS 舞台。
   ============================================================ */

(function () {
  "use strict";

  if (new URLSearchParams(window.location.search).has("no3d")) return;

  var started = false;

  function start() {
    if (started) return;
    started = true;

    var probe = document.createElement("canvas");
    var gl = null;
    try {
      gl = probe.getContext("webgl2") || probe.getContext("webgl");
    } catch (error) {
      gl = null;
    }
    if (!gl) return;

    var lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();

    import("./room3d.js").catch(function () {
      /* The CSS stage remains the fallback. */
    });
  }

  function schedule() {
    if (started) return;
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(start, { timeout: 1800 });
    } else {
      window.setTimeout(start, 1200);
    }
  }

  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
    window.setTimeout(schedule, 3200);
  }
})();
