/* 自定义选股：高保真复刻原站访客态；登录后使用公开快照在本地执行条件筛选。
   条件、已保存策略与运行历史仅保存在当前浏览器 / 当前账号键下，不上传。 */
(function () {
  "use strict";
  const TZ = window.TZ;
  if (!TZ) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = TZ.esc;
  const num = (v) => v === null || v === undefined || v === "" ? NaN : Number(v);
  const fmt = (v, d = 2) => Number.isFinite(num(v)) ? num(v).toFixed(d) : "—";
  const intFmt = (v) => Number.isFinite(num(v)) ? Math.round(num(v)).toLocaleString("zh-CN") : "—";
  const FIELDS = [
    ["financial_score", "财务评分", "≥", 60, 0, 100],
    ["score", "策略评分", "≥", 50, 0, 100],
    ["close", "现价（元）", "≥", 10, 0, 100000],
    ["latest_change_pct", "最新涨跌幅（%）", "≥", 0, -100, 100],
    ["circ_shares", "流通股本（亿股）", "≤", 100, 0, 100000],
  ];
  const OPS = ["≥", "≤", ">", "<", "="];
  function todayText() { return "2026/12/22"; }
  function defaultState() {
    return { market: "A股", objects: ["stock"], match: "all", date: todayText(), conditions: [], strategy: "临时选股", saved: [], history: [], result: null, lastResultKey: null };
  }
  function storageKey(user) { return `tz_custom_screener_${user && user.id || "guest"}_v1`; }
  function loadState(user) {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey(user)) || "null");
      if (raw && typeof raw === "object") return Object.assign(defaultState(), raw, { result: null });
    } catch (_) { /* ignore malformed local state */ }
    return defaultState();
  }
  function persist(user, state) {
    try {
      const copy = Object.assign({}, state);
      delete copy.result;
      localStorage.setItem(storageKey(user), JSON.stringify(copy));
    } catch (_) { /* private mode / quota: keep in-memory state */ }
  }
  function condText(c) { return `${c.label} ${c.op} ${c.value}`; }
  function compare(v, op, target) {
    v = num(v); target = num(target);
    if (!Number.isFinite(v) || !Number.isFinite(target)) return false;
    if (op === "≥") return v >= target;
    if (op === "≤") return v <= target;
    return op === ">" ? v > target : op === "<" ? v < target : v === target;
  }
  function jsonArray(v) { return Array.isArray(v) ? v : []; }

  function renderCustomScreener(ctx) {
    TZ.setTitle("自定义选股");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const user = TZ.state.user;
    let state = loadState(user);
    const page = document.createElement("div");
    page.className = "cs-page";
    ctx.root.innerHTML = "";
    ctx.root.appendChild(page);

    function save() { persist(user, state); }
    function objectLabel(code) { return { stock: "股票", etf: "ETF", hot: "热门概念", industry: "行业", concept: "概念" }[code] || code; }
    function shellHtml() {
      const guest = !user;
      const result = state.result;
      const condHtml = state.conditions.length ? `<div class="cs-cond-list">${state.conditions.map((c, i) => `<div class="cs-cond-row"><span class="cs-cond-index">${i + 1}</span><span class="cs-cond-text">${esc(condText(c))}</span><button type="button" class="cs-cond-del" data-cs-del-cond="${i}" aria-label="删除条件">${TZ.icon("trash", 13)}</button></div>`).join("")}<span class="muted">${state.match === "all" ? "以上条件全部满足" : "以上条件满足任意一项"}</span></div>` : "";
      const resultHtml = result ? resultTableHtml(result) : `<div class="cs-results" id="csResults"><h3>选股结果</h3>
        ${guest ? `<p>登录后查看选股结果及历史记录。</p>` : state.history.length ? `<p>暂无本次结果。可载入一条历史记录，或调整条件后重新运行筛选。</p>` : `<p>设置筛选条件后点击「运行筛选」，将在本地保存的公开快照上执行。</p>`}</div>`;
      return `<div class="cs-shell">
        <div class="cs-top"><a class="cs-back" href="#/screener">${TZ.icon("chevronLeft", 14)} 返回</a><div class="cs-heading">${TZ.icon("sliders", 19)}<h1>自定义选股</h1></div></div>
        <section class="cs-panel"><div class="cs-panel-inner">
          ${guest ? `<div class="cs-login-banner"><span>登录后可设置筛选条件、运行选股并保存结果。</span><button type="button" class="btn btn-primary" data-cs-login="1">登录后使用</button></div>` : `<div class="cs-login-banner"><span>${TZ.icon("shield", 14)} 已登录：${esc(user.nickname || user.email || "本地用户")}。条件与历史仅保存在当前账号的本地浏览器中，使用公开策略快照执行。</span>${state.history.length ? `<button type="button" class="btn" data-cs-history="1">历史记录（${state.history.length}）</button>` : ""}</div>`}
          <div class="cs-strategy-row"><label>策略</label>
            <button type="button" class="cs-pill ${state.strategy === "临时选股" ? "active" : ""}" data-cs-strategy="临时选股">临时选股</button>
            ${state.saved.map((s) => `<button type="button" class="cs-pill ${state.strategy === s.name ? "active" : ""}" data-cs-strategy="${esc(s.name)}">${esc(s.name)}</button>`).join("")}
            <div class="cs-date-group"><span>${TZ.icon("calendar", 14)} 基准日</span><button type="button" class="cs-date-btn" data-cs-date="-1" ${guest ? "disabled" : ""} aria-label="前一交易日">‹</button><input class="cs-date-input" id="csDate" type="text" value="${esc(state.date)}" aria-label="基准日" ${guest ? "disabled" : ""}><button type="button" class="cs-date-btn" data-cs-date="1" ${guest ? "disabled" : ""} aria-label="后一交易日">›</button><button type="button" class="cs-date-btn" data-cs-date="latest" ${guest ? "disabled" : ""}>最新</button></div>
          </div>
          <div class="cs-tip">A股当日行情及指标通常于北京时间 17:00 后更新完整，建议届时运行筛选。</div>
          <div class="cs-filter" id="csFilter">
            <div class="cs-filter-head"><span>${TZ.icon("sliders", 14)} 筛选设置</span><button type="button" data-cs-collapse="1">收起 ⌃</button></div>
            <div class="cs-filter-body">
              <div class="cs-filter-row"><span>市场</span><select class="cs-select" id="csMarket" aria-label="市场" ${guest ? "disabled" : ""}><option ${state.market === "A股" ? "selected" : ""}>A股</option><option ${state.market === "美股" ? "selected" : ""}>美股</option><option ${state.market === "港股" ? "selected" : ""}>港股</option></select>
                <span class="cs-sub">筛选对象</span><div class="cs-checks">${[["stock", "股票"], ["etf", "ETF"], ["hot", "热门概念"], ["industry", "行业"], ["concept", "概念"]].map(([k, label]) => `<label class="cs-check ${state.objects.includes(k) ? "active" : ""}"><input type="checkbox" data-cs-object="${k}" ${state.objects.includes(k) ? "checked" : ""} ${guest ? "disabled" : ""}>${label}</label>`).join("")}</div></div>
              <div class="cs-filter-row"><span>筛选条件</span><span class="cs-sub">满足</span><select class="cs-select" id="csMatch" aria-label="条件组合方式" ${guest ? "disabled" : ""}><option value="all" ${state.match === "all" ? "selected" : ""}>全部条件</option><option value="any" ${state.match === "any" ? "selected" : ""}>任意条件</option></select></div>
              ${condHtml || `<div class="cs-rule-ph">点击“添加条件”选择指标${guest ? "（登录后可用）" : ""}。</div>`}
              <div class="cs-cond-actions"><button type="button" class="btn" data-cs-add-cond="1" ${guest ? "disabled" : ""}>＋ 添加条件</button><button type="button" class="btn" data-cs-add-group="1" ${guest ? "disabled" : ""}>＋ 添加条件组</button></div>
              <div class="cs-actions"><button type="button" class="btn btn-primary" data-cs-run="1" ${guest ? "disabled" : ""}>▷ 运行筛选</button><button type="button" class="btn" data-cs-save="1" ${guest ? "disabled" : ""}>${TZ.icon("save", 14)} 保存策略</button>${state.saved.length ? `<button type="button" class="btn btn-ghost" data-cs-delete-saved="1" ${guest ? "disabled" : ""}>删除当前策略</button>` : ""}</div>
            </div>
          </div>
          <div class="cs-explain"><b>条件说明　${state.conditions.length ? state.conditions.map(condText).map(esc).join("；") : "尚未添加条件"}</b>
            ${state.conditions.length ? `匹配方式：${state.match === "all" ? "全部条件同时满足" : "任意条件满足一项"}。` : "点击“添加条件”选择指标。"}<br>数据口径：在本地最新公开策略快照上执行；热门概念、行业、概念等对象若暂无公开成分快照，将回退到 A 股股票池。
          </div>
          ${resultHtml}
        </div></section>
      </div>`;
    }
    function resultTableHtml(result) {
      if (!result.items || !result.items.length) return `<div class="cs-results" id="csResults"><h3>选股结果</h3><p>没有符合当前条件的标的。请放宽条件后重试；本结果仅用于本地演示，不构成投资建议。</p></div>`;
      return `<div class="cs-results" id="csResults"><h3>选股结果 <span class="muted" style="font-weight:400;font-size:12px">· ${esc(result.date || state.date)} · 共 ${result.items.length} 只符合条件</span></h3>
        <div class="cs-table-wrap"><table class="cs-table"><thead><tr><th>代码</th><th>名称</th><th>行业</th><th class="num">现价</th><th class="num">最新涨跌</th><th class="num">策略评分</th><th class="num">财务评分</th><th>操作</th></tr></thead><tbody>
          ${result.items.map((it) => `<tr><td><a href="#/kline/${esc(it.symbol)}">${esc(it.symbol)}</a></td><td><b>${esc(it.name || it.symbol)}</b></td><td>${esc(it.industry || "—")}</td><td class="num">${fmt(it.close ?? it.price)}</td><td class="num ${num(it.latest_change_pct) > 0 ? "up" : num(it.latest_change_pct) < 0 ? "down" : ""}">${num(it.latest_change_pct) > 0 ? "+" : ""}${fmt(it.latest_change_pct)}%</td><td class="num">${fmt(it.score ?? it.screen_score, 1)}</td><td class="num">${fmt(it.financial_score, 1)}</td><td><button type="button" class="link-btn" data-cs-watch="${esc(it.symbol)}">＋ 自选</button></td></tr>`).join("")}
        </tbody></table></div></div>`;
    }
    function render() { page.innerHTML = shellHtml(); bind(); }
    function refreshFilterArea() {
      // Re-render keeps the visitor view consistent with the active strategy / saved chips.
      render();
    }
    function openAddCondition() {
      TZ.openModal({
        title: "添加筛选条件",
        size: "sm",
        body: `<form id="csCondForm" class="cs-cond-form"><p class="muted" style="margin-top:0;font-size:12px">选择指标、比较方式与阈值，可连续添加多个条件。</p>
          <div class="cs-modal-grid"><label class="cs-modal-field"><span>指标</span><select name="field" id="csCondField">${FIELDS.map(([k, label, , , ,], i) => `<option value="${i}">${esc(label)}</option>`).join("")}</select></label>
          <label class="cs-modal-field"><span>比较方式</span><select name="op" id="csCondOp">${OPS.map((o) => `<option ${o === "≥" ? "selected" : ""}>${o}</option>`).join("")}</select></label>
          <label class="cs-modal-field cs-modal-full"><span>阈值</span><input type="number" step="any" name="value" id="csCondValue" value="60" required></label></div></form>`,
        footer: `<button type="button" class="btn" data-m="cancel">取消</button><button type="button" class="btn btn-primary" data-m="add">添加条件</button>`,
        onMount(el, close) {
          const field = $("#csCondField", el), value = $("#csCondValue", el), op = $("#csCondOp", el);
          field.addEventListener("change", () => { const f = FIELDS[Number(field.value)]; value.value = f[3]; op.value = f[2]; });
          el.querySelector('[data-m="cancel"]').onclick = close;
          el.querySelector('[data-m="add"]').onclick = () => {
            if (value.value === "" || !Number.isFinite(num(value.value))) { TZ.toast("请输入有效的阈值", "error"); value.focus(); return; }
            const f = FIELDS[Number(field.value)];
            state.conditions.push({ key: f[0], label: f[1], op: op.value, value: num(value.value) });
            save(); close(); render();
          };
          setTimeout(() => value.focus(), 20);
        },
      });
    }
    async function runScreen() {
      if (!user) return TZ.requireLogin("/custom-screener");
      const results = $("#csResults", page);
      if (results) results.setAttribute("aria-busy", "true");
      try {
        const [strategies, latest] = await Promise.all([
          TZ.api("/api/screener/strategies", { signal: ac.signal }),
          TZ.api("/api/screener/strategy-renko/latest", { signal: ac.signal }),
        ]);
        if (!alive) return;
        let items = jsonArray(latest.items);
        // Keep the snapshot bounded and deterministic. Conditions apply to common numeric fields.
        if (state.conditions.length) {
          items = items.filter((it) => {
            const checks = state.conditions.map((c) => compare(it[c.key], c.op, c.value));
            return state.match === "any" ? checks.some(Boolean) : checks.every(Boolean);
          });
        }
        const run = { id: Date.now(), date: latest.data_date || state.date, strategy: state.strategy, objects: state.objects.slice(), conditions: state.conditions.map((c) => Object.assign({}, c)), match: state.match, count: items.length, items };
        state.result = run;
        state.history.unshift({ id: run.id, at: new Date().toISOString(), date: run.date, count: run.count, strategy: run.strategy, conditions: run.conditions, match: run.match, objects: run.objects });
        state.history = state.history.slice(0, 20);
        state.lastResultKey = lateralKey();
        save(); render();
        if (latest.items && latest.items.length) TZ.toast(`筛选完成：${latest.items.length} 只股票 → ${items.length} 只符合条件`, "success");
      } catch (err) {
        if (!alive) return;
        if (results) results.removeAttribute("aria-busy");
        TZ.toast(`筛选失败：${TZ.errMessage(err)}`, "error");
      }
    }
    function lateralKey() { return `${state.date}|${state.match}|${state.conditions.map(condText).join("&")}|${state.objects.join(",")}`; }
    function openSaveStrategy() {
      const currentName = state.strategy && state.strategy !== "临时选股" ? state.strategy : "";
      TZ.openModal({
        title: "保存选股策略", size: "sm",
        body: `<label class="cs-modal-field"><span>策略名称</span><input id="csStrategyName" maxlength="24" placeholder="例如：低估值高财务评分" value="${esc(currentName)}"></label><p class="muted" style="font-size:12px;line-height:1.7;margin-bottom:0">将保存当前条件、匹配方式、筛选对象与基准日。策略仅保存在当前浏览器，可在「策略」栏快速载入。</p>`,
        footer: `<button type="button" class="btn" data-m="cancel">取消</button><button type="button" class="btn btn-primary" data-m="save">保存策略</button>`,
        onMount(el, close) {
          el.querySelector('[data-m="cancel"]').onclick = close;
          el.querySelector('[data-m="save"]').onclick = () => {
            const input = $("#csStrategyName", el), name = input.value.trim();
            if (!name) { TZ.toast("请填写策略名称", "error"); input.focus(); return; }
            if (name === "临时选股") { TZ.toast("请使用其它名称", "error"); return; }
            const saved = { name, objects: state.objects.slice(), match: state.match, date: state.date, conditions: state.conditions.map((c) => Object.assign({}, c)) };
            const idx = state.saved.findIndex((s) => s.name === name);
            if (idx >= 0) state.saved[idx] = saved; else state.saved.push(saved);
            state.strategy = name; save(); close(); refreshFilterArea();
            TZ.toast(`策略「${name}」已保存`, "success");
          };
          setTimeout(() => $("#csStrategyName", el).focus(), 20);
        },
      });
    }
    function openHistory() {
      TZ.openModal({
        title: "选股历史记录", size: "wide",
        body: state.history.length ? `<div class="cs-history-list">${state.history.map((h) => `<div class="cs-history-item"><div><b>${esc(h.strategy || "临时选股")}</b><small>${new Date(h.at).toLocaleString("zh-CN", { hour12: false })} · 基准日 ${esc(h.date || "—")} · ${h.count} 只</small><div class="muted" style="margin-top:4px">${h.conditions.length ? h.conditions.map(condText).map(esc).join(h.match === "any" ? " 或 " : " 且 ") : "无条件（全部快照）"}</div></div><div class="cs-history-actions"><button type="button" class="btn" data-cs-load-history="${h.id}">载入条件</button></div></div>`).join("")}</div>` : `<p class="muted">暂无历史记录。运行一次筛选后会自动保存到这里，最多保留 20 条。</p>`,
        footer: `<button type="button" class="btn btn-primary" data-close-modal="1">关闭</button>`,
        onMount(el, close) {
          $$("[data-cs-load-history]", el).forEach((btn) => btn.onclick = () => {
            const h = state.history.find((x) => String(x.id) === String(btn.dataset.csLoadHistory));
            if (!h) return;
            state.conditions = (h.conditions || []).map((c) => Object.assign({}, c));
            state.match = h.match || "all"; state.objects = (h.objects || ["stock"]).slice(); state.strategy = "临时选股";
            save(); close(); render(); runScreen();
          });
        },
      });
    }
    function shiftDate(dir) {
      if (!user) return;
      if (dir === "latest") state.date = todayText();
      else {
        const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(state.date);
        const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(2026, 11, 22);
        d.setDate(d.getDate() + Number(dir));
        state.date = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
      }
      save(); const input = $("#csDate", page); if (input) input.value = state.date;
    }
    function bind() {
      const login = $("[data-cs-login]", page); if (login) login.onclick = () => TZ.requireLogin("/custom-screener");
      $$("[data-cs-object]", page).forEach((cb) => cb.onchange = () => {
        const code = cb.dataset.csObject;
        state.objects = cb.checked ? Array.from(new Set([...state.objects, code])) : state.objects.filter((x) => x !== code);
        save(); cb.closest(".cs-check").classList.toggle("active", cb.checked);
      });
      const market = $("#csMarket", page); if (market) market.onchange = () => { state.market = market.value; save(); };
      const match = $("#csMatch", page); if (match) match.onchange = () => { state.match = match.value; save(); };
      const date = $("#csDate", page); if (date) date.onchange = () => { state.date = date.value.trim() || todayText(); save(); };
      $$("[data-cs-date]", page).forEach((b) => b.onclick = () => shiftDate(b.dataset.csDate));
      const add = $("[data-cs-add-cond]", page); if (add) add.onclick = openAddCondition;
      const addGroup = $("[data-cs-add-group]", page); if (addGroup) addGroup.onclick = () => TZ.toast("可连续添加多个条件，并在「筛选条件 满足」中选择全部条件或任意条件。", "info", 2600);
      $$("[data-cs-del-cond]", page).forEach((b) => b.onclick = () => { state.conditions.splice(Number(b.dataset.csDelCond), 1); save(); render(); });
      const run = $("[data-cs-run]", page); if (run) run.onclick = runScreen;
      const saveBtn = $("[data-cs-save]", page); if (saveBtn) saveBtn.onclick = openSaveStrategy;
      const hist = $("[data-cs-history]", page); if (hist) hist.onclick = openHistory;
      const delSaved = $("[data-cs-delete-saved]", page); if (delSaved) delSaved.onclick = async () => {
        if (!state.strategy || state.strategy === "临时选股") return;
        const yes = await TZ.confirm({ title: "删除已保存策略", message: `确定删除策略「${state.strategy}」吗？历史记录不会受影响。`, confirmText: "删除", danger: true });
        if (!yes) return;
        state.saved = state.saved.filter((s) => s.name !== state.strategy); state.strategy = "临时选股"; save(); render();
      };
      $$("[data-cs-strategy]", page).forEach((b) => b.onclick = () => {
        const name = b.dataset.csStrategy;
        if (name === "临时选股") { state.strategy = name; save(); refreshFilterArea(); return; }
        const saved = state.saved.find((s) => s.name === name);
        if (!saved) return;
        state.strategy = name; state.objects = (saved.objects || ["stock"]).slice(); state.match = saved.match || "all"; state.date = saved.date || todayText(); state.conditions = (saved.conditions || []).map((c) => Object.assign({}, c));
        save(); refreshFilterArea();
      });
      $$("[data-cs-watch]", page).forEach((b) => b.onclick = async () => {
        if (!user) return TZ.requireLogin("/custom-screener");
        b.disabled = true;
        try {
          const res = await TZ.api("/api/watchlist", { method: "POST", body: { symbol: b.dataset.csWatch } });
          TZ.toast(res.exists ? `${res.name || b.dataset.csWatch} 已在自选股中` : `已将 ${res.name || b.dataset.csWatch} 加入自选`, "success");
          b.textContent = res.exists ? "已在自选" : "已加自选";
        } catch (e) { b.disabled = false; TZ.toast(`添加自选失败：${TZ.errMessage(e)}`, "error"); }
      });
      const collapse = $("[data-cs-collapse]", page), body = $(".cs-filter-body", page);
      if (collapse && body) collapse.onclick = () => {
        const hidden = body.hidden = !body.hidden;
        collapse.textContent = hidden ? "展开 ⌄" : "收起 ⌃";
      };
    }
    render();
  }

  TZ.register("/custom-screener", renderCustomScreener);
  TZ.pagesExtra = { renderCustomScreener };
})();
