/* Market-facing pages: daily watch, sector heatmap, screener, search, K-line and indicators. */
(function () {
  "use strict";

  const { esc, icon, fmtNum, fmtAmount, pctText, pctClass, fmtDateTime } = TZ;
  const C = window.TZCharts;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const num = (v, digits = 2) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    return n.toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  const signed = (v, digits = 2) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    return `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;
  };
  const safeArray = (v) => (Array.isArray(v) ? v : []);
  const fmtDateShort = (s) => String(s || "").slice(5, 10);
  const parseMaybe = (s) => {
    if (!s) return "";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return String(s).replace("T", " ").slice(0, 16);
    return d.toLocaleString("zh-CN", { hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  };

  /* Stock search combobox shared by K-line, watchlist and header search. */
  function attachStockSearch(input, onPick, opts = {}) {
    if (!input) return null;
    const wrap = input.closest(".stock-combo") || input.parentElement;
    let results = wrap.querySelector(".combo-results");
    if (!results) {
      results = document.createElement("div");
      results.className = "combo-results";
      results.hidden = true;
      wrap.appendChild(results);
    }
    let timer = null;
    let seq = 0;
    const hide = () => { results.hidden = true; };
    const show = (items) => {
      if (!items.length) {
        results.innerHTML = '<div class="combo-result"><span class="muted">未找到匹配标的</span></div>';
      } else {
        results.innerHTML = items.slice(0, 12).map((it) => `<button type="button" class="combo-result" data-symbol="${esc(it.symbol)}" data-name="${esc(it.name || "")}"><span><b>${esc(it.name || it.symbol)}</b> <small>${esc(it.symbol || "")}</small></span><span class="muted">${esc(it.market || "")}</span></button>`).join("");
      }
      results.hidden = false;
    };
    const run = async () => {
      const q = input.value.trim();
      if (!q) { hide(); return; }
      const mine = ++seq;
      try {
        const data = await TZ.api(`/api/instruments/search?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        const items = Array.isArray(data) ? data : (data.items || data.results || []);
        show(items);
      } catch (_) { if (mine === seq) hide(); }
    };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(run, 220);
    });
    input.addEventListener("focus", () => { if (input.value.trim()) run(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hide();
      if (e.key === "Enter") {
        const first = results.querySelector("[data-symbol]");
        if (first) { e.preventDefault(); first.click(); }
      }
    });
    results.addEventListener("click", (e) => {
      const b = e.target.closest("[data-symbol]");
      if (!b) return;
      input.value = `${b.dataset.name} ${b.dataset.symbol}`;
      hide();
      onPick({ symbol: b.dataset.symbol, name: b.dataset.name }, input);
    });
    const outside = (e) => { if (!wrap.contains(e.target)) hide(); };
    document.addEventListener("pointerdown", outside);
    TZ.addCleanup(() => { clearTimeout(timer); document.removeEventListener("pointerdown", outside); });
    return { hide, run };
  }

  /* ------------------------------------------------------------------ */
  /* Daily watch                                                         */
  /* ------------------------------------------------------------------ */
  const WATCH_INDEXES = [
    ["hysz_v1", "活跃市值V1", 0],
    ["sh000001", "上证指数", 2],
    ["sz399006", "创业板指", 2],
    ["sh000688", "科创50", 2],
    ["ths883957", "同花顺全A", 2],
    ["sz399001", "深证成指", 2],
    ["sh000300", "沪深300", 2],
    ["sh932000", "中证2000", 2],
    ["csi000922", "中证红利", 2],
  ];
  const WATCH_TABS = [
    { key: "watch", label: "看盘", group: "A股" },
    { key: "limit_up", label: "涨停", group: "A股" },
    { key: "limit_down", label: "跌停", group: "A股" },
    { key: "convert", label: "可转债", group: "A股" },
    { key: "us", label: "美股", group: "美股" },
    { key: "hk", label: "港股", group: "港股" },
  ];
  const REGIME_LABEL = { cold: "寒冷", cool: "偏冷", neutral: "平稳", warm: "偏热", hot: "火热", overheated: "过热" };
  const DIRECTION_LABEL = { rising: "升温", falling: "降温", stable: "平稳", up: "升温", down: "降温" };

  function watchTemplate(state, data) {
    const { dw, indices, limits, temp } = data;
    const selected = state.date || dw.selected_trade_date;
    const dates = dw.trade_dates || [];
    const dist = dw.intraday_market_distribution || {};
    const series = temp.temperature_series || [];
    let tempIdx = series.findIndex((x) => x.date === selected);
    if (tempIdx < 0) tempIdx = series.length - 1;
    const t = series[tempIdx] || {};
    const prevT = tempIdx > 0 ? series[tempIdx - 1] : null;
    const gauge = Number(t.temperature_raw);
    const gaugeDelta = prevT ? gauge - Number(prevT.temperature_raw) : null;
    const gaugeLabel = REGIME_LABEL[t.regime] || (gauge <= 35 ? "寒冷" : gauge <= 65 ? "平稳" : "火热");
    const tempTime = String(t.calculated_at || "").slice(11, 16);

    const dateButtons = dates.map((d) => `<button type="button" class="date-pill ${d === selected ? "active" : ""}" data-action="watch-date" data-date="${esc(d)}">${esc(d)}</button>`).join("");
    const groups = Array.from(new Set(WATCH_TABS.map((x) => x.group)));
    const tabHtml = groups.map((g) => {
      const items = WATCH_TABS.filter((x) => x.group === g);
      const buttons = items.map((x) => `<button type="button" class="submarket-btn ${state.tab === x.key ? "active" : ""}" data-action="watch-tab" data-tab="${x.key}">${esc(x.label)}</button>`).join("");
      return `<div class="submarket-group">${items.length === 1 ? buttons : `<span class="submarket-label">${esc(g)}</span>${buttons}`}</div>`;
    }).join("");

    const barsBySymbol = indices.bars_by_symbol || {};
    const indexHtml = WATCH_INDEXES.map(([sym, label, digits]) => {
      const arr = safeArray(barsBySymbol[sym]).filter((b) => String(b.date) <= selected);
      const cur = arr[arr.length - 1];
      if (!cur) {
        return `<div class="index-tile"><div class="index-name">${esc(label)}</div><div class="index-value">—</div><div class="index-chg"><span class="muted">暂无快照</span></div></div>`;
      }
      const prev = arr[arr.length - 2];
      const change = Number(cur.change_pct);
      const delta = prev ? Number(cur.close) - Number(prev.close) : (Number.isFinite(change) && change !== -100 ? Number(cur.close) - Number(cur.close) / (1 + change / 100) : null);
      const cls = pctClass(change);
      const dcls = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
      return `<div class="index-tile" title="${esc(label)} · ${esc(cur.date || selected)}">
        <div class="index-name">${esc(label)}</div>
        <div class="index-value">${num(cur.close, digits)}</div>
        <div class="index-chg"><span class="${dcls}">${delta === null ? "—" : signed(delta, digits)}</span><span class="${cls}">${pctText(change, 2)}</span></div>
      </div>`;
    }).join("");

    const lastPoint = safeArray(dist.sh_index_points).slice(-1)[0] || {};
    const shClose = Number(lastPoint.close ?? dist.sh_latest_close);
    const shLead = Number(lastPoint.leading ?? dist.sh_latest_leading);
    const shPrev = Number(dist.sh_prev_close);
    const shPct = shPrev ? ((shClose - shPrev) / shPrev) * 100 : 0;
    const leadPct = shPrev ? ((shLead - shPrev) / shPrev) * 100 : 0;
    const headerClose = fmtNum(shClose);
    const headerLead = Number.isFinite(shLead) ? shLead.toFixed(3) : "—";
    const maxAbsBucket = Math.max(1, ...safeArray(dist.change_buckets).map((b) => Number(b.count) || 0));

    const marketTotal = Number(dist.market_total_amount);
    const marketPrev = Number(dist.market_prev_total_amount);
    const marketDelta = Number.isFinite(marketTotal) && Number.isFinite(marketPrev) ? marketTotal - marketPrev : null;
    const marketDeltaPct = marketDelta !== null && marketPrev ? (marketDelta / marketPrev) * 100 : null;

    const rankings = dw.sector_rankings || {};
    const industryGainers = safeArray((rankings.industry || {}).gainers).slice(0, 6).map((x) => ({ ...x, kind: "行业" }));
    const conceptGainers = safeArray((rankings.concept || {}).gainers).slice(0, 6).map((x) => ({ ...x, kind: "概念" }));
    const hotGainers = safeArray((rankings.hot || {}).gainers).slice(0, 4).map((x) => ({ ...x, kind: "热门" }));
    const rankRows = [...industryGainers, ...conceptGainers, ...hotGainers];
    const maxRankAbs = Math.max(1, ...rankRows.map((x) => Math.abs(Number(x.change_pct) || 0)));
    const rankHtml = rankRows.length ? rankRows.map((x, i) => {
      const c = Number(x.change_pct) || 0;
      const width = Math.min(100, (Math.abs(c) / maxRankAbs) * 100);
      const cls = pctClass(c);
      return `<a class="sector-rank-row" href="#/heatmap?type=${x.kind === "概念" || x.kind === "热门" ? "concept" : "industry"}&metric=change&sector=${encodeURIComponent(x.name)}">
        <span class="rk ${i < 3 ? "top" : ""}">${String(i + 1).padStart(2, "0")}</span>
        <span title="${esc(x.kind)} · ${esc(x.name)}">${esc(x.name)}</span>
        <span class="sector-bar-track"><span class="sector-bar-fill ${c < 0 ? "down" : ""}" style="width:${width.toFixed(1)}%"></span></span>
        <span class="${cls}" style="text-align:right;font-weight:600">${pctText(c, 2)}</span>
      </a>`;
    }).join("") : '<div class="muted" style="padding:12px">暂无板块排行数据</div>';

    let body = "";
    if (state.tab === "watch") {
      body = `
        <section class="card watch-section">
          <div class="watch-section-head">
            <span class="watch-section-title">市场温度</span>
            <span class="help-dot" title="市场温度综合趋势、参与度、流动性与投机情绪，范围 0–100。">?</span>
            <span class="muted-label">怎么看</span>
            <span class="muted-label" style="margin-left:auto">${esc(selected)} ${tempTime ? "· " + esc(tempTime) : ""}</span>
          </div>
          <div class="gauge-wrap">
            <canvas id="watchGauge" class="gauge-canvas" aria-label="市场温度仪表盘"></canvas>
            <div class="gauge-legend warn">盘中估算存在误差</div>
          </div>
        </section>
        <section class="card watch-section">
          <div class="watch-section-head" style="margin-bottom:9px">
            <span class="watch-section-title">主要指数</span>
            <span class="muted-label">交易日：${esc(selected)}</span>
          </div>
          <div class="indices-grid">${indexHtml}</div>
        </section>
        <section class="card chart-card">
          <div class="chart-card-head">
            <div class="chart-card-title">上证指数分时 <span class="sub">涨跌分布</span></div>
            <span class="muted-label">${dist.quote_time ? "快照 " + esc(String(dist.quote_time).slice(0, 16)) : ""}</span>
          </div>
          <div class="chart-legend">
            <span><i class="legend-line"></i>上证 <b>${esc(headerClose)}</b> <span class="${pctClass(shClose - shPrev)}">${signed(shClose - shPrev)} ${pctText(shPct, 2)}</span></span>
            <span><i class="legend-line amber"></i>领先 <b>${esc(headerLead)}</b> <span class="${pctClass(shLead - shPrev)}">${signed(shLead - shPrev, 3)} ${pctText(leadPct, 2)}</span></span>
          </div>
          <div class="watch-chart-layout">
            <div class="watch-chart-left">
              <div class="intraday-wrap"><canvas id="watchIntraday" aria-label="上证指数分时走势"></canvas></div>
            </div>
            <div class="watch-dist">
              <div class="dist-head">
                <span class="dist-title">涨跌分布</span>
                <span class="dist-chip up">涨停 ${num(dist.limit_up_like_count, 0)}</span>
                <span class="dist-chip down">跌停 ${num(dist.limit_down_like_count, 0)}</span>
                <span class="dist-stats">全市场成交额 <b>${esc(fmtAmount(marketTotal))}</b>${marketDelta !== null ? ` <span class="${pctClass(marketDelta)}">${signed(marketDelta / 1e8, 2)}亿 ${pctText(marketDeltaPct, 2)}</span>` : ""}</span>
              </div>
              <div class="dist-wrap"><canvas id="watchDist" aria-label="全市场涨跌分布柱状图"></canvas></div>
              <div class="chart-legend" style="margin-top:2px">
                <span>上涨 <b class="up">${num(dist.rise_count, 0)}</b></span>
                <span>下跌 <b class="down">${num(dist.fall_count, 0)}</b></span>
                <span>平盘 <b>${num(dist.flat_count, 0)}</b></span>
                <span>有效样本 <b>${num(dist.valid_change_count, 0)}</b></span>
              </div>
            </div>
          </div>
        </section>
        <section class="card chart-card">
          <div class="chart-card-head">
            <div class="chart-card-title">板块涨幅榜 <span class="sub">行业 · 概念 · 热门概念</span></div>
            <a class="link" href="#/heatmap?metric=change">查看板块热度 ${icon("arrow-right", 13)}</a>
          </div>
          <div class="sector-rank-list">${rankHtml}</div>
        </section>
      `;
    } else if (state.tab === "limit_up" || state.tab === "limit_down") {
      const up = state.tab === "limit_up";
      const items = safeArray(limits.items).filter((x) => x.limit_type === (up ? "limit_up" : "limit_down"));
      const rows = items.map((it, i) => `<tr>
        <td class="idx">${i + 1}</td>
        <td><a class="stock-link" href="#/kline/${esc(it.symbol)}">${esc(it.symbol)}</a></td>
        <td><b>${esc(it.name || "—")}</b></td>
        <td class="${pctClass(it.change_pct)}">${pctText(it.change_pct, 2)}</td>
        <td>${fmtNum(it.close)}</td>
        <td>${fmtAmount(it.amount)}</td>
        <td>${Number.isFinite(Number(it.turnover_rate)) ? Number(it.turnover_rate).toFixed(2) + "%" : "—"}</td>
        <td>${esc(it.industry || "—")}</td>
        <td><span class="plan-pill">${esc(it.board_label || (up ? "涨停" : "跌停"))}</span></td>
      </tr>`).join("");
      body = `<section class="card chart-card">
        <div class="chart-card-head">
          <div class="chart-card-title">${up ? "涨停" : "跌停"}股票池 <span class="sub">${esc(selected)} · 共 ${items.length} 只</span></div>
          <span class="muted-label">数据来自公开涨停复盘快照</span>
        </div>
        ${items.length ? `<div class="table-scroll"><table class="data-table">
          <thead><tr><th class="idx">#</th><th>代码</th><th>名称</th><th>涨跌幅</th><th>最新价</th><th>成交额</th><th>换手率</th><th>行业</th><th>连板</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>` : TZ.emptyBlock(up ? "该交易日暂无涨停股票数据" : "该交易日暂无跌停股票数据")}
      </section>`;
    } else {
      const label = WATCH_TABS.find((x) => x.key === state.tab)?.label || state.tab;
      body = `<section class="card chart-card">
        <div class="chart-card-title" style="margin-bottom:10px">${esc(label)}</div>
        <div class="info-banner">${icon("info", 15)}<div>本地版仅保存 A 股看盘、涨停与跌停的公开快照。${esc(label)}行情暂未收录，但导航、筛选和页面交互已完整实现。</div></div>
      </section>`;
    }

    return `
      <div class="watch-page" data-selected="${esc(selected)}">
        <section class="card" style="margin-bottom:8px">
          <div class="filter-bar">
            <span class="date-label">最近交易日</span>
            <div class="date-strip" style="flex:1;min-width:0;padding:0;margin:0">${dateButtons}</div>
          </div>
          <div class="sub-tab-row">${tabHtml}</div>
        </section>
        ${body}
        <div class="page-footnote">行情快照时间 ${esc(dist.quote_time || selected)} · 数据仅用于产品原型演示，不构成任何投资建议。</div>
      </div>`;
  }

  function renderDailyWatch(ctx) {
    TZ.setTitle("每日看盘");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    const state = { date: ctx.query.date || null, tab: ctx.query.tab || "watch", data: null };
    let alive = true;
    TZ.addCleanup(() => { alive = false; });

    const draw = () => {
      if (!alive || !state.data) return;
      const { dw, temp } = state.data;
      const selected = state.date || dw.selected_trade_date;
      const dist = dw.intraday_market_distribution || {};
      const series = temp.temperature_series || [];
      let idx = series.findIndex((x) => x.date === selected);
      if (idx < 0) idx = series.length - 1;
      const t = series[idx];
      if (t && $("#watchGauge", ctx.root)) {
        const prev = idx > 0 ? series[idx - 1] : null;
        C.drawGauge($("#watchGauge", ctx.root), Number(t.temperature_raw), {
          height: 162,
          label: REGIME_LABEL[t.regime] || (Number(t.temperature_raw) <= 35 ? "寒冷" : "平稳"),
          delta: prev ? Number(t.temperature_raw) - Number(prev.temperature_raw) : null,
        });
      }
      if ($("#watchIntraday", ctx.root)) {
        C.drawIntraday($("#watchIntraday", ctx.root), { points: safeArray(dist.sh_index_points) }, {
          height: 274, totalSlots: Math.max(1, safeArray(dist.sh_index_points).length), prevClose: dist.sh_prev_close,
        });
      }
      if ($("#watchDist", ctx.root)) {
        C.drawDistribution($("#watchDist", ctx.root), safeArray(dist.change_buckets), { height: 218 });
      }
    };
    TZ.onResize(() => requestAnimationFrame(draw));

    const load = async (date, tab) => {
      state.date = date || null;
      if (tab) state.tab = tab;
      ctx.root.innerHTML = TZ.loading("正在加载每日看盘…");
      try {
        const dq = date ? `?trade_date=${encodeURIComponent(date)}` : "";
        const syms = WATCH_INDEXES.map((x) => x[0]).join(",");
        const [dw, indices, limits, temp] = await Promise.all([
          TZ.api(`/api/daily-watch${dq}`),
          TZ.api(`/api/daily-watch/index-snapshots?symbols=${encodeURIComponent(syms)}${date ? "&trade_date=" + encodeURIComponent(date) : ""}`),
          TZ.api(`/api/daily-watch/limit-stocks${dq}`),
          TZ.api(`/api/market-indicators/temperature?days=90`),
        ]);
        if (!alive) return;
        state.data = { dw, indices, limits, temp };
        ctx.root.innerHTML = watchTemplate(state, state.data);
        requestAnimationFrame(draw);
      } catch (err) {
        if (!alive) return;
        ctx.root.innerHTML = TZ.errorBlock(err);
        TZ.bindRetry(ctx.root, () => load(state.date, state.tab));
      }
    };

    ctx.root.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn || !ctx.root.contains(btn)) return;
      const action = btn.dataset.action;
      if (action === "watch-date") {
        const d = btn.dataset.date;
        if (d === (state.date || state.data?.dw.selected_trade_date)) return;
        load(d, state.tab);
      } else if (action === "watch-tab") {
        const tab = btn.dataset.tab;
        if (tab === state.tab || !state.data) return;
        state.tab = tab;
        ctx.root.innerHTML = watchTemplate(state, state.data);
        requestAnimationFrame(draw);
      }
    }, { signal: ac.signal });

    load(state.date, state.tab);
  }

  /* ------------------------------------------------------------------ */
  /* Sector heatmap                                                      */
  /* ------------------------------------------------------------------ */
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const hexToRgb = (hex) => {
    const h = hex.replace("#", "");
    const s = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  };
  const mixColor = (a, b, t) => {
    const A = hexToRgb(a), B = hexToRgb(b);
    const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  };
  const gradientAt = (stops, t) => {
    const x = clamp(t, 0, 1) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    return mixColor(stops[i][1], stops[i + 1][1], x - i);
  };
  const CHANGE_STOPS = [
    [0, "#0f7d6b"], [0.2, "#299582"], [0.38, "#69b29f"], [0.5, "#eef0eb"],
    [0.62, "#efcf83"], [0.76, "#ed984d"], [0.88, "#df622f"], [1, "#d64624"],
  ];
  const TEMP_STOPS = [
    [0, "#17698d"], [0.22, "#4297b8"], [0.45, "#b7d2d5"], [0.56, "#efe8d2"],
    [0.74, "#f0bd6d"], [0.9, "#e77543"], [1, "#d84629"],
  ];
  const MV_STOPS = [[0, "#dbeafe"], [0.35, "#93c5fd"], [0.7, "#3b82f6"], [1, "#1d4ed8"]];

  function sectorColor(s, metric) {
    if (metric === "temperature") return gradientAt(TEMP_STOPS, (Number(s.temperature) || 0) / 100);
    if (metric === "mv") {
      const lg = Math.log10(Math.max(1, Number(s.circ_mv) || 1));
      return gradientAt(MV_STOPS, (lg - 9) / 4.5);
    }
    return gradientAt(CHANGE_STOPS, ((Number(s.change_pct) || 0) + 4.2) / 8.4);
  }
  function sectorValueText(s, metric) {
    if (metric === "temperature") return `${(Number(s.temperature) || 0).toFixed(0)}°`;
    if (metric === "mv") {
      const v = Number(s.circ_mv) || 0;
      return v >= 1e12 ? `${(v / 1e12).toFixed(2)}万亿` : `${(v / 1e8).toFixed(0)}亿`;
    }
    return pctText(s.change_pct, 2);
  }
  function textLightFor(bg) {
    const m = bg.match(/rgb\((\d+),(\d+),(\d+)\)/);
    if (!m) return "#1f2937";
    const lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
    return lum < 0.53 ? "#ffffff" : "#18202c";
  }
  function squarify(items, rect, weightOf) {
    const list = items.slice().filter((it) => (Number(weightOf(it)) || 0) > 0).sort((a, b) => Number(weightOf(b)) - Number(weightOf(a)));
    const total = list.reduce((s, it) => s + Number(weightOf(it)), 0);
    if (!total || rect.w <= 0 || rect.h <= 0) return [];
    const nodes = list.map((it) => ({ item: it, area: (Number(weightOf(it)) / total) * rect.w * rect.h }));
    const worst = (row, side) => {
      const sum = row.reduce((s, n) => s + n.area, 0);
      if (!sum || !side) return Infinity;
      const mx = Math.max(...row.map((n) => n.area));
      const mn = Math.min(...row.map((n) => n.area));
      return Math.max((side * side * mx) / (sum * sum), (sum * sum) / (side * side * mn));
    };
    const layoutRow = (row, free) => {
      const sum = row.reduce((s, n) => s + n.area, 0);
      let offset = 0;
      if (free.w >= free.h) {
        const colW = sum / free.h;
        for (const n of row) {
          const h = n.area / colW;
          n.x = free.x; n.y = free.y + offset; n.w = colW; n.h = h;
          offset += h;
        }
        free.x += colW; free.w -= colW;
      } else {
        const rowH = sum / free.w;
        for (const n of row) {
          const w = n.area / rowH;
          n.x = free.x + offset; n.y = free.y; n.w = w; n.h = rowH;
          offset += w;
        }
        free.y += rowH; free.h -= rowH;
      }
    };
    const out = [];
    let free = { ...rect };
    let row = [];
    while (nodes.length) {
      const next = nodes[0];
      const side = Math.min(free.w, free.h);
      if (!row.length || worst(row.concat(next), side) <= worst(row, side)) {
        row.push(nodes.shift());
      } else {
        layoutRow(row, free);
        out.push(...row);
        row = [];
      }
      if (!row.length && free.w * free.h <= 0.001) break;
    }
    if (row.length) layoutRow(row, free);
    return out.map((n) => ({ item: n.item, x: n.x, y: n.y, w: n.w, h: n.h }));
  }
  function heatmapGroups(sectors, metric) {
    const map = new Map();
    for (const s of sectors) {
      const key = s.primary_industry || "其他";
      if (!map.has(key)) map.set(key, { name: key, items: [] });
      map.get(key).items.push(s);
    }
    const weight = (it) => (metric === "equal" ? 1 : Math.max(1, Number(it.circ_mv) || 0));
    return Array.from(map.values()).map((g) => ({ ...g, weight: g.items.reduce((s, it) => s + weight(it), 0) })).sort((a, b) => b.weight - a.weight);
  }

  function renderHeatmap(ctx) {
    TZ.setTitle("板块热度");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    const state = { type: ctx.query.type || ctx.query.sector_type || "industry", metric: ctx.query.metric || "change", view: "block", search: "", data: null, sectors: [], tiles: [], groups: [] };
    // Normalize aliases used by the public site.
    if (state.type === "blocks") state.type = "industry";
    if (!["industry", "concept", "hot"].includes(state.type)) state.type = "industry";
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const typeLabel = { industry: "行业", concept: "概念", hot: "热门概念" };
    const metricLabel = { change: "涨跌", temperature: "温度", mv: "市值", equal: "等比" };
    const toolbarHtml = () => `
      <div class="heatmap-toolbar">
        <div class="heatmap-heading">
          <h1>板块热度</h1>
          <div class="heatmap-subtabs">
            <button type="button" class="heatmap-subtab ${state.view === "list" ? "active" : ""}" data-hm-view="list">${icon("list", 14)} 列表</button>
            <button type="button" class="heatmap-subtab ${state.view === "block" ? "active" : ""}" data-hm-view="block">${icon("grid", 14)} 块模式</button>
          </div>
          <span class="muted-label">热门概念、行业与概念</span>
        </div>
        <div class="mini-search" style="margin-left:auto;width:190px">${icon("search", 14)}<input class="input" id="hmSearch" placeholder="搜索板块名称…" value="${esc(state.search)}"></div>
      </div>
      <div class="heatmap-controls">
        <div class="control-cluster" aria-label="市场">
          <button type="button" class="control-btn active" data-hm-market="CN">A股</button>
          <button type="button" class="control-btn" data-hm-market="US">美股</button>
          <button type="button" class="control-btn" data-hm-market="HK">港股</button>
        </div>
        <div class="control-cluster" aria-label="板块类型">
          ${[["hot", "热门概念"], ["industry", "行业"], ["concept", "概念"]].map(([k, v]) => `<button type="button" class="control-btn ${state.type === k ? "active" : ""}" data-hm-type="${k}">${v}</button>`).join("")}
        </div>
        <div class="control-cluster" aria-label="热度指标">
          ${Object.entries(metricLabel).map(([k, v]) => `<button type="button" class="control-btn ${state.metric === k ? "active" : ""}" data-hm-metric="${k}">${v}</button>`).join("")}
        </div>
        <span class="heatmap-stamp" id="hmStamp"></span>
      </div>
      <div class="heatmap-stage" id="hmStage">${TZ.loading("正在加载板块…")}</div>`;

    ctx.root.innerHTML = `<div class="heatmap-page">
      <section class="card" style="margin-bottom:6px">${toolbarHtml()}</section>
    </div>`;

    const getSectors = () => safeArray(state.data && state.data.sectors).filter((s) => !state.search || String(s.sector_name).includes(state.search) || String(s.primary_industry || "").includes(state.search));

    const updateStamp = () => {
      const stamp = $("#hmStamp", ctx.root);
      if (!stamp || !state.data) return;
      const d = state.data;
      const time = String(d.change_calculated_at || d.temperature_calculated_at || "").slice(5, 16);
      stamp.textContent = `日期 ${d.target_date || d.mv_date || "—"}${time ? " · 计算时间 " + time : ""} · 共 ${getSectors().length} 个板块`;
    };

    const renderTable = () => {
      const stage = $("#hmStage", ctx.root);
      if (!stage) return;
      const sectors = getSectors().slice().sort((a, b) => {
        if (state.metric === "temperature") return (Number(b.temperature) || 0) - (Number(a.temperature) || 0);
        if (state.metric === "mv") return (Number(b.circ_mv) || 0) - (Number(a.circ_mv) || 0);
        return (Number(b.change_pct) || 0) - (Number(a.change_pct) || 0);
      });
      const rows = sectors.map((s, i) => `<tr data-sector="${esc(s.sector_symbol || s.sector_code || s.sector_name)}" style="cursor:pointer">
        <td class="idx">${i + 1}</td>
        <td><b>${esc(s.sector_name)}</b></td>
        <td class="${pctClass(s.change_pct)}">${pctText(s.change_pct, 2)}</td>
        <td>${num(s.temperature, 1)}</td>
        <td class="${pctClass(s.temp_delta_1d)}">${signed(s.temp_delta_1d, 1)}</td>
        <td>${esc(fmtAmount(s.circ_mv))}</td>
        <td>${esc(s.primary_industry || "—")}</td>
        <td><span class="plan-pill">${esc(REGIME_LABEL[s.regime] || s.regime || "—")}</span></td>
      </tr>`).join("");
      stage.innerHTML = `<div class="card sector-list-table" style="border:1px solid rgb(var(--border));overflow:hidden"><div class="table-scroll"><table class="data-table">
        <thead><tr><th class="idx">#</th><th>板块</th><th>涨跌幅</th><th>温度</th><th>温度变化</th><th>流通市值</th><th>所属行业</th><th>状态</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="8" class="no-data" style="text-align:center;padding:36px">没有匹配的板块</td></tr>'}</tbody></table></div></div>`;
      updateStamp();
    };

    const drawCanvas = () => {
      if (!alive || state.view !== "block") return;
      const stage = $("#hmStage", ctx.root);
      if (!stage || !state.data) return;
      const sectors = getSectors();
      const width = Math.max(320, Math.floor(stage.clientWidth));
      const height = Math.max(500, Math.min(900, Math.round(width * 0.45)));
      stage.innerHTML = `<div class="heatmap-canvas-wrap"><canvas id="hmCanvas" aria-label="板块热度矩形树图"></canvas></div>
        <div class="heatmap-colorbar"><span>${state.metric === "temperature" ? "低温" : state.metric === "mv" ? "小市值" : "下跌"}</span><span class="colorbar-strip"></span><span>${state.metric === "temperature" ? "高温" : state.metric === "mv" ? "大市值" : "上涨"}</span></div>`;
      const canvas = $("#hmCanvas", stage);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      canvas.style.height = `${height}px`;
      const c2 = canvas.getContext("2d");
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
      const token = (n) => { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v ? `rgb(${v})` : "#333"; };
      c2.fillStyle = token("--surface"); c2.fillRect(0, 0, width, height);
      const groups = heatmapGroups(sectors, state.metric);
      const groupRects = squarify(groups, { x: 0, y: 0, w: width, h: height }, (g) => g.weight);
      const tiles = [];
      for (const gr of groupRects) {
        const g = gr.item;
        if (gr.w < 22 || gr.h < 22) continue;
        const headerH = gr.h > 55 ? 24 : 17;
        c2.fillStyle = token("--surface-muted");
        c2.fillRect(gr.x + 1, gr.y + 1, Math.max(0, gr.w - 2), headerH - 1);
        c2.fillStyle = token("--text");
        c2.font = `700 ${gr.w < 75 ? 10.5 : 12.5}px "Microsoft YaHei", "Segoe UI", sans-serif`;
        c2.textAlign = "left"; c2.textBaseline = "middle";
        c2.save(); c2.beginPath(); c2.rect(gr.x + 3, gr.y, Math.max(0, gr.w - 6), headerH); c2.clip();
        c2.fillText(g.name, gr.x + 8, gr.y + headerH / 2 + 0.5);
        c2.restore();
        const inner = { x: gr.x + 2, y: gr.y + headerH + 1, w: Math.max(0, gr.w - 4), h: Math.max(0, gr.h - headerH - 3) };
        if (inner.w < 3 || inner.h < 3) continue;
        const leafRects = squarify(g.items, inner, (it) => (state.metric === "equal" ? 1 : Math.max(1, Number(it.circ_mv) || 0)));
        for (const lr of leafRects) {
          const s = lr.item;
          const x = lr.x + 0.5, y = lr.y + 0.5, w = Math.max(0, lr.w - 1), h = Math.max(0, lr.h - 1);
          const bg = sectorColor(s, state.metric);
          c2.fillStyle = bg; c2.fillRect(x, y, w, h);
          tiles.push({ x, y, w, h, sector: s, bg });
          if (w >= 34 && h >= 24) {
            const light = textLightFor(bg);
            const fs = w < 64 ? 10 : w < 95 ? 11.5 : h < 48 ? 11.5 : 12.5;
            c2.save(); c2.beginPath(); c2.rect(x + 1, y + 1, w - 2, h - 2); c2.clip();
            c2.textAlign = "center"; c2.textBaseline = "middle"; c2.fillStyle = light;
            c2.font = `600 ${fs}px "Microsoft YaHei", "Segoe UI", sans-serif`;
            const showVal = h >= 38 || w >= 96;
            const nameY = showVal ? y + h / 2 - 7 : y + h / 2;
            let nm = String(s.sector_name || "");
            if (c2.measureText(nm).width > w - 8) {
              while (nm.length > 2 && c2.measureText(nm + "…").width > w - 8) nm = nm.slice(0, -1);
              nm += "…";
            }
            c2.fillText(nm, x + w / 2, nameY);
            if (showVal) {
              c2.font = `600 ${Math.max(10, fs - 1.2)}px "Segoe UI", "Microsoft YaHei", sans-serif`;
              c2.globalAlpha = 0.93;
              c2.fillText(sectorValueText(s, state.metric), x + w / 2, y + h / 2 + 8);
            }
            c2.restore();
          }
        }
      }
      state.tiles = tiles;
      state.groups = groups;
      updateStamp();
    };

    const renderStage = () => {
      if (!state.data) return;
      if (state.view === "list") renderTable(); else drawCanvas();
    };

    const showSectorModal = (s) => {
      if (!s) return;
      const rows = [
        ["所属行业", s.primary_industry || "—"],
        ["涨跌幅", pctText(s.change_pct, 2)],
        ["市场温度", `${num(s.temperature, 1)}（${REGIME_LABEL[s.regime] || s.regime || "—"}）`],
        ["较前一日温度", signed(s.temp_delta_1d, 1)],
        ["流通市值", fmtAmount(s.circ_mv)],
        ["温度方向", s.direction || "—"],
      ];
      TZ.openModal({
        title: `${s.sector_name} · 板块详情`,
        size: "wide",
        body: `<div class="info-banner" style="margin-bottom:12px">${icon("info", 15)}<div>板块快照日期 ${esc(state.data.target_date || state.data.mv_date || "—")}。以下指标由公开热度快照计算，仅作产品演示。</div></div>
          <table class="data-table" style="border:1px solid rgb(var(--border));border-radius:8px;overflow:hidden">${rows.map(([k, v]) => `<tr><td style="width:160px;color:rgb(var(--faint))">${esc(k)}</td><td><b class="${k === "涨跌幅" ? pctClass(s.change_pct) : ""}">${esc(v)}</b></td></tr>`).join("")}</table>`,
        footer: `<button class="btn" data-close-modal="1">关闭</button><a class="btn primary" href="#/screener/strategy-renko" data-close-modal="1">前往选股 ${icon("arrow-right", 13)}</a>`,
      });
    };

    const load = async () => {
      const stage = $("#hmStage", ctx.root);
      if (stage) stage.innerHTML = TZ.loading("正在加载板块…");
      try {
        const data = await TZ.api(`/api/sector-indicators/heatmap?sector_type=${encodeURIComponent(state.type)}`);
        if (!alive) return;
        state.data = data; state.tiles = [];
        renderStage();
      } catch (err) {
        if (!alive) return;
        if (stage) { stage.innerHTML = TZ.errorBlock(err); TZ.bindRetry(stage, load); }
      }
    };

    let resizeTimer = null;
    TZ.onResize(() => {
      if (state.view !== "block") return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => drawCanvas(), 140);
    });
    TZ.addCleanup(() => clearTimeout(resizeTimer));

    let tip = null;
    const ensureTip = () => {
      if (!tip) { tip = document.createElement("div"); tip.className = "heatmap-tooltip"; tip.hidden = true; document.body.appendChild(tip); }
      return tip;
    };
    TZ.addCleanup(() => { if (tip) tip.remove(); });

    const bindCanvasHover = () => {
      const stage = $("#hmStage", ctx.root);
      if (!stage) return;
      stage.addEventListener("mousemove", (e) => {
        const canvas = e.target.closest("#hmCanvas");
        if (!canvas) { if (tip) tip.hidden = true; return; }
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) * (canvas.clientWidth / rect.width);
        const y = (e.clientY - rect.top) * (canvas.clientHeight / rect.height);
        const hit = state.tiles.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h);
        if (!hit) { if (tip) tip.hidden = true; return; }
        const s = hit.sector;
        const el = ensureTip();
        el.innerHTML = `<b>${esc(s.sector_name)}</b><br>归属：${esc(s.primary_industry || "—")}<br>涨跌幅：<span style="color:${Number(s.change_pct) >= 0 ? "#ff9d91" : "#6fe0b9"}">${pctText(s.change_pct, 2)}</span><br>温度：${num(s.temperature, 1)} · 较前日 ${signed(s.temp_delta_1d, 1)}<br>流通市值：${esc(fmtAmount(s.circ_mv))}`;
        el.hidden = false;
        const tw = el.offsetWidth, th = el.offsetHeight;
        el.style.left = `${Math.min(window.innerWidth - tw - 8, e.clientX + 14)}px`;
        el.style.top = `${Math.min(window.innerHeight - th - 8, e.clientY + 12)}px`;
        canvas.style.cursor = "pointer";
      });
      stage.addEventListener("mouseleave", () => { if (tip) tip.hidden = true; });
      stage.addEventListener("click", (e) => {
        if (state.view !== "block") return;
        const row = e.target.closest("tr[data-sector]");
        if (row) {
          const s = getSectors().find((it) => String(it.sector_symbol || it.sector_code || it.sector_name) === row.dataset.sector);
          if (s) showSectorModal(s); return;
        }
        const canvas = e.target.closest("#hmCanvas");
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) * (canvas.clientWidth / rect.width);
        const y = (e.clientY - rect.top) * (canvas.clientHeight / rect.height);
        const hit = state.tiles.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h);
        if (hit) showSectorModal(hit.sector);
      });
    };
    bindCanvasHover();

    ctx.root.addEventListener("click", (e) => {
      const viewBtn = e.target.closest("[data-hm-view]");
      if (viewBtn) {
        const next = viewBtn.dataset.hmView;
        if (next === state.view) return;
        state.view = next;
        $$("[data-hm-view]", ctx.root).forEach((b) => b.classList.toggle("active", b.dataset.hmView === next));
        renderStage(); return;
      }
      const typeBtn = e.target.closest("[data-hm-type]");
      if (typeBtn) {
        const t = typeBtn.dataset.hmType;
        if (t === state.type) return;
        state.type = t;
        $$("[data-hm-type]", ctx.root).forEach((b) => b.classList.toggle("active", b.dataset.hmType === t));
        load(); return;
      }
      const metricBtn = e.target.closest("[data-hm-metric]");
      if (metricBtn) {
        state.metric = metricBtn.dataset.hmMetric;
        $$("[data-hm-metric]", ctx.root).forEach((b) => b.classList.toggle("active", b.dataset.hmMetric === state.metric));
        renderStage(); return;
      }
      const marketBtn = e.target.closest("[data-hm-market]");
      if (marketBtn) {
        if (marketBtn.dataset.hmMarket !== "CN") { TZ.toast("本地快照当前仅包含 A 股板块数据", "info"); return; }
        TZ.toast("当前已是 A 股板块", "info", 1500);
      }
    }, { signal: ac.signal });

    ctx.root.addEventListener("input", (e) => {
      if (e.target && e.target.id === "hmSearch") {
        state.search = e.target.value.trim();
        clearTimeout(state._searchTimer);
        state._searchTimer = setTimeout(() => { if (alive) renderStage(); }, 140);
      }
    }, { signal: ac.signal });

    load();
  }

  /* ------------------------------------------------------------------ */
  /* K-line workbench                                                    */
  /* ------------------------------------------------------------------ */
  function aggregateBars(bars, period) {
    if (period !== "week" && period !== "month") return bars;
    const map = new Map();
    for (const b of bars) {
      const date = String(b.date || "");
      if (date.length < 10) continue;
      let key = date.slice(0, 7);
      if (period === "week") {
        const d = new Date(date + "T00:00:00");
        const dow = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - dow);
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }
      const cur = map.get(key);
      if (!cur) {
        map.set(key, { ...b, date });
      } else {
        cur.high = Math.max(Number(cur.high), Number(b.high));
        cur.low = Math.min(Number(cur.low), Number(b.low));
        cur.close = Number(b.close);
        cur.volume = (Number(cur.volume) || 0) + (Number(b.volume) || 0);
        cur.amount = (Number(cur.amount) || 0) + (Number(b.amount) || 0);
        cur.turnover_rate = (Number(cur.turnover_rate) || 0) + (Number(b.turnover_rate) || 0);
        cur.change_pct = cur.open ? ((cur.close - cur.open) / cur.open) * 100 : b.change_pct;
        cur.date = date;
      }
    }
    return Array.from(map.values());
  }
  function calcKDJ(bars, n = 9) {
    let k = 50, d = 50;
    return bars.map((b, i) => {
      if (i < n - 1) return { date: b.date, k: null, d: null, j: null };
      const slice = bars.slice(i - n + 1, i + 1);
      const hi = Math.max(...slice.map((x) => Number(x.high)));
      const lo = Math.min(...slice.map((x) => Number(x.low)));
      const rsv = hi === lo ? 50 : ((Number(b.close) - lo) / (hi - lo)) * 100;
      k = (2 * k + rsv) / 3;
      d = (2 * d + k) / 3;
      return { date: b.date, k, d, j: 3 * k - 2 * d };
    });
  }
  function drawMultiLine(canvas, seriesMap, opts = {}) {
    const p = C.prep(canvas, { height: opts.height || 116 });
    if (!p) return;
    const { ctx, width, height } = p;
    const len = Math.max(1, opts.count || 1);
    const margin = { left: 18, right: 62, top: 22, bottom: 16 };
    const plotW = width - margin.left - margin.right, plotH = height - margin.top - margin.bottom;
    const vals = Object.values(seriesMap).flat().map(Number).filter(Number.isFinite);
    if (!vals.length) return;
    let min = opts.min !== undefined ? opts.min : Math.min(...vals);
    let max = opts.max !== undefined ? opts.max : Math.max(...vals);
    if (min === max) { min -= 1; max += 1; }
    const x = (i) => margin.left + (i / Math.max(1, len - 1)) * plotW;
    const y = (v) => margin.top + (1 - (v - min) / (max - min)) * plotH;
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 3; i++) {
      const yy = margin.top + (plotH * i) / 3;
      ctx.beginPath(); ctx.strokeStyle = C.alpha(C.token("--border"), 0.7); ctx.lineWidth = 1;
      ctx.moveTo(margin.left, Math.round(yy) + 0.5); ctx.lineTo(width - margin.right, Math.round(yy) + 0.5); ctx.stroke();
      ctx.fillStyle = C.token("--muted"); ctx.textAlign = "left";
      ctx.fillText((max - ((max - min) * i) / 3).toFixed(0), width - margin.right + 6, yy);
    }
    let lx = margin.left;
    Object.entries(seriesMap).forEach(([name, arr], si) => {
      const color = (opts.colors || [])[si] || C.token("--blue-rgb");
      ctx.beginPath(); let started = false;
      arr.forEach((raw, i) => {
        const v = Number(raw); if (!Number.isFinite(v) || raw === null) return;
        if (!started) { ctx.moveTo(x(i), y(v)); started = true; } else ctx.lineTo(x(i), y(v));
      });
      ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.lineJoin = "round"; ctx.stroke();
      ctx.fillStyle = color; ctx.font = '11px "Microsoft YaHei", "Segoe UI", sans-serif'; ctx.textAlign = "left";
      const text = `${name} ${Number(arr[arr.length - 1]).toFixed(2)}`;
      ctx.fillText(text, lx, 11); lx += ctx.measureText(text).width + 14;
    });
  }
  function drawingModal(kind, data, symbol) {
    const bars = safeArray(data.bars), last = bars[bars.length - 1] || {};
    let title = "指标说明", body = "";
    if (kind === "range") {
      title = "价格区间统计";
      const highs = bars.map((b) => Number(b.high)), lows = bars.map((b) => Number(b.low));
      const hi = Math.max(...highs), lo = Math.min(...lows), cur = Number(last.close);
      const pct = (v) => ((v / cur - 1) * 100).toFixed(2) + "%";
      body = `<div class="stat-grid"><div class="stat-box"><span>区间最高</span><b>${hi.toFixed(2)}</b><small>距现价 ${pct(hi)}</small></div><div class="stat-box"><span>区间最低</span><b>${lo.toFixed(2)}</b><small>距现价 ${pct(lo)}</small></div><div class="stat-box"><span>区间振幅</span><b>${(((hi - lo) / (lo || 1)) * 100).toFixed(2)}%</b><small>快照内 ${bars.length} 个交易日</small></div></div>`;
    } else if (kind === "chip") {
      title = "筹码分布估算";
      const avg = bars.reduce((s, b) => s + Number(b.close || 0) * (Number(b.volume) || 0), 0) / Math.max(1, bars.reduce((s, b) => s + (Number(b.volume) || 0), 0));
      const cur = Number(last.close);
      body = `<div class="info-banner">${icon("info", 15)}<div>基于快照内成交量加权的近似成本估算，非交易所持仓数据。</div></div><div class="stat-grid"><div class="stat-box"><span>加权平均成本</span><b>${avg.toFixed(2)}</b><small>${cur >= avg ? "现价高于平均成本" : "现价低于平均成本"}</small></div><div class="stat-box"><span>获利盘估算</span><b>${(bars.filter((b) => Number(b.close) <= cur).length / Math.max(1, bars.length) * 100).toFixed(1)}%</b><small>按收盘价低于现价的交易日占比</small></div><div class="stat-box"><span>最新收盘</span><b>${cur.toFixed(2)}</b><small>${esc(last.date || "")}</small></div></div>`;
    } else if (kind === "ai") {
      title = "AI 简报";
      const ret5 = bars.length > 5 ? ((Number(last.close) / Number(bars[bars.length - 6].close) - 1) * 100).toFixed(2) : null;
      const ma = (n) => bars.length >= n ? (bars.slice(-n).reduce((s, b) => s + Number(b.close), 0) / n).toFixed(2) : "—";
      body = `<div class="report-prose"><p><b>${esc(data.name || symbol)}（${esc(symbol)}）</b> 本地行情快照简报</p><ul><li>最新收盘 ${num(last.close)}，当日涨跌 <span class="${pctClass(last.change_pct)}">${pctText(last.change_pct, 2)}</span>。</li><li>MA5 ${ma(5)} / MA10 ${ma(10)} / MA20 ${ma(20)}，现价${Number(last.close) >= Number(ma(20)) ? "位于" : "低于"} 20 日均线。</li>${ret5 !== null ? `<li>近 5 个交易日累计${Number(ret5) >= 0 ? "上涨" : "下跌"} ${Math.abs(Number(ret5)).toFixed(2)}%。</li>` : ""}<li>成交量 ${fmtAmount(last.amount || last.volume)}。本简报由本地模板基于缓存行情生成，不构成投资建议。</li></ul></div>`;
    } else {
      title = "指标说明";
      body = `<div class="report-prose"><p>主图展示日 K 均线与成交量；KDJ 随机指标采用 9 日周期，K、D 初始值 50，J = 3K − 2D。</p><p class="muted">周线、月线由日线按自然周/月重采样；分时周期当前仅支持日线演示快照。</p></div>`;
    }
    TZ.openModal({
      title, size: "wide", body,
      footer: `<button class="btn primary" data-close-modal="1">知道了</button>`,
    });
  }

  async function renderKline(ctx) {
    TZ.setTitle("K线工作台");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const state = {
      symbol: String(ctx.params.symbol || ctx.query.symbol || "600519").trim(),
      period: "day", limit: 150, maPeriods: [5, 20], data: null, bars: [], hoverIndex: null, watch: false,
    };
    if (!/^[A-Za-z0-9.]{2,16}$/.test(state.symbol)) state.symbol = "600519";
    ctx.root.innerHTML = `<div class="kline-page" id="klineRoot">${TZ.loading("正在加载K线数据…")}</div>`;
    const host = $("#klineRoot", ctx.root);

    const refreshWatch = async () => {
      if (!TZ.state.user) { state.watch = false; return; }
      try {
        const wl = await TZ.api("/api/watchlist");
        const items = Array.isArray(wl) ? wl : (wl.items || []);
        state.watch = items.some((x) => String(x.symbol || x.code) === state.symbol);
      } catch (_) { state.watch = false; }
    };

    const drawCharts = () => {
      if (!alive || !state.data) return;
      const data = state.data;
      const canvas = $("#kCanvas", host);
      const kdjCanvas = $("#kKdjCanvas", host);
      if (!canvas) return;
      const visible = state.bars.slice(-state.limit);
      let hover = state.hoverIndex !== null && state.hoverIndex < visible.length ? visible[state.hoverIndex] : visible[visible.length - 1];
      C.drawKLine(canvas, visible, {
        height: 420, name: data.name || state.symbol, volume: true, limit: visible.length,
        maPeriods: state.maPeriods, maColors: ["#5f67d7", "#d8a033"],
        hoverIndex: state.hoverIndex, hoverY: state.hoverY,
      });
      const allKdj = calcKDJ(state.bars);
      const kd = allKdj.slice(-state.limit);
      // Align KDJ arrays to the visible window (drawMultiLine expects index-based arrays).
      drawMultiLine(kdjCanvas, { K: kd.map((x) => x.k), D: kd.map((x) => x.d), J: kd.map((x) => x.j) }, {
        height: 126, count: kd.length, min: Math.min(-10, ...kd.flatMap((x) => [x.j, x.k, x.d]).filter(Number.isFinite)), max: Math.max(110, ...kd.flatMap((x) => [x.j, x.k, x.d]).filter(Number.isFinite)),
        colors: ["#5f67d7", "#d8a033", "#c95d9a"],
      });
      const readout = $("#kReadout", host);
      if (readout && hover) {
        readout.innerHTML = `<span>${esc(hover.date || "")}</span><span>开 ${num(hover.open)}</span><span>高 ${num(hover.high)}</span><span>低 ${num(hover.low)}</span><span>收 <b class="${pctClass(hover.change_pct)}">${num(hover.close)}</b></span><span class="${pctClass(hover.change_pct)}">${pctText(hover.change_pct, 2)}</span><span>量 ${fmtAmount(hover.volume)}</span><span>额 ${fmtAmount(hover.amount)}</span>`;
      }
    };

    const updateToolbarState = () => {
      $$("[data-period]", host).forEach((b) => b.classList.toggle("active", b.dataset.period === state.period));
      $$("[data-ma]", host).forEach((b) => b.classList.toggle("active", state.maPeriods.includes(Number(b.dataset.ma))));
      const star = $("#kStar", host);
      if (star) {
        star.classList.toggle("starred", state.watch);
        star.innerHTML = `${icon("star", 14)}${state.watch ? "已自选" : "加自选"}`;
      }
    };

    const renderPage = () => {
      const data = state.data || {};
      const last = state.bars[state.bars.length - 1] || {};
      const industries = data.tdx_industry || data.industry || "—";
      const concepts = Array.isArray(data.tdx_concepts) ? data.tdx_concepts.join(" · ") : (data.tdx_concepts || "—");
      const hot = Array.isArray(data.hot_concepts) ? data.hot_concepts.join(" · ") : "—";
      const ma5 = state.bars.length >= 5 ? state.bars.slice(-5).reduce((s, b) => s + Number(b.close), 0) / 5 : null;
      const ma20 = state.bars.length >= 20 ? state.bars.slice(-20).reduce((s, b) => s + Number(b.close), 0) / 20 : null;
      host.innerHTML = `<div class="card kline-toolbar">
        <button type="button" class="btn btn-sm" id="kBack">${icon("chevronLeft", 14)}返回</button>
        <div class="stock-combo" style="width:230px"><input class="input" id="kSearch" placeholder="输入代码/名称搜索..." value="${esc(data.name ? data.name + " " + state.symbol : state.symbol)}" autocomplete="off" aria-label="搜索股票"></div>
        <div class="kline-title"><b>${esc(data.name || state.symbol)}</b><span>${esc(state.symbol)}</span></div>
        <button type="button" class="tool-btn" id="kStar">${icon("star", 14)}加自选</button>
        <span class="toolbar-sep"></span>
        <div class="segmented kline-periods">${[["30m", "30分"], ["60m", "60分"], ["day", "日"], ["week", "周"], ["month", "月"]].map(([k, v]) => `<button type="button" class="${state.period === k ? "active" : ""}" data-period="${k}">${v}</button>`).join("")}</div>
        <button type="button" class="btn btn-sm" id="kAdjust">前复权</button>
        <button type="button" class="tool-btn" data-k-tool="indicator">${icon("sliders", 14)}指标</button>
        <button type="button" class="tool-btn" data-k-tool="range">${icon("chart", 14)}价格范围</button>
        <button type="button" class="tool-btn" data-k-tool="chip">${icon("pie", 14)}筹码</button>
        <button type="button" class="tool-btn" data-k-tool="ai">${icon("sparkles", 14)}AI简报</button>
        <a class="tool-btn" href="#/research?symbol=${encodeURIComponent(state.symbol)}">${icon("book", 14)}查看研报</a>
      </div>
      <div class="kline-chart-card">
        <div class="kline-meta">
          <div class="kline-meta-line"><span>行业</span><a href="#/screener/strategy-renko" class="meta-link">${esc(industries)}</a></div>
          <div class="kline-meta-line"><span>概念</span><span class="tone-primary">${esc(concepts)}</span>${hot !== "—" ? `<span class="hot-meta">热门概念：${esc(hot)}</span>` : ""}</div>
          <div class="kline-meta-line"><span>均线</span><button type="button" class="ma-toggle ${state.maPeriods.includes(5) ? "active" : ""}" data-ma="5">MA5 ${ma5 !== null ? num(ma5) : "—"}</button><button type="button" class="ma-toggle ${state.maPeriods.includes(20) ? "active" : ""}" data-ma="20">MA20 ${ma20 !== null ? num(ma20) : "—"}</button></div>
        </div>
        <div class="kline-canvas-scroll"><div class="kline-canvas-wrap"><canvas id="kCanvas" height="420" aria-label="${esc(data.name || state.symbol)} K线图"></canvas></div></div>
        <div class="kline-indicator-head"><b>KDJ</b><span class="kline-sub">9,3,3</span><span class="kline-kdj-legend"><i style="background:#5f67d7"></i>K <i style="background:#d8a033"></i>D <i style="background:#c95d9a"></i>J</span></div>
        <div class="kline-canvas-scroll"><div class="kline-canvas-wrap" style="height:126px"><canvas id="kKdjCanvas" height="126" aria-label="KDJ 指标"></canvas></div></div>
        <div class="kline-readout" id="kReadout"></div>
        <div class="kline-footnote muted">快照数据截至 ${esc(last.date || "—")} · 共 ${state.bars.length} 根${state.period === "week" ? "周" : state.period === "month" ? "月" : "日"}K · 本地演示不构成投资建议</div>
      </div>`;
      const search = $("#kSearch", host);
      attachStockSearch(search, (picked) => {
        if (!picked || !picked.symbol) return;
        location.hash = `#/kline/${encodeURIComponent(picked.symbol)}`;
      });
      $("#kBack", host).addEventListener("click", () => { if (history.length > 1) history.back(); else TZ.navigate("/screener/strategy-renko"); });
      $("#kAdjust", host).addEventListener("click", () => TZ.toast("当前行情快照为前复权口径", "info", 1800));
      $("#kStar", host).addEventListener("click", async () => {
        if (!TZ.requireLogin()) return;
        if (state.watch) { TZ.toast("该股票已在自选列表", "info"); return; }
        try {
          await TZ.api("/api/watchlist", { method: "POST", body: { symbol: state.symbol } });
          state.watch = true; updateToolbarState(); TZ.toast(`已将 ${data.name || state.symbol} 加入自选`);
        } catch (err) { TZ.toast(TZ.errMessage(err), "error"); }
      });
      updateToolbarState();
      drawCharts();
      const canvas = $("#kCanvas", host);
      if (canvas) {
        canvas.addEventListener("mousemove", (e) => {
          const visible = state.bars.slice(-state.limit);
          const idx = C.nearestKLineIndex(canvas, e.clientX, visible.length);
          const rect = canvas.getBoundingClientRect();
          state.hoverIndex = idx; state.hoverY = (e.clientY - rect.top) * (canvas.clientHeight / rect.height);
          drawCharts();
        });
        canvas.addEventListener("mouseleave", () => { state.hoverIndex = null; state.hoverY = null; drawCharts(); });
      }
    };

    const load = async () => {
      host.innerHTML = TZ.loading("正在加载K线数据…");
      try {
        const data = await TZ.api(`/api/instruments/${encodeURIComponent(state.symbol)}/daily-bars`);
        if (!alive) return;
        state.data = data;
        state.bars = safeArray(data.bars).filter((b) => Number.isFinite(Number(b.close)));
        if (!state.bars.length) throw new Error("该标的暂无K线快照");
        await refreshWatch();
        if (!alive) return;
        renderPage();
      } catch (err) {
        if (!alive) return;
        host.innerHTML = `<div class="card">${TZ.errorBlock(err)}</div>`;
        TZ.bindRetry(host, load);
      }
    };

    let resizeTimer = null;
    TZ.onResize(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 140); });
    TZ.addCleanup(() => clearTimeout(resizeTimer));

    host.addEventListener("click", (e) => {
      const periodBtn = e.target.closest("[data-period]");
      if (periodBtn) {
        const p = periodBtn.dataset.period;
        if (p === "30m" || p === "60m") { TZ.toast("演示快照仅含日线，暂不支持分钟周期", "info"); return; }
        state.period = p;
        state.bars = p === "day" ? safeArray(state.data.bars) : aggregateBars(safeArray(state.data.bars), p);
        state.limit = p === "day" ? 150 : p === "week" ? 110 : 90;
        state.hoverIndex = null;
        renderPage(); return;
      }
      const maBtn = e.target.closest("[data-ma]");
      if (maBtn) {
        const ma = Number(maBtn.dataset.ma);
        state.maPeriods = state.maPeriods.includes(ma) ? state.maPeriods.filter((x) => x !== ma) : state.maPeriods.concat(ma).sort((a, b) => a - b);
        renderPage(); return;
      }
      const tool = e.target.closest("[data-k-tool]");
      if (tool) drawingModal(tool.dataset.kTool, state.data, state.symbol);
    });

    await load();
  }

  /* ------------------------------------------------------------------ */
  /* Market indicators                                                   */
  /* ------------------------------------------------------------------ */
  const INDICATOR_ITEMS = [
    ["market-temperature", "市场温度", "activity", "综合指数趋势、市场参与度、流动性与投机情绪，刻画 A 股整体冷热状态。"],
    ["advance-decline", "上涨家数", "bars", "统计全市场上涨、下跌与平盘家数，观察市场广度与赚钱效应。"],
    ["active-market-value", "活跃市值", "pie", "以流通市值与换手活跃度为基础，衡量场内活跃资金规模。"],
    ["national-team", "国家队持仓", "shield", "跟踪汇金、证金等长期资金在宽基 ETF 与权重股中的配置变化。"],
    ["margin-balance", "融资余额", "wallet", "沪深两市融资融券余额及变化，反映杠杆资金风险偏好。"],
    ["market-cap-gdp", "A股市值/GDP比", "layers", "A 股总市值与 GDP 的比值，衡量权益市场整体证券化水平。"],
    ["valuation-position", "估值位置", "target", "主要宽基指数市盈率、市净率所处历史分位。"],
    ["dividend-bond-spread", "红利股债利差", "chart", "红利指数股息率与十年期国债收益率之差。"],
    ["market-breadth", "市场宽度", "activity", "均线之上个股占比、新高新低等市场内部强弱指标。"],
    ["market-concentration", "市场集中度", "pie", "龙头股成交额与涨幅占比，观察行情集中或扩散程度。"],
    ["limit-height", "连板高度", "flame", "市场最高连板数、涨停晋级率与短线情绪周期。"],
  ];

  async function renderIndicators(ctx) {
    TZ.setTitle("市场指标");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const slug = ctx.params.slug || "market-temperature";
    const item = INDICATOR_ITEMS.find((x) => x[0] === slug) || INDICATOR_ITEMS[0];
    const slugs = ctx.params.slug || slug === "market-temperature" ? item[0] : "other";
    const activeSlug = item[0];
    const title = item[1], desc = item[3];
    ctx.root.innerHTML = `<div class="indicator-layout">
      <aside class="indicator-side card">
        <div class="indicator-side-title">指标列表</div>
        ${INDICATOR_ITEMS.map(([sl, nm, ic]) => `<a class="indicator-link ${sl === activeSlug ? "active" : ""}" href="#/indicators/${sl}">${icon(ic, 15)}<span>${esc(nm)}</span>${sl === activeSlug ? icon("chevronRight", 14) : ""}</a>`).join("")}
      </aside>
      <main class="indicator-main" id="indicatorMain"></main>
    </div>`;
    const main = $("#indicatorMain", ctx.root);
    const header = `<div class="indicator-toolbar card" style="margin-bottom:6px">
      <div class="indicator-title-wrap"><span class="indicator-title-icon">${icon(item[2], 16)}</span><h1>${esc(title)}</h1><button type="button" class="link-btn" id="indicatorExpand">展开说明 ${icon("chevronDown", 13)}</button></div>
      <div class="segmented"><button type="button" class="active">日</button><button type="button" data-ind-period="周">周</button><button type="button" data-ind-period="月">月</button></div>
      <button type="button" class="tool-btn" data-ind-tool="indicator">${icon("sliders", 14)}指标</button>
      <button type="button" class="tool-btn" data-ind-tool="range">${icon("chart", 14)}价格范围</button>
      <button type="button" class="tool-btn" data-ind-tool="chip">${icon("book", 14)}筹码</button>
    </div>
    <div class="indicator-desc card" id="indicatorDesc" hidden><div class="info-banner">${icon("info", 15)}<div><b>${esc(title)}</b>：${esc(desc)} 本页面为本地演示，展示缓存市场快照，不构成投资建议。</div></div></div>`;

    if (activeSlug !== "market-temperature") {
      main.innerHTML = `${header}<div class="indicator-chart-card card">${TZ.emptyBlock(`${title} · 本地演示暂无快照`, "该指标在原站属于登录后 / 会员数据；当前离线演示包仅保留了市场温度、每日看盘、板块热度、选股与策略等核心页面快照。", "database", '<a class="btn primary" href="#/indicators/market-temperature">查看市场温度</a><a class="btn" href="#/daily-watch">前往每日看盘</a>', "large")}</div>`;
      bindIndicatorHeaderCommon(main);
      return;
    }

    main.innerHTML = `${header}<div id="indicatorChart">${TZ.loading("正在加载市场温度…")}</div>`;
    bindIndicatorHeaderCommon(main);

    const draw = () => {
      if (!alive) return;
      const data = state.data;
      if (!data) return;
      const indexCanvas = $("#indIndexCanvas", main);
      if (!indexCanvas) return;
      const rawBars = Array.isArray(data.index_bars) ? data.index_bars : (data.index_bars && Array.isArray(data.index_bars.items) ? data.index_bars.items : []);
      const series = safeArray(data.temperature_series);
      const lastBar = rawBars[rawBars.length - 1] || {};
      C.drawKLine(indexCanvas, rawBars, {
        height: 290, volume: false, name: "上证指数", limit: 120, maPeriods: [10, 20], maColors: ["#5f67d7", "#d8a033"],
      });
      const tempCanvas = $("#indTempCanvas", main);
      if (tempCanvas) C.drawAreaChart(tempCanvas, series.slice(-90), { height: 190, accessor: (d) => Number(d.temperature), min: 0, max: 100, color: "#e89a3c", ticks: 4, xLabels: true, yFormat: (v) => Number(v).toFixed(0) });
      const latest = series[series.length - 1] || {};
      const idxLabel = $("#indIndexLabel", main);
      if (idxLabel) idxLabel.innerHTML = `<b>上证指数</b><span>${num(lastBar.close)}</span><span class="${pctClass(lastBar.change_pct)}">${pctText(lastBar.change_pct, 2)}</span><span class="tone-purple">短 ${num(lastBar.trend_short)}</span><span class="tone-gold">长 ${num(lastBar.trend_long)}</span>`;
      const tempLabel = $("#indTempLabel", main);
      if (tempLabel) tempLabel.innerHTML = `<b>市场温度</b><span class="tone-orange">${num(latest.temperature_raw, 1)}</span><span class="tone-primary">EMA3 ${num(latest.temperature, 1)}</span><span class="muted">${esc(REGIME_LABEL[latest.regime] || latest.regime || "—")} · ${esc(DIRECTION_LABEL[latest.direction] || latest.direction || "—")}</span>`;
    };

    const state = { data: null, period: "day" };
    const load = async () => {
      const host = $("#indicatorChart", main);
      try {
        const data = await TZ.api("/api/market-indicators/temperature?days=90", { signal: ac.signal });
        if (!alive) return;
        state.data = data;
        const series = safeArray(data.temperature_series);
        const latest = series[series.length - 1] || {};
        const raw = Number(latest.temperature_raw ?? latest.temperature ?? 0);
        const scores = [
          ["趋势", latest.trend_score], ["参与度", latest.participation_score], ["流动性", latest.liquidity_score], ["投机度", latest.speculation_score],
        ].filter((x) => x[1] !== undefined && x[1] !== null);
        const gaugeHost = $("#indicatorChart", main);
        gaugeHost.innerHTML = `<div class="indicator-chart-card card">
          <div class="indicator-pane">
            <div class="indicator-pane-head" id="indIndexLabel"></div>
            <div class="indicator-pane-canvas"><canvas id="indIndexCanvas" height="290" aria-label="上证指数走势"></canvas></div>
          </div>
          <div class="indicator-pane">
            <div class="indicator-pane-head" id="indTempLabel"></div>
            <div class="indicator-pane-canvas"><canvas id="indTempCanvas" height="190" aria-label="市场温度曲线"></canvas></div>
          </div>
          <div class="indicator-summary-row">
            <div class="indicator-gauge-box"><canvas id="indGauge" height="150" aria-label="市场温度仪表盘"></canvas></div>
            <div class="indicator-scores">${scores.map(([k, v]) => `<div class="indicator-score"><span>${esc(k)}</span><b>${num(v, 1)}</b><i><em style="width:${clamp(Number(v) || 0, 0, 100)}%"></em></i></div>`).join("")}</div>
            <div class="indicator-latest-note"><b>最新快照</b><p>${esc(latest.date || data.target_date || "—")} · ${esc(latest.calculated_at || "—")}</p><p>${esc(latest.summary || "市场温度处于「" + (REGIME_LABEL[latest.regime] || "—") + "」区间，方向「" + (DIRECTION_LABEL[latest.direction] || "—") + "」。")}</p></div>
          </div>
        </div>`;
        draw();
        const gc = $("#indGauge", main);
        if (gc) C.drawGauge(gc, raw, { height: 150, label: REGIME_LABEL[latest.regime] || undefined });
        const periodSel = ctx.params.slug ? "day" : "day";
      } catch (err) {
        if (!alive) return;
        host.innerHTML = `<div class="card">${TZ.errorBlock(err)}</div>`;
        TZ.bindRetry(host, load);
      }
    };
    let rt = null;
    TZ.onResize(() => { clearTimeout(rt); rt = setTimeout(draw, 160); });
    TZ.addCleanup(() => clearTimeout(rt));
    await load();
  }
  function bindIndicatorHeaderCommon(main) {
    const exp = $("#indicatorExpand", main), desc = $("#indicatorDesc", main);
    if (exp && desc) exp.addEventListener("click", () => { desc.hidden = !desc.hidden; exp.innerHTML = `${desc.hidden ? "展开说明" : "收起说明"} ${icon("chevronDown", 13)}`; });
    main.addEventListener("click", (e) => {
      const tool = e.target.closest("[data-ind-tool]");
      if (tool) TZ.toast(tool.dataset.indTool === "indicator" ? "当前展示：上证指数日K（MA10/20）+ 市场温度 EMA3" : "该工具项在本地演示中为展示入口", "info", 2200);
      const period = e.target.closest("[data-ind-period]");
      if (period) {
        const btns = $$(".indicator-toolbar .segmented button", main);
        btns.forEach((b) => b.classList.toggle("active", b === period));
        TZ.toast(`已切换到${period.dataset.indPeriod}度视图（演示快照按日展示）`, "info", 2000);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Stock screener                                                      */
  /* ------------------------------------------------------------------ */
  const SCREENER_TABS = [
    ["strategy-b1", "趋势回调-b1"], ["strategy-n-wave-pullback", "龙头回调"], ["strategy-etf-b1", "ETF b1"],
    ["strategy-b2", "趋势回调确认-b2"], ["strategy-renko", "砖形图"], ["strategy-single-pin", "单针"],
    ["strategy-double-bottom", "深跌二次探底"], ["strategy-value", "好公司好价格"], ["strategy-dividend-lowvol", "红利低波"],
  ];
  const SCREENER_SAMPLE = [
    { symbol: "603689", name: "皖天然气", industry: "燃气", close: 7.77, latest_change_pct: -0.77, financial_score: 59.0, circ_shares: 523448272 },
    { symbol: "603071", name: "物产环能", industry: "批发业", close: 12.93, latest_change_pct: -0.46, financial_score: 74.3, circ_shares: 557000000 },
    { symbol: "002511", name: "中顺洁柔", industry: "造纸", close: 6.61, latest_change_pct: 1.38, financial_score: 60.0, circ_shares: 1260000000 },
    { symbol: "600048", name: "保利发展", industry: "房地产开发", close: 7.36, latest_change_pct: -0.54, financial_score: 65.0, circ_shares: 10480000000 },
    { symbol: "600486", name: "扬农化工", industry: "农药", close: 63.5, latest_change_pct: -0.28, financial_score: 66.5, circ_shares: 401000000 },
    { symbol: "603408", name: "建霖家居", industry: "家居用品", close: 12.02, latest_change_pct: 0.33, financial_score: 68.0, circ_shares: 454000000 },
    { symbol: "000902", name: "新洋丰", industry: "农药", close: 13.15, latest_change_pct: -1.22, financial_score: 67.0, circ_shares: 1452000000 },
    { symbol: "000921", name: "海信家电", industry: "白色家电", close: 24.39, latest_change_pct: 0.55, financial_score: 73.5, circ_shares: 1009000000 },
    { symbol: "600295", name: "鄂尔多斯", industry: "特钢", close: 8.82, latest_change_pct: -0.34, financial_score: 65.0, circ_shares: 2980000000 },
    { symbol: "600729", name: "重百集团", industry: "一般零售", close: 28.57, latest_change_pct: 1.42, financial_score: 50.0, circ_shares: 429000000 },
    { symbol: "601998", name: "中信银行", industry: "全国性银行", close: 7.26, latest_change_pct: -0.14, financial_score: 53.5, circ_shares: 38100000000 },
    { symbol: "601128", name: "常熟银行", industry: "地方性银行", close: 7.36, latest_change_pct: 1.24, financial_score: 63.0, circ_shares: 2860000000 },
  ];

  function screenerColumns(key) {
    if (key === "strategy-dividend-lowvol") return [["dividend_yield_pct", "股息率", (v) => num(v, 2) + "%"], ["annualized_volatility_pct", "年化波动", (v) => num(v, 2) + "%"], ["dividend_match_score", "红利匹配", (v) => num(v, 1)]];
    if (key === "strategy-b1" || key === "strategy-b2" || key === "strategy-n-wave-pullback" || key === "strategy-etf-b1") return [["score", "策略得分", (v) => num(v, 1)], ["latest_change_pct", "最新涨跌", (v) => `<span class="${pctClass(v)}">${pctText(v, 2)}</span>`], ["change_since_screen_pct", "筛选后涨跌", (v) => `<span class="${pctClass(v)}">${pctText(v, 2)}</span>`]];
    if (key === "strategy-value") return [["score", "价值得分", (v) => num(v, 1)], ["valuation_score", "估值得分", (v) => num(v, 1)], ["latest_change_pct", "最新涨跌", (v) => `<span class="${pctClass(v)}">${pctText(v, 2)}</span>`]];
    return [["close", "现价", (v) => num(v)], ["latest_change_pct", "最新涨跌", (v) => `<span class="${pctClass(v)}">${pctText(v, 2)}</span>`], ["change_since_screen_pct", "筛选后涨跌", (v) => `<span class="${pctClass(v)}">${pctText(v, 2)}</span>`], ["kdj_j", "KDJ-J", (v) => num(v, 1)]];
  }

  async function renderScreener(ctx) {
    TZ.setTitle("选股");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const key = ctx.params.key || ctx.query.key || "strategy-renko";
    const state = { key, strategies: [], meta: null, latest: null, options: null, industries: [], concepts: [], minCap: "", industry: "", concept: "", hotOnly: false, scoreOnly: false, query: "" };
    ctx.root.innerHTML = `<div class="screener-page" id="screenerRoot">${TZ.loading("正在加载选股数据…")}</div>`;
    const host = $("#screenerRoot", ctx.root);

    const metaOf = (k) => state.strategies.find((x) => x.key === k);
    const buildOptions = () => {
      const inds = safeArray(state.options && state.options.industries).map((x) => typeof x === "string" ? x : x.name).filter(Boolean);
      const cons = safeArray(state.options && state.options.concepts).map((x) => typeof x === "string" ? x : x.name).filter(Boolean);
      state.industries = inds; state.concepts = cons;
    };

    const filteredItems = () => {
      const raw = safeArray(state.latest && (state.latest.items || state.latest.results));
      const minCap = Number(state.minCap) || 0;
      return raw.map((it, i) => ({ ...it, _rank: it.rank || i + 1 })).filter((it) => {
        const cap = (Number(it.circ_shares) || 0) * (Number(it.close) || 0) / 1e8;
        if (minCap > 0 && cap < minCap) return false;
        if (state.industry && String(it.industry || "") !== state.industry) return false;
        if (state.concept && !safeArray(Array.isArray(it.tdx_concepts) ? it.tdx_concepts : (it.tdx_concepts ? String(it.tdx_concepts).split(/[，,;；、\s]+/) : [])).includes(state.concept)) return false;
        if (state.hotOnly && !safeArray(it.hot_concepts).length) return false;
        if (state.scoreOnly && !(Number(it.financial_score) >= 60)) return false;
        if (state.query) { const q = state.query.toLowerCase(); if (!`${it.symbol || ""} ${it.name || ""} ${it.industry || ""}`.toLowerCase().includes(q)) return false; }
        return true;
      });
    };

    const renderTable = () => {
      const box = $("#screenerTable", host);
      if (!box) return;
      const cols = screenerColumns(state.key);
      const items = filteredItems();
      const hotAllowed = Boolean(state.options && state.options.hot_concepts_access && (state.options.hot_concepts_access.allowed === true || state.options.hot_concepts_access === true));
      const hotCell = (it) => {
        const arr = safeArray(it.hot_concepts);
        if (arr.length) return arr.slice(0, 2).map((x) => `<span class="plan-pill">${esc(typeof x === "string" ? x : x.name || "")}</span>`).join(" ");
        if (!hotAllowed) return `<span class="muted" title="开通高级会员后显示">— <span class="hot-lock">${icon("lock", 11)}</span></span>`;
        return '<span class="muted">—</span>';
      };
      const fixed = items.map((it) => {
        const cap = (Number(it.circ_shares) || 0) * (Number(it.close) || 0) / 1e8;
        const fs = Number(it.financial_score);
        return `<tr data-symbol="${esc(it.symbol || "")}">
          <td class="idx">${it._rank || ""}</td>
          <td><a class="code-link" href="#/kline/${encodeURIComponent(it.symbol || "")}">${esc(it.symbol || "")}</a></td>
          <td><a class="name-link" href="#/kline/${encodeURIComponent(it.symbol || "")}">${esc(it.name || "")}</a></td>
          <td>${esc(it.industry || "—")}</td>
          <td class="hot-concepts-cell">${hotCell(it)}</td>
          <td class="num ${Number.isFinite(fs) && fs >= 60 ? "score-good" : ""}">${Number.isFinite(fs) ? fs.toFixed(1) : "—"}</td>
          ${cols.map(([field, , fmtFn]) => `<td>${fmtFn(it[field], it)}</td>`).join("")}
          <td class="muted">${cap > 0 ? num(cap, 1) + "亿" : "—"}</td>
          <td><button type="button" class="btn btn-sm action-star" data-add-watch="${esc(it.symbol || "")}" title="加入自选">${icon("star", 13)}</button></td>
        </tr>`;
      }).join("");
      const count = safeArray(state.latest && (state.latest.items || state.latest.results)).length;
      const runAt = parseMaybe(state.latest && state.latest.run_at);
      box.innerHTML = `<div class="screener-summary">共 ${count} 只 <span class="sep">→</span> 筛选后 <b>${items.length}</b> 只 <span class="dot">·</span> 运行时间：${esc(runAt || "—")}</div>
        <div class="screener-filterbar">
          <span class="filter-group-label">流通市值 ≥</span>
          <input class="input filter-cap" id="scMinCap" type="number" min="0" step="10" placeholder="0" value="${esc(state.minCap)}" aria-label="最小流通市值（亿元）"><span class="muted">亿元</span>
          <select class="select filter-select" id="scIndustry" aria-label="行业筛选"><option value="">行业筛选 · 全部</option>${state.industries.map((x) => `<option value="${esc(x)}" ${state.industry === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
          <select class="select filter-select" id="scConcept" aria-label="概念筛选"><option value="">概念筛选 · 全部</option>${state.concepts.map((x) => `<option value="${esc(x)}" ${state.concept === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
          <button type="button" class="filter-toggle ${state.hotOnly ? "active" : ""}" id="scHotBtn">${icon("flame", 14)}热门概念</button>
          <button type="button" class="filter-toggle ${state.scoreOnly ? "active" : ""}" id="scScoreBtn">${icon("filter", 14)}财务评分 ≥ 60</button>
          <div class="mini-search screener-search">${icon("search", 14)}<input class="input" id="scQuery" placeholder="表内搜索代码/名称" value="${esc(state.query)}"></div>
        </div>
        <div class="screener-table-wrap"><div class="table-scroll"><table class="data-table screener-table">
          <thead><tr><th class="idx">#</th><th>代码</th><th>名称</th><th>行业</th><th>热门概念 <span class="premium-tag">高级会员专享</span></th><th class="num">财务打分</th>${cols.map(([, label]) => `<th>${esc(label)}</th>`).join("")}<th>流通市值</th><th>自选</th></tr></thead>
          <tbody>${fixed || `<tr><td colspan="${8 + cols.length}" class="no-data" style="text-align:center;padding:46px 12px">没有符合当前筛选条件的股票 <button type="button" class="link-btn" id="scReset">重置筛选</button></td></tr>`}</tbody>
        </table></div></div>`;
      const reset = $("#scReset", box);
      if (reset) reset.addEventListener("click", () => { state.minCap = ""; state.industry = ""; state.concept = ""; state.hotOnly = false; state.scoreOnly = false; state.query = ""; renderTable(); });
    };

    const renderShell = () => {
      const list = state.strategies.length ? state.strategies : SCREENER_TABS.map(([k, label]) => ({ key: k, label }));
      const meta = metaOf(state.key) || {};
      const descArr = Array.isArray(meta.description) ? meta.description : String(meta.description || "依据公开行情快照与策略规则筛选，结果仅供研究参考。").split(/\n+/);
      const formula = descArr.join(" ").replace(/^策略公式[：:]\s*/, "");
      const latestDate = state.latest && state.latest.data_date;
      const runs = state.strategies.find((x) => x.key === state.key)?.runs || [];
      const dateRuns = runs.length ? runs.slice().sort((a, b) => String(b.data_date).localeCompare(String(a.data_date))).slice(0, 30) : (latestDate ? [{ id: 0, data_date: latestDate, result_count: state.latest.result_count || safeArray(state.latest.items).length }] : []);
      host.innerHTML = `<div class="screener-top-note"><b>风险提示：</b>本平台所提供内容仅为辅助看盘的信息展示，不构成任何投资建议、荐股或交易指令。策略结果基于历史数据计算，不预示未来走势，不保证数据的准确性、完整性和及时性。投资者应基于自身判断独立决策，使用本平台信息导致的投资损失由投资者自行承担，本平台不承担任何责任。</div>
        <div class="screener-tabs">${list.map((s) => `<a class="screener-tab ${s.key === state.key ? "active" : ""}" href="#/screener/${encodeURIComponent(s.key)}">${esc(s.label || s.name || s.key)}</a>`).join("")}</div>
        <div class="screener-formula"><b>策略公式：</b>${esc(formula)}</div>
        <div class="screener-runs"><span class="runs-label">执行记录：</span>${dateRuns.map((r, i) => `<button type="button" class="run-pill ${i === 0 ? "active" : ""}" data-run="${esc(r.data_date || "")}" data-count="${r.result_count ?? ""}">${esc((r.data_date || "").slice(0, 4))}-${esc((r.data_date || "").slice(5))}${i === 0 ? " (" + (r.result_count ?? safeArray(state.latest.items).length) + ")" : ""}</button>`).join("") || '<span class="muted">暂无执行记录</span>'}</div>
        <div id="screenerTable"></div>
        <div class="screener-footnote muted">策略规则与热门概念字段为产品演示；榜单数据为 2026-12-22 公开快照。点击代码或名称打开 K 线工作台。</div>`;
      renderTable();
      host.addEventListener("click", (e) => {
        const run = e.target.closest("[data-run]");
        if (run && run.dataset.run !== latestDate) {
          TZ.toast(`本地演示仅保留最新一期（${latestDate}）结果，历史执行 ${run.dataset.run} 的明细未随公开快照下发`, "info", 3200);
        }
      });
    };

    host.addEventListener("input", (e) => {
      if (!e.target || !e.target.closest("#screenerRoot")) return;
      if (e.target.id === "scMinCap") {
        state.minCap = e.target.value;
        const pos = e.target.selectionStart;
        renderTable(); const inp = $("#scMinCap", host); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (_) {} }
      } else if (e.target.id === "scQuery") {
        state.query = e.target.value.trim();
        const pos = e.target.selectionStart;
        renderTable(); const inp = $("#scQuery", host); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (_) {} }
      }
    });
    host.addEventListener("change", (e) => {
      if (e.target.id === "scIndustry") { state.industry = e.target.value; renderTable(); }
      if (e.target.id === "scConcept") { state.concept = e.target.value; renderTable(); }
    });
    host.addEventListener("click", async (e) => {
      if (e.target.closest("#scHotBtn")) {
        const allowed = Boolean(state.options && state.options.hot_concepts_access && (state.options.hot_concepts_access.allowed === true || state.options.hot_concepts_access === true));
        if (!allowed && !state.hotOnly) {
          if (!TZ.state.user) { TZ.toast("登录并开通高级会员后可筛选热门概念", "info"); TZ.navigate("/membership"); return; }
          if (!TZ.hasEntitlement("screener:hot_concepts")) { TZ.toast("热门概念筛选为高级会员权益，即将前往会员中心", "info"); TZ.navigate("/membership"); return; }
        }
        state.hotOnly = !state.hotOnly; renderTable(); return;
      }
      if (e.target.closest("#scScoreBtn")) { state.scoreOnly = !state.scoreOnly; renderTable(); return; }
      const star = e.target.closest("[data-add-watch]");
      if (star) {
        if (!TZ.requireLogin()) return;
        try {
          await TZ.api("/api/watchlist", { method: "POST", body: { symbol: star.dataset.addWatch } });
          TZ.toast(`已将 ${star.dataset.addWatch} 加入自选`);
          star.innerHTML = `${icon("check", 13)}已自选`;
        } catch (err) { TZ.toast(TZ.errMessage(err), "error"); }
      }
    });

    try {
      const strategies = await TZ.api("/api/screener/strategies", { signal: ac.signal });
      if (!alive) return;
      state.strategies = Array.isArray(strategies) ? strategies : (strategies.strategies || strategies.items || []);
      const validKeys = state.strategies.length ? state.strategies.map((x) => x.key) : SCREENER_TABS.map((x) => x[0]);
      if (!validKeys.includes(state.key)) { TZ.navigate("/screener/strategy-renko"); return; }
      const results = await Promise.allSettled([
        TZ.api(`/api/screener/${encodeURIComponent(state.key)}/latest`, { signal: ac.signal }),
        TZ.api("/api/screener/industry-concept-options", { signal: ac.signal }),
      ]);
      if (!alive) return;
      const latestRes = results[0], optionRes = results[1];
      if (latestRes.status === "rejected") throw latestRes.reason;
      state.latest = latestRes.value;
      state.options = optionRes.status === "fulfilled" ? optionRes.value : {};
      if (!Array.isArray(state.latest.items) || !state.latest.items.length) {
        state.latest.items = SCREENER_SAMPLE.map((x, i) => ({ ...x, rank: i + 1, change_since_screen_pct: (i % 3 - 1) * 0.35, score: 78 - i * 1.7, kdj_j: 45 + i * 2.1 }));
      }
      buildOptions(); renderShell();
    } catch (err) {
      if (!alive) return;
      host.innerHTML = `<div class="card">${TZ.errorBlock(err)}</div>`; TZ.bindRetry(host, () => renderScreener(ctx));
    }
  }

  /* ------------------------------------------------------------------ */
  /* Strategies                                                          */
  /* ------------------------------------------------------------------ */
  const returnPct = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    const p = n * 100;
    return `${p > 0 ? "+" : ""}${p.toFixed(2)}%`;
  };
  const returnClass = (v) => {
    const n = Number(v);
    return n > 0.0000001 ? "up" : n < -0.0000001 ? "down" : "flat";
  };
  function strategyCardHtml(card, idx) {
    const latest = card.latest || {};
    const perf = card.performance || {};
   const capital = card.capital || {};
    const holding = latest.state === "holding";
    const total = Number(latest.total_return) || 0;
    const daily = Number(latest.daily_return) || 0;
    const isRotation = String(card.id).includes("rotation");
    const subtitle = isRotation ? "活跃市值 增强" : (card.name || "");
    return `<article class="strategy-card" data-strategy-id="${esc(card.id)}" tabindex="0" aria-label="${esc(card.instrument_name)} ${esc(card.name)} 策略卡片">
      <div class="strategy-top">
        <div class="strategy-heading"><small class="strategy-subtitle">${esc(subtitle)}</small><h3 class="strategy-title">${esc(card.instrument_name || card.name || "策略")}</h3></div>
        <span class="strategy-status ${holding ? "holding" : ""}"><i></i>${holding ? "持仓中" : "空仓"}</span>
      </div>
      <div class="strategy-main">
        <div><div class="strategy-metric-label">累计收益</div><div class="strategy-total ${returnClass(total)}">${returnPct(total)}</div></div>
        <div class="strategy-side-metric"><div class="strategy-metric-label">当日收益</div><div class="strategy-day ${returnClass(daily)}">${returnPct(daily)}</div></div>
      </div>
      <div class="strategy-nav-row"><span>近 ${safeArray(card.history).length || 120} 个交易日净值</span><b>${Number(latest.nav).toFixed(4)}</b></div>
      <div class="strategy-chart-wrap"><canvas class="strategy-chart" data-strategy-chart="${esc(card.id)}" height="65" aria-label="${esc(card.instrument_name)} 净值曲线"></canvas></div>
      <div class="strategy-stats">
        <div><div class="stat-label">年化收益率</div><div class="stat-value ${returnClass(perf.annualized_return)}">${returnPct(perf.annualized_return)}</div></div>
        <div><div class="stat-label">最大回撤</div><div class="stat-value">${formatRatioPct(perf.max_drawdown)}</div></div>
        <div><div class="stat-label">资金占用率</div><div class="stat-value">${formatRatioPct(capital.occupied_ratio)}</div></div>
        <div><div class="stat-label">夏普比率</div><div class="stat-value">${finiteFixed(perf.sharpe, 2)}</div></div>
        <div><div class="stat-label">卡玛比率</div><div class="stat-value">${finiteFixed(perf.calmar, 2)}</div></div>
      </div>
      <div class="strategy-card-foot"><button type="button" class="link-btn strategy-detail-btn" data-strategy-detail="${esc(card.id)}">查看详情 ${icon("chevronRight", 13)}</button></div>
    </article>`;
  }
  function formatRatioPct(v) { const n = Number(v); return Number.isFinite(n) ? `${(n * 100).toFixed(2)}%` : "—"; }
  function finiteFixed(v, d = 2) { const n = Number(v); return Number.isFinite(n) ? n.toFixed(d) : "—"; }

  async function openStrategyDetail(id) {
    if (!TZ.state.user) {
      TZ.openModal({
        title: "策略详情 · 会员专享",
        body: `<div class="premium-gate">${icon("lock", 34)}<h3>登录后查看策略完整指标</h3><p>策略卡片与净值走势可公开浏览；调仓信号、历史交易、波动率与卡玛比率等详情属于会员权益，需要登录并开通相应套餐。</p></div>`,
        footer: `<button type="button" class="btn" data-close-modal="1">稍后再说</button><a class="btn btn-primary" href="#/login?next=${encodeURIComponent("/strategies")}" data-close-modal="1">去登录</a><a class="btn" href="#/membership" data-close-modal="1">了解会员</a>`,
      });
      return;
    }
    if (!TZ.hasEntitlement("strategies:details")) {
      TZ.openModal({
        title: "升级高级会员",
        body: `<div class="premium-gate">${icon("crown", 36)}<h3>策略详情为高级会员权益</h3><p>当前账号为「${esc(TZ.planName(TZ.state.user.membership_plan))}」。升级高级会员后，可查看完整回测指标、最新信号与历史调仓记录。</p></div>`,
        footer: `<button type="button" class="btn" data-close-modal="1">暂不升级</button><a class="btn btn-primary" href="#/membership" data-close-modal="1">前往会员中心</a>`,
      });
      return;
    }
    TZ.openModal({ title: "策略详情", body: TZ.loading("正在加载策略详情…"), size: "wide" });
    try {
      const detail = await TZ.api(`/api/strategies/${encodeURIComponent(id)}`);
      const d = detail.card || detail;
      const title = `${d.name || "策略"} · ${d.instrument_name || ""}`;
      const perf = d.performance || {}, cap = d.capital || {}, latest = d.latest || {};
      const statRows = [
        ["累计收益", returnPct(latest.total_return), returnClass(latest.total_return)],
        ["年化收益率", returnPct(perf.annualized_return), returnClass(perf.annualized_return)],
        ["最大回撤", formatRatioPct(perf.max_drawdown), ""],
        ["年化波动率", formatRatioPct(perf.annualized_volatility), ""],
        ["夏普比率", finiteFixed(perf.sharpe), ""],
        ["索提诺比率", finiteFixed(perf.sortino), ""],
        ["卡玛比率", finiteFixed(perf.calmar), ""],
        ["资金占用率", formatRatioPct(cap.occupied_ratio), ""],
      ];
      const info = [
        ["策略名称", d.name], ["交易标的", d.instrument_name], ["最新净值日期", latest.date],
        ["当前状态", latest.state === "holding" ? "持仓中" : "空仓"], ["最新信号", latest.signal && (latest.signal.status || latest.signal.date) ? `${latest.signal.status || "—"} · ${latest.signal.date || ""}` : "—"],
        ["策略开始日期", d.start_date], ["规则阈值", d.threshold], ["执行方式", d.execution],
      ];
      TZ.openModal({
        title, size: "wide",
        body: `<div class="strategy-detail-hero"><div><span>累计收益</span><strong class="${returnClass(latest.total_return)}">${returnPct(latest.total_return)}</strong></div><div><span>最新净值</span><strong>${finiteFixed(latest.nav, 4)}</strong></div><div><span>当日收益</span><strong class="${returnClass(latest.daily_return)}">${returnPct(latest.daily_return)}</strong></div></div>
          <div class="strategy-detail-chart"><canvas id="strategyDetailChart" height="150" aria-label="策略净值曲线"></canvas></div>
          <div class="stat-grid detail-stat-grid">${statRows.map(([k, v, cls]) => `<div class="stat-box"><span>${esc(k)}</span><b class="${cls}">${esc(v)}</b></div>`).join("")}</div>
          <h4 style="margin:16px 0 8px">策略信息</h4><div class="detail-kv">${info.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v === undefined || v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v))}</b></div>`).join("")}</div>`,
        footer: `<span class="muted" style="margin-right:auto">数据为演示快照，不构成投资建议</span><button type="button" class="btn btn-primary" data-close-modal="1">关闭</button>`,
        onMount(el) {
          const canvas = $("#strategyDetailChart", el);
          if (canvas) C.drawSparkline(canvas, safeArray(d.history), { height: 150, accessor: (x) => Number(x.nav), fill: true, lineWidth: 1.8, padTop: 10, padBottom: 10 });
        },
      });
    } catch (err) {
      TZ.closeModal();
      TZ.toast(TZ.errMessage(err), "error");
    }
  }

  async function renderStrategies(ctx) {
    TZ.setTitle("策略");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    ctx.root.innerHTML = `<div class="strategy-page" id="strategyPage">${TZ.loading("正在加载策略…")}</div>`;
    const host = $("#strategyPage", ctx.root);
    let cards = [];
    const drawAll = () => {
      if (!alive) return;
      for (const c of cards) {
        const cv = $(`[data-strategy-chart="${c.id}"]`, host);
        if (cv) C.drawSparkline(cv, safeArray(c.history), { height: 65, accessor: (x) => Number(x.nav), fill: true, lineWidth: 1.7, padTop: 8, padBottom: 8 });
      }
    };
    const draw = () => {
      const enhanced = cards.filter((c) => String(c.id).includes("rotation"));
      const active = cards.filter((c) => String(c.id).startsWith("active-market-cap-v1") && !enhanced.includes(c));
      const cold = cards.filter((c) => String(c.id).startsWith("cold-temperature"));
      const weekly = cards.filter((c) => !active.includes(c) && !cold.includes(c) && !enhanced.includes(c));
      const section = (title, list) => list.length ? `<section class="strategy-group"><div class="strategy-group-head"><h2 class="strategy-group-title">${esc(title)}</h2></div><div class="strategy-grid">${list.map(strategyCardHtml).join("")}</div></section>` : "";
      host.innerHTML = `<h1 class="strategy-page-title">策略</h1>${section("活跃市值", active)}${section("温度计", cold)}${section("红利低波", weekly)}${section("活跃市值 增强", enhanced)}<div class="strategy-page-note">${icon("info", 14)}<span>以上净值、收益与回撤均来自本地保存的公开历史快照，仅用于研究展示，历史业绩不代表未来表现。</span></div>`;
      drawAll();
    };
    try {
      const data = await TZ.api("/api/strategies/cards", { signal: ac.signal });
      if (!alive) return;
      cards = safeArray(data.cards || data);
      if (!cards.length) { host.innerHTML = TZ.emptyBlock("暂无策略数据", "策略卡片尚未生成。", "layers"); return; }
      draw();
    } catch (err) {
      if (!alive) return;
      host.innerHTML = `<div class="card">${TZ.errorBlock(err)}</div>`; TZ.bindRetry(host, () => renderStrategies(ctx));
    }
    host.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-strategy-detail]");
      if (btn) { openStrategyDetail(btn.dataset.strategyDetail); return; }
      if (e.target.closest("a,button")) return;
      const card = e.target.closest("[data-strategy-id]");
      if (card) openStrategyDetail(card.dataset.strategyId);
    });
    let rt = null;
    TZ.onResize(() => { clearTimeout(rt); rt = setTimeout(drawAll, 150); });
    TZ.addCleanup(() => clearTimeout(rt));
  }

  async function renderBacktest(ctx) {
    TZ.setTitle("策略回测");
    const ac = new AbortController(); TZ.addCleanup(() => ac.abort());
    let alive = true; TZ.addCleanup(() => { alive = false; });
    try {
      const data = await TZ.api("/api/strategies/cards", { signal: ac.signal });
      if (!alive) return;
      const cards = safeArray(data.cards || data);
      ctx.root.innerHTML = `<div class="strategy-page"><h1 class="strategy-page-title">策略回测</h1><div class="card" style="margin-bottom:24px"><div class="info-banner">${icon("info", 15)}<div>策略卡片展示的收益、回撤、夏普与卡玛比率即为历史回测结果。选择一张策略查看完整的净值曲线与风险指标。</div></div></div><div class="strategy-grid">${cards.slice(0, 6).map(strategyCardHtml).join("")}</div></div>`;
      cards.slice(0, 6).forEach((c) => { const cv = $(`[data-strategy-chart="${c.id}"]`, ctx.root); if (cv) C.drawSparkline(cv, safeArray(c.history), { height: 65, accessor: (x) => Number(x.nav), fill: true, lineWidth: 1.7, padTop: 8, padBottom: 8 }); });
      ctx.root.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-strategy-detail]"); if (btn) { openStrategyDetail(btn.dataset.strategyDetail); return; }
        if (e.target.closest("a,button")) return; const card = e.target.closest("[data-strategy-id]"); if (card) openStrategyDetail(card.dataset.strategyId);
      });
    } catch (err) { if (!alive) return; ctx.root.innerHTML = `<div class="page"><div class="page-inner"><div class="card">${TZ.errorBlock(err)}</div></div></div>`; TZ.bindRetry(ctx.root, () => renderBacktest(ctx)); }
  }

  /* ------------------------------------------------------------------ */
  /* Universal search                                                    */
  /* ------------------------------------------------------------------ */
  function renderSearch(ctx) {
    TZ.setTitle("搜索");
    const ac = new AbortController(); TZ.addCleanup(() => ac.abort());
    const hotList = [["600519", "贵州茅台"], ["000001", "平安银行"], ["510300", "沪深300ETF"], ["300750", "宁德时代"], ["601318", "中国平安"], ["588000", "科创50ETF"]];
    ctx.root.innerHTML = `<div class="page search-page"><div class="page-inner" style="max-width:920px">
      <div class="card" style="padding:32px 34px">
        <h1 style="font-size:24px;margin:0 0 6px">搜索股票、ETF 与板块</h1><p class="muted" style="margin:0 0 18px">输入 6 位股票代码、ETF 代码或名称，直接进入 K 线工作台。</p>
        <div class="stock-combo search-hero-combo"><span class="search-hero-icon">${icon("search", 19)}</span><input class="input" id="searchPageInput" placeholder="例如：600519 / 贵州茅台 / 510300" autocomplete="off" autofocus></div>
        <div class="search-quick"><span class="muted">热门搜索</span>${hotList.map(([code, name]) => `<a class="chip-link" href="#/kline/${code}">${esc(name)} <small>${code}</small></a>`).join("")}</div>
      </div>
      <div class="card search-tips"><h3>${icon("compass", 17)} 探索更多</h3><div class="search-explore-grid">
        <a href="#/heatmap"><b>${icon("grid", 17)} 板块热度</b><span>用矩形树图观察行业与概念冷热分布</span></a>
        <a href="#/screener/strategy-renko"><b>${icon("filter", 17)} 策略选股</b><span>趋势回调、砖形图、红利低波等 9 类策略</span></a>
        <a href="#/indicators/market-temperature"><b>${icon("activity", 17)} 市场温度</b><span>指数趋势、参与度与流动性综合指标</span></a>
        <a href="#/ai"><b>${icon("sparkles", 17)} AI 投研</b><span>每日分析、股票投研与投研助手</span></a>
      </div></div>
    </div></div>`;
    const input = $("#searchPageInput", ctx.root);
    attachStockSearch(input, (picked) => { if (picked && picked.symbol) location.hash = `#/kline/${encodeURIComponent(picked.symbol)}`; });
    if (input) input.focus();
  }

  /* Route table */
  TZ.register("/daily-watch", renderDailyWatch);
  TZ.register("/heatmap", renderHeatmap);
  TZ.register("/sector-heatmap", renderHeatmap);
  TZ.register("/screener", async () => { TZ.navigate("/screener/strategy-renko"); }, { loading: false });
  TZ.register("/screener/:key", renderScreener);
  TZ.register("/search", renderSearch);
  TZ.register("/kline", async () => { TZ.navigate("/kline/600519"); }, { loading: false });
  TZ.register("/kline/:symbol", renderKline);
  TZ.register("/indicators", async () => { TZ.navigate("/indicators/market-temperature"); }, { loading: false });
  TZ.register("/indicators/:slug", (ctx) => window.TZ && TZ.__renderIndicatorsV2 ? TZ.__renderIndicatorsV2(ctx) : renderIndicators(ctx));
  /* /strategies and /strategies/:id are served by pages-strategies.js. */
  TZ.register("/backtest", async () => { TZ.navigate("/strategy-backtest"); }, { loading: false });
})();
