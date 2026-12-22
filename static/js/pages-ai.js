/* AI research hub, daily briefs, stock research, assistant and industry pages. */
(function () {
  "use strict";

  const TZ = window.TZ;
  const M = window.TZMarkdown;
  const esc = TZ.esc;
  const icon = TZ.icon;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

  const state = {
    assistant: [
      {
        role: "assistant",
        text: "你好，我是本地规则投研助手。可以问我「分析一下 600519」「今天市场温度和大盘怎么样」「哪些行业涨幅靠前」或「会员权限有什么区别」。\n\n我只读取本地保存的公开快照，不会把问题发送到外部模型。"
      }
    ],
    assistantBusy: false
  };

  const AI_TABS = [
    ["daily", "每日分析", "盘前 · 午盘 · 盘后", "fileText", "/ai"],
    ["stock", "股票投研", "公司 · 估值 · 跟踪", "book", "/ai/stock-research"],
    ["assistant", "投研助手", "提问 · 分析 · 对话", "send", "/ai/assistant"],
    ["events", "重磅事件", "议题 · 政策 · 财报", "clock", "/ai/events"],
    ["industry", "产业分析", "趋势 · 链条 · 机会", "bars", "/ai/industry"]
  ];

  function fmtMinute(value) {
    const s = String(value || "");
    if (!s) return "—";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s.replace("T", " ").slice(0, 16);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function fmtDate(value) {
    const s = String(value || "");
    if (!s) return "—";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s.slice(0, 10);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function num(value, digits = 2, fallback = "—") {
    const n = Number(value);
    return value !== null && value !== undefined && value !== "" && Number.isFinite(n) ? n.toFixed(digits) : fallback;
  }

  function aiSubnav(active) {
    return `<nav class="ai-subnav" aria-label="AI 投研导航">
      ${AI_TABS.map(([key, title, desc, ic, href]) => `<a class="ai-subnav-item ${key === active ? "active" : ""}" href="#${href}">${icon(ic, 28)}<div><div class="ai-subnav-title">${title}</div><div class="ai-subnav-desc">${desc}</div></div></a>`).join("")}
    </nav>`;
  }

  function upgradeModal(title, message) {
    TZ.openModal({
      title: title || "会员专属功能",
      body: `<div class="premium-gate"><div class="premium-gate-icon">${icon("crown", 30)}</div><h3>${esc(title || "会员专属功能")}</h3><p>${esc(message || "当前账号的会员等级暂不支持该功能。")}</p><p class="muted">演示环境不接入真实支付，可在会员中心自由切换套餐和有效期。</p></div>`,
      footer: `<button type="button" class="btn" data-close-modal="1">稍后再说</button><a class="btn btn-primary" href="#/membership" data-close-modal="1">查看会员方案 ${icon("arrowRight", 14)}</a>`
    });
  }

  function ensureEntitlement(entitlement, title, message) {
    if (!TZ.requireLogin(location.hash.replace(/^#/, ""))) return false;
    if (!TZ.hasEntitlement(entitlement)) {
      upgradeModal(title, message);
      return false;
    }
    return true;
  }

  function loadingBlock(text) {
    return `<div class="loading-block"><span class="spinner"></span><span>${esc(text || "正在加载…")}</span></div>`;
  }

  function errorPanel(err) {
    return `<div class="card error-block">${icon("alert", 38)}<h3>内容加载失败</h3><p>${esc(TZ.errMessage(err))}</p><button type="button" class="btn" data-retry-page="1">${icon("refresh", 14)}重新加载</button></div>`;
  }

  function bindRetry(root) {
    const btn = $("[data-retry-page]", root);
    if (btn) btn.addEventListener("click", () => TZ.renderRoute());
  }

  function openArticle(a) {
    const tags = (a.tags || []).map((t) => `<span class="badge">${esc(typeof t === "string" ? t : (t.name || ""))}</span>`).join("");
    TZ.openModal({
      title: "研究摘要",
      size: "lg",
      body: `<article class="article-modal"><div class="article-meta">${tags}<span>${esc(fmtDate(a.published_at))}</span></div><h2>${esc(a.title)}</h2><p class="article-lead">${esc(a.summary || "暂无摘要")}</p><p class="muted">原站公开接口只提供摘要，完整正文为会员内容；本地演示未抓取或存放付费正文。</p></article>`,
      footer: `<a class="btn" href="#/membership" data-close-modal="1">了解深度研究权益</a><button type="button" class="btn btn-primary" data-close-modal="1">关闭</button>`
    });
  }

  function articleCard(a, i) {
    const tags = (a.tags || []).map((t) => `<span class="badge">${esc(typeof t === "string" ? t : (t.name || ""))}</span>`).join("");
    return `<article class="article-card card">
      <div class="article-meta">${tags || '<span class="badge">深度研究</span>'}<span>${esc(fmtDate(a.published_at))}</span></div>
      <h3>${esc(a.title)}</h3><p>${esc(a.summary || "")}</p>
      <div class="article-foot"><span>公开摘要</span><button type="button" class="btn btn-sm btn-ghost" data-article-index="${i}">查看摘要 ${icon("arrowRight", 12)}</button></div>
    </article>`;
  }

  function attachArticleButtons(root, list) {
    $$("[data-article-index]", root).forEach((btn) => btn.addEventListener("click", () => openArticle(list[Number(btn.dataset.articleIndex)])));
  }

  /* ------------------------------ daily analysis ------------------------------ */
  function reportTitleAndBody(analysis) {
    let md = String(analysis && analysis.content_markdown || "");
    let title = "";
    const m = md.match(/^\s*#\s+([^\n]+)\n?/);
    if (m) { title = m[1].trim(); md = md.slice(m[0].length); }
    return { title: title || analysis.title || "每日分析", body: md };
  }

  function renderAi(ctx) {
    TZ.setTitle("AI 投研");
    const root = ctx.root;
    let alive = true;
    TZ.addCleanup(() => { alive = false; });

    const chosenType = ctx.query.type === "morning_brief" ? "morning_brief" : "midday_brief";
    root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("daily")}<div class="card date-strip">${loadingBlock("正在加载报告日期…")}</div><div class="card ai-session-bar"></div><div class="report-shell card">${loadingBlock("正在加载每日分析…")}</div></div></div>`;

    (async () => {
      try {
        const datesRes = await TZ.api("/api/daily-market-analyses/dates");
        if (!alive) return;
        const dates = datesRes.dates || [];
        if (!dates.length) throw new Error("暂无每日分析快照");
        const date = dates.includes(ctx.query.date) ? ctx.query.date : dates[0];
        const data = await TZ.api(`/api/daily-market-analyses/${encodeURIComponent(date)}`);
        if (!alive) return;
        const analyses = data.analyses || [];
        if (!analyses.length) throw new Error("该交易日暂无分析内容");
        const report = analyses.find((a) => a.analysis_type === chosenType) || analyses[0];
        const activeType = report.analysis_type;
        const { title, body } = reportTitleAndBody(report);

        const strip = $(".date-strip", root);
        strip.innerHTML = `<span class="date-strip-label">最近交易日</span><div class="date-strip-scroll">${dates.map((d) => `<a class="date-pill ${d === date ? "active" : ""}" href="${TZ.href("/ai", { date: d, type: activeType })}">${esc(d)}</a>`).join("")}</div>`;
        const types = [["midday_brief", "午盘"], ["morning_brief", "早盘"]];
        $(".ai-session-bar", root).innerHTML = `<span class="session-label">报告时段</span>${types.map(([key, label]) => `<a class="session-pill ${key === activeType ? "active" : ""}" href="${TZ.href("/ai", { date, type: key })}">${label}</a>`).join("")}`;

        const askText = encodeURIComponent(`帮我解读今天的午盘分析，重点关注市场温度、资金承接和明日观察点`);
        $(".report-shell", root).innerHTML = `<div class="report-topline"><span class="report-date-label">${esc(date)} · 生成于 ${esc(fmtMinute(report.published_at || report.generated_at))}</span><span class="report-topline-spacer"></span><a class="btn-ask-ai" href="#/ai/assistant?q=${askText}">${icon("sparkles", 14)}问 AI</a></div><div class="report-divider"></div><article class="daily-article"><h1 class="report-h1">${esc(title)}</h1><div class="report-body md-body">${M.render(body)}</div><div class="report-source-note">${icon("info", 14)}内容来自公开页面快照（${esc(date)}），仅作产品功能与界面演示，不构成投资建议。</div></article>`;
      } catch (err) {
        if (!alive) return;
        $(".report-shell", root).innerHTML = errorPanel(err);
        bindRetry(root);
      }
    })();
  }

  /* ------------------------------ stock research ------------------------------ */
  function attachStockSearch(input, resultsBox, onPick) {
    if (!input) return;
    let timer = null, seq = 0;
    const hide = () => { resultsBox.hidden = true; resultsBox.innerHTML = ""; };
    const show = (items) => {
      if (!items.length) {
        resultsBox.innerHTML = `<div class="combo-empty">未找到匹配的股票或 ETF</div>`;
      } else {
        resultsBox.innerHTML = items.map((it, i) => `<button type="button" class="combo-item" data-result-index="${i}"><div><strong>${esc(it.name || "")}</strong><small>${esc(it.symbol || it.code || "")} · ${esc(it.market || it.exchange || "")}</small></div><span>${icon("arrowRight", 13)}</span></button>`).join("");
      }
      resultsBox.hidden = false;
      $$("[data-result-index]", resultsBox).forEach((btn) => btn.addEventListener("mousedown", (e) => { e.preventDefault(); const it = items[Number(btn.dataset.resultIndex)]; hide(); input.value = ""; onPick(it); }));
    };
    const run = async () => {
      const q = input.value.trim();
      if (!q) { hide(); return; }
      const mine = ++seq;
      try {
        const data = await TZ.api(`/api/instruments/search?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        const items = Array.isArray(data) ? data : (data.items || data.results || []);
        show(items.slice(0, 8));
      } catch (_) { if (mine === seq) hide(); }
    };
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 200); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const q = input.value.trim();
        const m = q.match(/\d{6}/);
        if (m) { hide(); input.value = ""; onPick({ symbol: m[0] }); }
        else run();
      }
      if (e.key === "Escape") hide();
    });
    input.addEventListener("blur", () => setTimeout(hide, 120));
  }

  async function fetchRecentResearch(signal) {
    const res = await TZ.api("/api/stock-analyses/recent", { signal });
    return res.items || [];
  }

  function researchEmptyHtml(name, symbol, canGenerate = true) {
    return `<div class="research-empty">
      <div class="empty-icon">${icon("fileText", 30)}</div>
      <h2>${esc(name || symbol)} 暂无研报</h2>
      <p>生成一份基于最新公开信息的深度分析，完成后会自动展示在这里。<br>演示环境使用本地规则模板，仅依据已保存的公开行情与财务快照。</p>
      ${canGenerate ? `<button type="button" class="btn" data-generate="${esc(symbol)}">${icon("sparkles", 15)}生成第一份研报</button>` : ""}
    </div>`;
  }

  async function renderStockResearch(ctx) {
    const symbol = String(ctx.params.symbol || ctx.query.symbol || "").trim();
    TZ.setTitle(symbol ? `${symbol} 研报` : "股票深度研究");
    const root = ctx.root;
    const ac = new AbortController();
    let alive = true;
    TZ.addCleanup(() => { alive = false; ac.abort(); });

    root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("stock")}<div class="research-layout"><aside class="card research-side">${loadingBlock("正在加载最近研报…")}</aside><section class="card research-main">${loadingBlock("正在加载股票研报…")}</section></div></div></div>`;

    try {
      const recent = await fetchRecentResearch(ac.signal);
      if (!alive) return;
      const recentItem = recent.find((x) => String(x.symbol) === symbol);
      let reportData = null;
      if (symbol) {
        reportData = await TZ.api(`/api/stock-analyses/${encodeURIComponent(symbol)}`, { signal: ac.signal });
        if (!alive) return;
        // The detail endpoint resolves display names even for symbols not in the recent list.
        if (reportData && reportData.instrument && !recentItem) { /* name comes from reportData */ }
      }
      const info = (reportData && reportData.instrument) || {};
      const displayName = info.name || (recentItem && recentItem.name) || symbol;
      const report = reportData && reportData.report;
      const history = reportData && Array.isArray(reportData.history) ? reportData.history : (report ? [report] : []);

      const aside = $(".research-side", root);
      aside.innerHTML = `<div class="research-side-head"><span class="research-side-icon">${icon("fileText", 22)}</span><div><h2>股票深度研究</h2><p>最近生成的研报</p></div></div><div class="research-side-list">${recent.length ? recent.map((x) => `<a class="research-stock-item ${String(x.symbol) === symbol ? "active" : ""}" href="#/ai/stock-research/${encodeURIComponent(x.symbol)}"><div><strong>${esc(x.name || x.symbol)}</strong><small>${esc(x.symbol)}</small></div><time>${esc(fmtDate(x.updated_at))}</time></a>`).join("") : `<div class="muted research-side-empty">还没有生成过研报</div>`}</div>`;

      const main = $(".research-main", root);
      const toolbar = `<div class="research-toolbar">
        ${symbol ? `<a class="btn btn-sm" href="#/ai/stock-research">${icon("chevronLeft", 14)}返回</a>` : ""}
        <div class="research-search stock-combo"><span>${icon("search", 16)}</span><input class="input" id="researchSearch" autocomplete="off" placeholder="搜索股票代码或名称"><div class="combo-results" hidden></div></div>
        ${symbol ? `<a class="btn btn-sm" href="#/kline/${encodeURIComponent(symbol)}">${icon("bars", 14)}查看 K 线</a><button type="button" class="btn btn-sm" data-financial="${esc(symbol)}">${icon("pie", 14)}财务数据</button><button type="button" class="btn btn-sm" data-generate="${esc(symbol)}">${icon("sparkles", 14)}${report ? "重新生成研报" : "生成研报"}</button><button type="button" class="btn btn-sm btn-amber" data-add-research-watch="${esc(symbol)}">${icon("star", 14)}加自选</button>` : ""}
      </div>`;

      let content = "";
      let landingArticles = [];
      if (!symbol) {
        let articles = [];
        try { const ar = await TZ.api("/api/quant-research/articles", { signal: ac.signal }); articles = ar.items || []; } catch (_) { /* optional */ }
        if (!alive) return;
        landingArticles = articles.slice(0, 3);
        content = `<div class="research-landing"><div class="research-empty" style="min-height:300px"><div class="empty-icon">${icon("book", 30)}</div><h2>股票深度研究</h2><p>搜索股票代码或名称，查看最近生成的本地研报。也可以先从下方的公开研究摘要开始。</p><a class="btn btn-primary" href="#/ai/assistant">${icon("sparkles", 15)}向投研助手提问</a></div><div class="research-landing-articles"><h3>公开研究摘要</h3><div class="article-grid">${landingArticles.map((a, i) => articleCard(a, i)).join("")}</div></div></div>`;
      } else if (report) {
        let md = String(report.content_markdown || "");
        let title = report.title || `${displayName} 深度研报`;
        const m = md.match(/^\s*#\s+([^\n]+)\n?/);
        if (m) { if (!report.title || report.title === "深度研报") title = m[1]; md = md.slice(m[0].length); }
        content = `<article class="research-report"><div class="report-topline"><span class="badge badge-green">${icon("circleCheck", 12)}${esc(report.validation_status || "已完成")}</span><span class="muted">${esc(report.model_label || report.model || "本地规则模板")}</span><span class="muted">生成于 ${esc(fmtMinute(report.generated_at || report.updated_at))}</span></div><h2 class="report-h1">${esc(title)}</h2><p class="report-sub">${esc(displayName)}（${esc(symbol)}） · 历史版本 ${history.length} 份</p><div class="report-body md-body">${M.render(md)}</div></article>`;
      } else {
        content = researchEmptyHtml(displayName, symbol);
      }

      main.innerHTML = `${toolbar}<div class="research-content">${content}</div>`;
      if (!symbol && landingArticles.length) attachArticleButtons(main, landingArticles);
      const input = $("#researchSearch", main);
      const resultsBox = $(".combo-results", main);
      attachStockSearch(input, resultsBox, (it) => {
        const s = String(it.symbol || it.code || "").trim();
        if (s) TZ.navigate(`/ai/stock-research/${encodeURIComponent(s)}`);
      });

      $$("[data-generate]", main).forEach((btn) => btn.addEventListener("click", async () => {
        const s = btn.dataset.generate;
        if (!s || btn.disabled) return;
        if (!ensureEntitlement("research:generate", "生成股票研报", "生成基于公开信息的深度研报属于普通会员及以上权益。升级后可在本地生成并保存研报。")) return;
        const original = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = `<span class="spinner" style="width:14px;height:14px"></span>本地生成中…`;
        try {
          const res = await TZ.api("/api/stock-analyses/generate", { method: "POST", body: { symbol: s } });
          TZ.toast(res.message || "研报已生成", "success");
          if (alive) TZ.navigate(`/ai/stock-research/${encodeURIComponent(s)}`, {}, true);
        } catch (err) {
          btn.disabled = false; btn.innerHTML = original;
          if (err && err.code === "upgrade_required") upgradeModal("生成股票研报", TZ.errMessage(err));
          else TZ.toast(TZ.errMessage(err), "error");
        }
      }));

      $$("[data-add-research-watch]", main).forEach((btn) => btn.addEventListener("click", async () => {
        const s = btn.dataset.addResearchWatch;
        if (!TZ.requireLogin(location.hash.replace(/^#/, ""))) return;
        try {
          await TZ.api("/api/watchlist", { method: "POST", body: { symbol: s } });
          btn.innerHTML = `${icon("check", 13)}已自选`; btn.disabled = true;
          TZ.toast(`已将 ${displayName}（${s}）加入自选`, "success");
        } catch (err) { TZ.toast(TZ.errMessage(err), "error"); }
      }));

      const finBtn = $("[data-financial]", main);
      if (finBtn) finBtn.addEventListener("click", async () => {
        const s = finBtn.dataset.financial;
        finBtn.disabled = true;
        try {
          const res = await TZ.api("/api/screener/strategy-renko/latest");
          const row = (res.items || []).find((x) => String(x.symbol) === String(s));
          if (!row) {
            TZ.openModal({ title: `${displayName} 财务数据`, body: `<div class="premium-gate"><div class="premium-gate-icon">${icon("pie", 28)}</div><h3>该股票暂无本地财务快照</h3><p>当前演示包的选股快照未包含 ${esc(s)} 的财务评分。你仍可查看公开 K 线与已生成的研究内容。</p></div>`, footer: `<button type="button" class="btn btn-primary" data-close-modal="1">知道了</button>` });
          } else {
            const kv = (k, v) => `<div class="detail-kv"><span>${k}</span><b>${v}</b></div>`;
            TZ.openModal({ title: `${row.name || displayName} · 财务快照`, size: "lg", body: `<div class="detail-stat-grid">${kv("财务打分", row.financial_score != null ? num(row.financial_score, 2) : "—")}${kv("估值打分", row.valuation_score != null ? num(row.valuation_score, 2) : "—")}${kv("所属行业", esc(row.industry || "—"))}${kv("流通市值", row.circ_shares ? `${(Number(row.circ_shares) / 1e8).toFixed(2)} 亿` : "—")}${kv("最新收盘", row.close != null ? num(row.close, 2) : "—")}${kv("数据日期", esc(row.bar_date || res.data_date || "—"))}</div><p class="muted" style="margin:14px 0 0">评分与字段来自本地选股快照，仅用于界面演示，不构成财务建议。</p>`, footer: `<button type="button" class="btn btn-primary" data-close-modal="1">关闭</button>` });
          }
        } catch (err) { TZ.toast(TZ.errMessage(err), "error"); }
        finally { finBtn.disabled = false; }
      });
    } catch (err) {
      if (!alive) return;
      const main = $(".research-main", root);
      if (main) main.innerHTML = errorPanel(err);
      bindRetry(root);
    }
  }

  /* ------------------------------ assistant ------------------------------ */
  function renderAssistant(ctx) {
    TZ.setTitle("投研助手");
    const root = ctx.root;
    const initialQ = ctx.query.q || "";
    root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("assistant")}
      <div class="assistant-layout">
        <aside class="card assistant-side">
          <div class="assistant-head" style="padding:0;border:0"><span class="assistant-logo">${icon("sparkles", 24)}</span><div><h3>投研助手</h3><p>本地规则 · 提问 · 分析 · 对话</p></div></div>
          <p>把问题说具体一些。助手会使用已保存的市场温度、行业涨跌榜和个股日线快照，以固定规则整理回答，不会把数据发送给外部模型。</p>
          <div class="assistant-side-block"><h4>${icon("compass", 14)}你可以这样问</h4><div class="assistant-suggestions" id="assistantSuggestions"></div></div>
          <div class="assistant-side-block"><h4>${icon("shield", 14)}数据与边界</h4><ul class="assistant-side-list"><li>公开快照日期：2026-12-22</li><li>回答由本地规则模板生成</li><li>不构成任何投资建议</li></ul></div>
        </aside>
        <section class="card assistant-panel">
          <div class="assistant-head"><span class="assistant-status-dot"></span><div><h3>本地投研对话</h3><p>当前模式：local-rules · 响应即时且可离线复现</p></div></div>
          <div class="assistant-messages" id="assistantMessages" aria-live="polite"></div>
          <form class="assistant-form" id="assistantForm"><textarea class="textarea" id="assistantInput" rows="2" maxlength="1000" placeholder="输入问题，例如：分析一下 600519…">${esc(initialQ)}</textarea><button class="btn btn-primary" type="submit" id="assistantSend" ${state.assistantBusy ? "disabled" : ""}>${icon("send", 15)}发送</button></form>
        </section>
      </div>
    </div></div>`;

    const messagesEl = $("#assistantMessages", root);
    const suggestionsEl = $("#assistantSuggestions", root);
    const form = $("#assistantForm", root);
    const input = $("#assistantInput", root);
    const sendBtn = $("#assistantSend", root);
    let suggestions = ["分析一下 600519", "今天市场温度和大盘怎么样？", "哪些行业涨幅靠前？", "会员权限有什么区别？"];

    function paint() {
      messagesEl.innerHTML = state.assistant.map((m) => `<div class="assistant-msg ${m.role}">${m.role === "assistant" ? `<span class="msg-avatar">${icon("sparkles", 15)}</span>` : ""}<div class="msg-bubble">${m.role === "assistant" ? M.chat(m.text) : esc(m.text)}</div></div>`).join("");
      if (state.assistantBusy) messagesEl.insertAdjacentHTML("beforeend", `<div class="assistant-msg assistant"><span class="msg-avatar">${icon("sparkles", 15)}</span><div class="msg-bubble msg-thinking"><span class="spinner" style="width:14px;height:14px"></span>正在检索本地快照…</div></div>`);
      suggestionsEl.innerHTML = suggestions.map((s) => `<button type="button" class="suggestion-chip" data-suggestion="${esc(s)}">${esc(s)}</button>`).join("");
      $$(".suggestion-chip", suggestionsEl).forEach((btn) => btn.addEventListener("click", () => { input.value = btn.dataset.suggestion; input.focus(); }));
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    async function send(text) {
      const message = String(text || "").trim();
      if (!message || state.assistantBusy) return;
      state.assistant.push({ role: "user", text: message });
      state.assistantBusy = true; input.value = ""; sendBtn.disabled = true; paint();
      try {
        const res = await TZ.api("/api/ai/assistant", { method: "POST", body: { message } });
        state.assistant.push({ role: "assistant", text: res.reply || "暂时没有返回内容。" });
        if (Array.isArray(res.suggestions) && res.suggestions.length) suggestions = res.suggestions;
      } catch (err) {
        state.assistant.push({ role: "assistant", text: `请求未完成：${TZ.errMessage(err)}` });
      } finally {
        state.assistantBusy = false;
        if ($("#assistantForm", root)) { sendBtn.disabled = false; paint(); input.focus(); }
      }
    }

    form.addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input.value); } });
    paint();
    if (initialQ) setTimeout(() => send(initialQ), 120);
  }

  /* ------------------------------ events ------------------------------ */
  async function renderEvents(ctx) {
    TZ.setTitle("重磅事件");
    const root = ctx.root;
    const ac = new AbortController();
    let alive = true;
    TZ.addCleanup(() => { alive = false; ac.abort(); });
    root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("events")}<div class="card">${loadingBlock("正在整理公开快照事件…")}</div></div></div>`;
    try {
      const [watch, temp] = await Promise.all([
        TZ.api("/api/daily-watch", { signal: ac.signal }),
        TZ.api("/api/market-indicators/temperature?days=30", { signal: ac.signal })
      ]);
      if (!alive) return;
      const dist = watch.intraday_market_distribution || {};
      const latest = (temp.temperature_series || [])[(temp.temperature_series || []).length - 1] || {};
      const tempVal = Number(latest.temperature != null ? latest.temperature : latest.temperature_raw);
      const sh = Number(dist.sh_latest_close), prev = Number(dist.sh_prev_close);
      const shPct = sh && prev ? (sh / prev - 1) * 100 : null;
      const events = [
        { tag: "市场", tone: "blue", time: "11:30", title: "A 股午间收盘：指数分化，结构性机会仍在", body: `上证指数 ${Number.isFinite(sh) ? sh.toFixed(2) : "—"}，涨跌 ${shPct != null ? (shPct >= 0 ? "+" : "") + shPct.toFixed(2) + "%" : "—"}；全市场上涨 ${dist.rise_count ?? "—"} 家、下跌 ${dist.fall_count ?? "—"} 家，涨停-like ${dist.limit_up_like_count ?? "—"} 家。`, href: "#/daily-watch", action: "查看每日看盘" },
        { tag: "指标", tone: "cyan", time: "11:37", title: `市场温度 ${Number.isFinite(tempVal) ? tempVal.toFixed(1) : "—"}：观察情绪所处区间`, body: `综合温度、原值及指数趋势可在指标页查看。短线温度用于衡量市场广度与情绪，而非直接预测涨跌。`, href: "#/indicators/market-temperature", action: "打开市场温度" },
        { tag: "策略", tone: "amber", time: "11:41", title: "10 张策略卡片已完成最新快照更新", body: "活跃市值、温度计与周线 KDJ 三组策略均展示累计收益、最大回撤、资金占用率等指标；点击卡片可查看详情。", href: "#/strategies", action: "查看策略快照" },
        { tag: "投研", tone: "purple", time: "11:46", title: "AI 每日分析 · 午盘报告已发布", body: "从核心数据速览、资金与板块脉络到风险提示，梳理上午市场并给出下午观察清单。", href: "#/ai", action: "阅读午盘分析" },
        { tag: "权限", tone: "red", time: "本地演示", title: "会员演示与独立账号权限已全部就绪", body: "免费体验、普通会员、高级会员三档权限，可在会员中心本地开通或由管理员在后台调整，不接入真实支付。", href: "#/membership", action: "对比会员权益" }
      ];
      root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("events")}
        <div class="page-heading"><div><h1>重磅事件</h1><p>聚焦可能影响市场风险偏好与行业景气的议题、政策与财报线索。</p></div><span class="badge">2026-12-22 公开快照</span></div>
        <div class="events-layout"><main class="card events-feed">${events.map((e) => `<article class="event-row"><div class="event-time">${esc(e.time)}<small>12-22</small></div><div class="event-dot tone-${e.tone}"></div><div class="event-card"><div class="article-meta"><span class="badge tone-${e.tone}">${esc(e.tag)}</span><span>本地快照事件</span></div><h3>${esc(e.title)}</h3><p>${esc(e.body)}</p><a class="event-link" href="${e.href}">${esc(e.action)} ${icon("arrowRight", 13)}</a></div></article>`).join("")}</main>
        <aside class="events-aside"><div class="card"><h3>${icon("compass", 17)}今日观察线索</h3><ul class="events-observations"><li>指数涨跌与上涨家数是否同步</li><li>成交额是否支持当前市场温度</li><li>强势行业的持续性与拥挤度</li><li>重要事件落地后的资金反馈</li></ul><p class="muted">以上是通用研究框架，不构成事件预测或投资建议。</p></div><div class="card"><h3>${icon("clock", 17)}快照说明</h3><p class="muted">当前离线演示包只包含公开页面行情和摘要；未抓取付费公告或实时新闻流。事件条目由快照指标与已上线功能整理。</p></div></aside></div>
      </div></div>`;
    } catch (err) {
      if (!alive) return;
      root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("events")}${errorPanel(err)}</div></div>`;
      bindRetry(root);
    }
  }

  /* ------------------------------ industry ------------------------------ */
  async function renderIndustry(ctx) {
    TZ.setTitle("产业分析");
    const root = ctx.root;
    const ac = new AbortController();
    let alive = true;
    TZ.addCleanup(() => { alive = false; ac.abort(); });
    root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("industry")}<div class="card">${loadingBlock("正在加载产业研究摘要…")}</div></div></div>`;
    try {
      const res = await TZ.api("/api/quant-research/articles", { signal: ac.signal });
      if (!alive) return;
      const all = res.items || [];
      const chains = all.filter((a) => /半导体|光模块/.test(a.title));
      const others = all.filter((a) => !/半导体|光模块/.test(a.title));
      const pillars = [
        ["趋势", "activity", "从产业景气与市场温度出发，识别需求扩张、价格变化与资本开支的方向。"],
        ["链条", "layers", "沿上游材料、核心设备、中游制造到下游应用，定位价值量与瓶颈环节。"],
        ["机会", "target", "把产业逻辑映射到可跟踪的指标与上市公司，并区分主题催化与真实业绩。"]
      ];
      root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("industry")}
        <section class="industry-hero"><div><span class="eyebrow">INDUSTRY RESEARCH</span><h1>产业分析</h1><p>从趋势、链条与机会三个维度，理解产业变化如何传导到资本市场。</p></div><div class="industry-pillars">${pillars.map(([name, ic, desc]) => `<div class="industry-pillar"><span>${icon(ic, 22)}</span><h3>${name}</h3><p>${desc}</p></div>`).join("")}</div></section>
        <div class="section-head"><h2>产业链研究摘要</h2><span class="muted">公开摘要 · 2 篇</span></div>
        <div class="industry-chain-grid">${chains.map((a, i) => `<article class="card industry-chain-card"><div class="chain-visual"><span class="chain-node">上游材料</span><i>${icon("chevronRight", 16)}</i><span class="chain-node">核心设备</span><i>${icon("chevronRight", 16)}</i><span class="chain-node accent">核心标的</span></div><div class="article-meta">${(a.tags || []).map((t) => `<span class="badge">${esc(typeof t === "string" ? t : t.name || "")}</span>`).join("")}<span>${esc(fmtDate(a.published_at))}</span></div><h3>${esc(a.title)}</h3><p>${esc(a.summary || "")}</p><button type="button" class="btn btn-sm" data-industry-article="${i}">查看研究摘要 ${icon("arrowRight", 13)}</button></article>`).join("")}</div>
        <div class="section-head"><h2>研究方法与框架</h2><span class="muted">公开文章</span></div>
        <div class="article-grid">${others.slice(0, 3).map((a, i) => articleCard(a, i)).join("")}</div>
      </div></div>`;
      $$("[data-industry-article]", root).forEach((btn) => btn.addEventListener("click", () => openArticle(chains[Number(btn.dataset.industryArticle)])));
      attachArticleButtons(root, others.slice(0, 3));
    } catch (err) {
      if (!alive) return;
      root.innerHTML = `<div class="page ai-page"><div class="page-inner">${aiSubnav("industry")}${errorPanel(err)}</div></div>`;
      bindRetry(root);
    }
  }

  /* ------------------------------ deep research hub ------------------------------ */
  async function renderResearchHub(ctx) {
    TZ.setTitle("深度研究");
    const root = ctx.root;
    const ac = new AbortController();
    let alive = true;
    TZ.addCleanup(() => { alive = false; ac.abort(); });
    root.innerHTML = `<div class="page"><div class="page-inner"><div class="card">${loadingBlock("正在加载深度研究…")}</div></div></div>`;
    try {
      const [articlesRes, insightsSettled] = await Promise.all([
        TZ.api("/api/quant-research/articles", { signal: ac.signal }),
        TZ.api("/api/premium/insights", { signal: ac.signal }).then((d) => ({ ok: true, data: d })).catch((e) => ({ ok: false, error: e }))
      ]);
      if (!alive) return;
      const articles = articlesRes.items || [];
      const allowed = insightsSettled.ok;
      const insights = allowed ? (insightsSettled.data.items || []) : [];
      const premiumHtml = allowed
        ? `<div class="insight-grid">${insights.map((it) => `<article class="card insight-card"><div class="article-meta"><span class="badge badge-amber">${esc(it.tag)}</span><span>${esc(fmtDate(it.published_at))}</span></div><h3>${esc(it.title)}</h3><p>${esc(it.body)}</p><span class="insight-unlocked">${icon("unlock", 13)}高级会员已解锁</span></article>`).join("")}</div>`
        : `<div class="card premium-lock-panel"><div class="premium-lock-icon">${icon("lock", 27)}</div><div><h3>深度研究精选</h3><p>资金面、策略研究、估值三个方向的会员专属观察。升级高级会员后可在本地立即解锁。</p></div><a class="btn btn-amber" href="#/membership">${icon("crown", 14)}查看高级会员</a></div>`;
      root.innerHTML = `<div class="page"><div class="page-inner">
        <div class="page-heading"><div><span class="eyebrow">RESEARCH</span><h1>深度研究</h1><p>围绕选股因子、交易策略与行业链条，沉淀可复用的研究方法。</p></div><div class="page-heading-actions"><a class="btn" href="#/ai/stock-research">${icon("book", 15)}股票投研</a><a class="btn btn-primary" href="#/ai/assistant">${icon("sparkles", 15)}问投研助手</a></div></div>
        <div class="section-head"><h2>公开研究摘要</h2><span class="muted">${articles.length} 篇</span></div>
        <div class="article-grid">${articles.map((a, i) => articleCard(a, i)).join("")}</div>
        <div class="section-head"><h2>深度研究精选</h2><span class="badge ${allowed ? "badge-amber" : ""}">${allowed ? "高级会员已解锁" : "高级会员"}</span></div>
        ${premiumHtml}
        <div class="card research-note">${icon("info", 15)}研究内容用于展示产品界面与研究方法，历史数据与回测结果不代表未来收益，也不构成投资建议。</div>
      </div></div>`;
      attachArticleButtons(root, articles);
    } catch (err) {
      if (!alive) return;
      root.innerHTML = `<div class="page"><div class="page-inner">${errorPanel(err)}</div></div>`;
      bindRetry(root);
    }
  }

  TZ.register("/ai", renderAi);
  TZ.register("/ai/stock-research", renderStockResearch);
  TZ.register("/ai/stock-research/:symbol", renderStockResearch);
  TZ.register("/ai/assistant", renderAssistant);
  TZ.register("/ai/research-assistant", renderAssistant);
  TZ.register("/ai/events", renderEvents);
  TZ.register("/ai/industry", renderIndustry);
  TZ.register("/research", renderResearchHub);
})();
