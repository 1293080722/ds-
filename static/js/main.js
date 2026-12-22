/* Application entry point. All page modules register themselves before boot. */
(function () {
  "use strict";
  function start() {
    if (window.TZ && typeof window.TZ.boot === "function") {
      window.TZ.boot().catch((err) => {
        console.error("Application boot failed:", err);
        const view = document.getElementById("view");
        if (view) {
          view.innerHTML = `<div class="page"><div class="page-inner"><div class="card error-block"><h3>应用启动失败</h3><p>${window.TZ && window.TZ.esc ? window.TZ.esc(window.TZ.errMessage(err)) : "请刷新页面重试"}</p><button class="btn" onclick="location.reload()">重新加载</button></div></div></div>`;
        }
      });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
