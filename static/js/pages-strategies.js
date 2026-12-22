/*
 * Public strategy tracking workbench.
 *
 * The original site exposes /strategies and /strategies/:id as independent,
 * visitor-safe pages.  This module mirrors that structure: ten cards grouped
 * into four families, a deep-linkable detail page for each card, and a full
 * trade-history page at /strategies/:id/trades.
 */
(function () {
  "use strict";

  const C = window.TZCharts || {};
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (v) => TZ.esc(v === null || v === undefined ? "" : String(v));
  const icon = (name, size = 16) => TZ.icon(name, size);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const num = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const token = (name) => (C.token ? C.token(name) : "#334155");
  const alpha = (color, a) => (C.alpha ? C.alpha(color, a) : color);
  const LIST_KEY = "tz.strategyList.v1";
  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  const GROUPS = [
    { id: "active-cap", title: "活跃市值" },
    { id: "temperature", title: "温度计" },
    { id: "weekly-kdj", title: "红利低波" },
    { id: "portfolio", title: "活跃市值 增强" },
  ];
  const GROUP_TITLE = Object.fromEntries(GROUPS.map((g) => [g.id, g.title]));

  /* ----------------------------- formatting ----------------------------- */
  function signedPct(v) {
    const n = num(v);
    if (n === null) return "—";
    const p = n * 100;
    return `${p > 0 ? "+" : ""}${p.toFixed(2)}%`;
  }
  function plainPct(v) {
    const n = num(v);
    return n === null ? "—" : `${(n * 100).toFixed(2)}%`;
  }
  function wholePct(v) {
    const n = num(v);
    if (n === null) return "—";
    const p = n * 100;
    return `${Math.abs(p - Math.round(p)) < 0.05 ? Math.round(p) : p.toFixed(1)}%`;
  }
  function fixed(v, digits = 2) {
    const n = num(v);
    return n === null ? "—" : n.toFixed(digits);
  }
  function returnClass(v) {
    const n = num(v);
    return n === null || Math.abs(n) < 1e-12 ? "" : n > 0 ? "up" : "down";
  }
  function priceText(v, isEtf) {
    const n = num(v);
    if (n === null) return "—";
    return `${n.toFixed(isEtf ? 3 : 2)} ${isEtf ? "元" : "点"}`;
  }
  function priceNumber(v, isEtf) {
    const n = num(v);
    return n === null ? "—" : n.toFixed(isEtf ? 3 : 2);
  }
  function stateText(state) {
    return { cash: "空仓", pending: "待入场", holding: "持仓中" }[state] || state || "—";
  }
  function stateClass(state) {
    return { cash: "cash", pending: "pending", holding: "holding" }[state] || "cash";
  }
  function signalStatusText(status) {
    return {
      pending: "待入场",
      entered: "已入场",
      missed: "信号确认过晚，已错过入场",
    }[status] || status || "";
  }
  function signalNote(item) {
    const latest = item.latest || {};
    const sig = latest.signal || {};
    const exitDate = latest.position && latest.position.exit_date;
    if (exitDate) return `计划退出 ${exitDate} 收盘`;
    if (latest.state === "pending" && sig.entry_date) return `计划入场 ${sig.entry_date} 开盘`;
    if (sig.status === "missed") return `最近信号 ${sig.date || "—"} · ${signalStatusText("missed")}`;
    return "";
  }
  function latestSignalLine(item) {
    const latest = item.latest || {};
    const sig = latest.signal || {};
    if (!sig.date && !sig.status) return "";
    const status = latest.state === "pending" && sig.status === "entered" ? "pending" : sig.status;
    const date = sig.date || "—";
    const text = signalStatusText(status);
    return `最近信号 ${date}${text ? ` · ${text}` : ""}`;
  }
  function groupOf(card) {
    if (card.rotation) return "portfolio";
    if (card.weekly_kdj) return "weekly-kdj";
    if (card.temperature_signal || String(card.id || "").startsWith("cold-temperature-")) return "temperature";
    return "active-cap";
  }
  function publishedText(value) {
    if (!value) return "";
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value).replace("T", " ").slice(0, 16);
    const p = (n) => String(n).padStart(2, "0");
    return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`;
  }
  function tfLabel(tf) {
    return tf === "week" ? "周" : tf === "month" ? "月" : "日";
  }
  function tfKey(date, tf) {
    const s = String(date || "");
    if (tf === "month") return s.slice(0, 7);
    if (tf === "week") {
      const d = new Date(`${s}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) return s;
      const offset = (d.getUTCDay() + 6) % 7;
      d.setUTCDate(d.getUTCDate() - offset);
      return d.toISOString().slice(0, 10);
    }
    return s;
  }

  /* ------------------------------- list page ------------------------------ */
  function strategyCardHtml(card) {
    const latest = card.latest || {};
    const perf = card.performance || {};
    const cap = card.capital || {};
    const total = num(latest.total_return);
    const daily = num(latest.daily_return);
    const hist = arr(card.history);
    const note = signalNote(card);
    const status = String(card.status || "ready");
    let waiting = "";
    if (status !== "ready" && status !== "restricted") {
      waiting = status === "waiting"
        ? `待更新 ${card.pending_from || card.expected_trade_date || "—"}`
        : "等待策略首次更新。";
    }
    return `<article class="strategy-card" data-strategy-open="${esc(card.id)}" tabindex="0" role="link" aria-label="${esc(card.name)} · ${esc(card.instrument_name)}">
      <div class="strategy-top">
        <div class="strategy-heading">
          <h3 class="strategy-title">${esc(card.instrument_name || card.name || "策略")}</h3>
          ${card.execution && card.execution !== "same_close" ? '<span class="strat-mini-note">指数模拟</span>' : ""}
        </div>
        <span class="strategy-status ${stateClass(latest.state)}"><i></i>${stateText(latest.state)}</span>
      </div>
      <div class="strategy-main">
        <div><div class="strategy-metric-label">累计收益</div><div class="strategy-total ${returnClass(total)}">${signedPct(total)}</div></div>
        <div class="strategy-side-metric"><div class="strategy-metric-label">当日收益</div><div class="strategy-day ${returnClass(daily)}">${signedPct(daily)}</div></div>
      </div>
      <div class="strategy-nav-row"><span>${hist.length ? `近 ${hist.length} 个交易日净值` : "当前净值"}</span><b>${fixed(latest.nav, 4)}</b></div>
      <div class="strategy-chart-wrap"><canvas class="strategy-chart" data-strategy-chart="${esc(card.id)}" height="65" aria-label="${esc(card.instrument_name)} 净值曲线"></canvas></div>
      ${note ? `<div class="strat-card-note">${icon("clock", 13)}<span>${esc(note)}</span></div>` : ""}
      ${waiting ? `<div class="strat-card-alert">${icon("info", 14)}<span>${esc(waiting)}</span></div>` : ""}
      <div class="strategy-stats">
        <div><div class="stat-label">年化收益率</div><div class="stat-value ${returnClass(perf.annualized_return)}">${signedPct(perf.annualized_return)}</div></div>
        <div><div class="stat-label">最大回撤</div><div class="stat-value">${plainPct(perf.max_drawdown)}</div></div>
        <div><div class="stat-label">资金占用率</div><div class="stat-value">${wholePct(cap.occupied_ratio)}</div></div>
        <div><div class="stat-label">夏普比率</div><div class="stat-value">${fixed(perf.sharpe, 2)}</div></div>
        <div><div class="stat-label">卡玛比率</div><div class="stat-value">${fixed(perf.calmar, 2)}</div></div>
      </div>
      <div class="strategy-card-foot">
        <a class="strategy-detail-btn" href="#/strategies/${encodeURIComponent(card.id)}" data-strategy-open="${esc(card.id)}">查看详情 ${icon("chevronRight", 13)}</a>
      </div>
    </article>`;
  }

  function drawCardSparklines(root) {
    if (!C.drawSparkline) return;
    $$("canvas.strategy-chart", root).forEach((cv) => {
      if (cv.offsetParent === null) return;
      const card = (window.__tzStrategyCards || []).find((c) => c.id === cv.dataset.strategyChart);
      if (!card) return;
      C.drawSparkline(cv, arr(card.history), {
        height: 65,
        accessor: (x) => Number(x.nav),
        fill: true,
        fillAlpha: 0.13,
        lineWidth: 1.7,
        padTop: 8,
        padBottom: 8,
        endDot: true,
      });
    });
  }

  async function renderStrategyList(ctx) {
    TZ.setTitle("策略");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const host = ctx.root;
    host.innerHTML = `<div class="strategy-page strategy-list-page"><div class="strategy-loading">${TZ.loading("正在加载策略…")}</div></div>`;

    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(LIST_KEY) || "null"); } catch (_) { saved = null; }
    let activeGroup = saved && GROUP_TITLE[saved.group] ? saved.group : "active-cap";
    let cards = [];
    let loadError = null;
    try {
      const data = await TZ.api("/api/strategies/cards", { signal: ac.signal });
      if (!alive) return;
      cards = arr(data.cards || data);
    } catch (err) {
      if (!alive || (err && err.name === "AbortError")) return;
      loadError = err;
    }
    if (!alive) return;
    window.__tzStrategyCards = cards;
    const page = $(".strategy-page", host);
    if (loadError) {
      page.innerHTML = `${TZ.errorBlock(loadError)}`;
      TZ.bindRetry(page, () => TZ.renderRoute());
      return;
    }
    if (!cards.length) {
      page.innerHTML = `<h1 class="strategy-page-title">策略</h1>${TZ.emptyBlock("暂无可展示的策略。", "策略卡片尚未生成。", "layers")}`;
      return;
    }
    const grouped = Object.fromEntries(GROUPS.map((g) => [g.id, []]));
    cards.forEach((c) => grouped[groupOf(c)].push(c));
    if (!grouped[activeGroup].length) activeGroup = (GROUPS.find((g) => grouped[g.id].length) || {}).id || "active-cap";

    page.innerHTML = `<h1 class="strategy-page-title">策略</h1>
      <div class="strat-group-tabs" role="tablist" aria-label="策略分类">
        ${GROUPS.filter((g) => grouped[g.id].length).map((g) => `<button type="button" role="tab" aria-selected="${g.id === activeGroup}" aria-controls="strat-panel-${g.id}" data-group-tab="${g.id}" class="${g.id === activeGroup ? "active" : ""}">${esc(g.title)}</button>`).join("")}
      </div>
      ${GROUPS.filter((g) => grouped[g.id].length).map((g) => `<section class="strategy-group" id="strat-panel-${g.id}" data-strategy-group="${g.id}" data-mobile-hidden="${g.id !== activeGroup}">
          <div class="strategy-group-head"><h2 class="strategy-group-title">${esc(g.title)}</h2></div>
          <div class="strategy-grid">${grouped[g.id].map(strategyCardHtml).join("")}</div>
        </section>`).join("")}
      <div class="strategy-page-note">以上净值、收益与回撤均来自本地保存的公开历史快照，仅用于研究展示，历史业绩不代表未来表现。</div>`;
    if (saved && typeof saved.scrollY === "number") requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
    requestAnimationFrame(() => drawCardSparklines(page));
    TZ.onResize(() => drawCardSparklines(page));

    const activateTab = (gid) => {
      if (!grouped[gid] || !grouped[gid].length) return;
      activeGroup = gid;
      $$("[data-group-tab]", page).forEach((b) => {
        const on = b.dataset.groupTab === gid;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", String(on));
      });
      $$("[data-strategy-group]", page).forEach((s) => { s.dataset.mobileHidden = String(s.dataset.strategyGroup !== gid); });
      requestAnimationFrame(() => drawCardSparklines(page));
    };
    page.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-group-tab]");
      if (tab) { activateTab(tab.dataset.groupTab); return; }
      const opener = e.target.closest("[data-strategy-open]");
      if (opener) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        saveListState(activeGroup, window.scrollY);
        TZ.navigate(`/strategies/${encodeURIComponent(opener.dataset.strategyOpen)}`);
      }
    });
    page.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest("[data-strategy-open]");
      if (!card || e.target.closest("a,button")) return;
      e.preventDefault();
      saveListState(activeGroup, window.scrollY);
      TZ.navigate(`/strategies/${encodeURIComponent(card.dataset.strategyOpen)}`);
    });
  }
  function saveListState(group, scrollY) {
    try { sessionStorage.setItem(LIST_KEY, JSON.stringify({ group, scrollY })); } catch (_) { /* private mode */ }
  }

  /* --------------------------- stats & rule helpers ----------------------- */
  function tradeStats(trades) {
    const list = arr(trades).filter(Boolean);
    const values = list.map((t) => num(t.return)).filter((v) => v !== null);
    const wins = values.filter((v) => v > 0);
    const losses = values.filter((v) => v < 0);
    const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const avgWin = mean(wins);
    const avgLoss = mean(losses);
    return {
      count: values.length,
      wins: wins.length,
      losses: losses.length,
      avgWin,
      avgLoss,
      winRate: values.length ? wins.length / values.length : null,
      profitLossRatio: avgWin !== null && avgLoss !== null && Math.abs(avgLoss) > 1e-12 ? avgWin / Math.abs(avgLoss) : null,
    };
  }
  function performanceStats(d) {
    const latest = d.latest || {};
    const perf = d.performance || {};
    const cap = d.capital || {};
    const trades = arr(d.trades);
    const st = tradeStats(trades);
    const hold = trades.map((t) => num(t.holding_sessions)).filter((v) => v !== null);
    const avgHold = hold.length ? hold.reduce((a, b) => a + b, 0) / hold.length : null;
    const maxHold = hold.length ? Math.max(...hold) : null;
    const startMs = Date.parse(d.start_date || "");
    const endMs = Date.parse(latest.date || "");
    const annualTrades = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? (trades.length * 365 * 24 * 3600 * 1000) / (endMs - startMs) : null;
    const cells = [];
    const add = (label, value, cls = "") => cells.push({ label, value, cls });
    add("累计收益", signedPct(latest.total_return), returnClass(latest.total_return));
    add("当日收益", signedPct(latest.daily_return), returnClass(latest.daily_return));
    add("当前净值", fixed(latest.nav, 4));
    add("年化收益率", signedPct(perf.annualized_return), returnClass(perf.annualized_return));
    add("最大回撤", plainPct(perf.max_drawdown));
    add("年化波动率", plainPct(perf.annualized_volatility));
    add("夏普比率", fixed(perf.sharpe, 2));
    add("索提诺比率", fixed(perf.sortino, 2));
    add("卡玛比率", fixed(perf.calmar, 2));
    add(perf.drawdown_ongoing ? "回撤持续中" : "回撤持续", num(perf.drawdown_duration_sessions) === null ? "—" : `${Number(perf.drawdown_duration_sessions)} 日`);
    add("资金占用率", wholePct(cap.occupied_ratio));
    add("胜率", st.count ? wholePct(st.winRate) : wholePct(d.win_rate));
    add("盈亏比", st.profitLossRatio === null ? "—" : `${st.profitLossRatio.toFixed(2)} 倍`);
    add("平均盈利", signedPct(st.avgWin), "up");
    add("平均亏损", signedPct(st.avgLoss), "down");
    add("已结束交易", `${trades.length} 笔`);
    add("平均持有", avgHold === null ? "—" : `${avgHold.toFixed(1)} 日`);
    add("最长持有", maxHold === null ? "—" : `${maxHold} 日`);
    add("年均交易", annualTrades === null ? "—" : `${annualTrades.toFixed(1)} 笔`);
    return cells;
  }
  function rulesFor(d) {
    const cfg = d.market_charts || {};
    const sameClose = d.execution === "same_close";
    const inWord = sameClose ? "买入" : "入场";
    const outWord = sameClose ? "卖出" : "退出";
    const feeRate = num(d.etf && d.etf.fee_rate) ?? num(d.rotation && d.rotation.fee_rate);
    const fee = feeRate === null
      ? "指数模拟收益未扣除交易成本。"
      : `每笔成交按成交额的 ${(feeRate * 100).toFixed(2)}% 扣费。`;
    const unavailable = arr(d.unavailable_signal_dates);
    const common = { summary: "", buy: [], sell: [], fee, unavailable, inWord, outWord, sameClose };

    if (d.weekly_kdj) {
      const k = d.weekly_kdj;
      common.summary = "用周线找超卖机会，等周线指标升到高位再卖出。";
      common.buy.push(`空仓时周线 KDJ 的 J 值 ≤ ${k.entry}，按当周最后交易日收盘价买入。`);
      common.sell.push(`周线 KDJ 的 J 值 ≥ ${k.exit}，按信号日收盘价卖出。`);
      return common;
    }
    if (d.active_market_cap_v1 || d.rotation || d.id.startsWith("active-market-cap")) {
      const maDays = num(cfg.active_market_cap && cfg.active_market_cap.ma_days) ?? 10;
      if (d.rotation) {
        const limit = num(d.rotation.position_limit) ?? 1;
        const names = arr(d.rotation.candidates).map((c) => c.name || c.symbol).join("、");
        if (limit > 1) {
          common.summary = "活跃市值进入多头区间，买入当日可交易涨幅靠前的 ETF 等权配置；持仓期间不换仓，退出时一起卖出。";
          common.buy.push("多头触发：活跃市值单日或两日累计涨幅达到策略阈值，并且位于多头区间。");
          common.buy.push(`仓位分配：在候选 ETF（${names}）中选取当日可交易涨幅前 ${limit} 名，各占 ${(100 / limit).toFixed(0)}%；不足 ${limit} 只则空仓。`);
        } else {
          common.summary = "活跃市值进入多头区间，买入当日可交易涨幅第一的 ETF；持仓期间不换仓，退出时卖出。";
          common.buy.push("多头触发：活跃市值单日或两日累计涨幅达到策略阈值，并且位于多头区间。");
          common.buy.push(`仓位分配：在候选 ETF（${names}）中选取当日可交易涨幅第一名，满仓买入。`);
        }
        common.sell.push(`退出条件：活跃市值低于自身 ${maDays} 日均线，按${sameClose ? "当日收盘" : "次日开盘"}卖出。`);
        return common;
      }
      const threshold = num(d.threshold);
      common.summary = "活跃市值进入多头区间才入场，跌破均线后退出。";
      common.buy.push(`入场条件：活跃市值单日或两日累计涨幅 ≥ ${threshold}%，并且位于多头区间；按${sameClose ? "当日收盘" : "次日开盘"}${inWord} ${d.instrument_name || "标的"}。`);
      common.sell.push(`退出条件：活跃市值低于自身 ${maDays} 日均线，按${sameClose ? "当日收盘" : "次日开盘"}${outWord}。`);
      return common;
    }
    const raw = d.temperature_signal === "raw";
    const source = raw ? "原始温度" : "综合温度";
    const threshold = num(cfg.temperature && cfg.temperature.low_threshold) ?? num(d.threshold);
    common.summary = "市场温度进入低温区才入场，等温度回升再退出。";
    common.buy.push(`入场条件：${source}低于 ${threshold} 度；按${sameClose ? "当日收盘" : "次日开盘"}${inWord} ${d.instrument_name || "标的"}。`);
    common.sell.push(`退出条件：${source}高于或等于 ${threshold} 度；按${sameClose ? "当日收盘" : "次日收盘"}${outWord}，等于 ${threshold} 度时维持原仓位。`);
    return common;
  }

  /* ------------------------------ annual rows ----------------------------- */
  function annualRows(d) {
    const history = arr(d.history).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const trades = arr(d.trades);
    const histByYear = new Map();
    for (const h of history) {
      const y = String(h.date).slice(0, 4);
      if (!histByYear.has(y)) histByYear.set(y, []);
      histByYear.get(y).push(h);
    }
    const years = [...histByYear.keys()].sort();
    const benchByDate = new Map();
    for (const r of arr(d.etf_history)) {
      if (num(r.benchmark_nav) !== null) benchByDate.set(String(r.date), Number(r.benchmark_nav));
    }
    const rows = [];
    let previousLast = null;
    let previousBench = null;
    for (const year of years) {
      const hRows = histByYear.get(year);
      const base = previousLast !== null ? Number(previousLast.nav) : (hRows[0].date === d.start_date ? 1 : Number(hRows[0].nav));
      let peak = base;
      let maxDrawdown = 0;
      for (const h of hRows) {
        const y = Number(h.nav);
        if (Number.isFinite(y) && y > 0) {
          if (y > peak) peak = y;
          maxDrawdown = Math.max(maxDrawdown, (peak - y) / peak);
        }
      }
      const lastNav = Number(hRows[hRows.length - 1].nav);
      const strategyReturn = Number.isFinite(lastNav) && base > 0 ? lastNav / base - 1 : null;
      const yt = trades.filter((t) => String(t.exit_date || "").slice(0, 4) === year);
      const st = tradeStats(yt);
      let benchmarkReturn = null;
      const benchRows = hRows.filter((h) => benchByDate.has(String(h.date)));
      if (benchRows.length) {
        const firstBench = benchByDate.get(String(benchRows[0].date));
        const bBase = previousBench !== null ? previousBench : firstBench;
        const lastBench = benchByDate.get(String(benchRows[benchRows.length - 1].date));
        if (bBase > 0) benchmarkReturn = lastBench / bBase - 1;
        previousBench = lastBench;
      }
      const ar = (d.annual_risk || {})[year] || {};
      rows.push({
        year, strategyReturn, maxDrawdown,
        sharpe: num(ar.sharpe), calmar: num(ar.calmar),
        trades: yt.length, pl: st.profitLossRatio, winRate: st.winRate,
        benchmarkReturn,
        excess: strategyReturn !== null && benchmarkReturn !== null ? (strategyReturn - benchmarkReturn) * 100 : null,
      });
      previousLast = hRows[hRows.length - 1];
    }
    rows.reverse();
    return { rows, hasBenchmark: rows.some((r) => r.benchmarkReturn !== null), hasBenchmarkField: Boolean(d.etf && d.etf.benchmark) };
  }

  /* ---------------------------- chart model ------------------------------- */
  function aggregateRows(dailyRows, tf) {
    if (tf === "day") {
      return dailyRows.map((r) => ({
        date: r.date, key: r.date,
        open: Number(r.bar.open), high: Number(r.bar.high), low: Number(r.bar.low), close: Number(r.bar.close),
        nav: num(r.nav), buyHold: num(r.buyHold),
      }));
    }
    const map = new Map();
    for (const r of dailyRows) {
      if (!r.bar) continue;
      const key = tfKey(r.date, tf);
      let b = map.get(key);
      const bar = r.bar;
      if (!b) {
        b = { date: r.date, key, open: Number(bar.open), high: Number(bar.high), low: Number(bar.low), close: Number(bar.close), nav: num(r.nav), buyHold: num(r.buyHold) };
        map.set(key, b);
      } else {
        b.date = r.date;
        b.high = Math.max(b.high, Number(bar.high));
        b.low = Math.min(b.low, Number(bar.low));
        b.close = Number(bar.close);
        if (num(r.nav) !== null) b.nav = num(r.nav);
        if (num(r.buyHold) !== null) b.buyHold = num(r.buyHold);
      }
    }
    return [...map.values()];
  }
  function emaSeries(closes, period) {
    const k = 2 / (period + 1);
    let e = null;
    return closes.map((v) => {
      if (v === null) return null;
      e = e === null ? v : e + (v - e) * k;
      return e;
    });
  }
  function smaSeries(closes, period) {
    let sum = 0;
    return closes.map((v, i) => {
      sum += v ?? 0;
      if (i >= period) sum -= closes[i - period] ?? 0;
      return i >= period - 1 ? sum / period : null;
    });
  }
  function alignedByKey(rows, tf, bars, valueFn) {
    const m = new Map();
    for (const r of rows) m.set(tfKey(r.date, tf), valueFn(r));
    return bars.map((b) => {
      const v = m.get(b.key);
      return num(v);
    });
  }
  function buildChartModel(d, state) {
    const tf = state.timeframe;
    const hist = arr(d.history);
    const histByDate = new Map(hist.map((h) => [h.date, num(h.nav)]));
    const histByBucket = new Map();
    for (const h of hist) histByBucket.set(tfKey(h.date, tf), num(h.nav));
    const dailyRows = [];
    if (d.rotation) {
      const q = arr((d.rotation_quotes || {})[state.symbol]);
      for (const r of q) {
        if (r && r.bar) dailyRows.push({ date: r.date || r.bar.date, bar: r.bar, nav: histByDate.get(r.date || r.bar.date), buyHold: null });
      }
    } else if (arr(d.etf_history).length) {
      for (const r of d.etf_history) {
        if (r && r.bar) dailyRows.push({ date: r.date, bar: r.bar, nav: histByDate.get(r.date), buyHold: num(r.buy_hold_nav) });
      }
    }
    let bars;
    if (tf === "week" && arr(d.weekly_etf_bars).length && !d.rotation) {
      const bh = new Map();
      for (const r of arr(d.etf_history)) if (r.buy_hold_nav !== null && r.buy_hold_nav !== undefined) bh.set(tfKey(r.date, "week"), Number(r.buy_hold_nav));
      bars = d.weekly_etf_bars.map((r) => {
        const key = tfKey(r.date, "week");
        return { date: r.date, key, open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close), nav: histByBucket.get(key), buyHold: bh.get(key) ?? null };
      });
    } else if (dailyRows.length) {
      bars = aggregateRows(dailyRows, tf);
    } else {
      bars = hist.map((h) => ({ date: h.date, key: tfKey(h.date, tf), open: null, high: null, low: null, close: null, nav: num(h.nav), buyHold: null }));
    }
    for (const b of bars) if (b.nav === null || b.nav === undefined) b.nav = histByBucket.get(b.key) ?? null;
    const closes = bars.map((b) => (num(b.close) === null ? null : Number(b.close)));
    const validCloses = closes.filter((v) => v !== null);
    const maShort = closes.every((v) => v !== null) && validCloses.length ? smaSeries(closes, 5) : [];
    const maLong = closes.every((v) => v !== null) && validCloses.length ? smaSeries(closes, 20) : [];
    const model = { bars, detail: d, symbol: state.symbol, hasPrice: bars.some((b) => num(b.close) !== null), maShort, maLong, tempRaw: null, tempEma: null, acValue: null, acMa: null, kdj: null, maDays: 10, tempThreshold: null, kdjEntry: null, kdjExit: null };
    const config = d.market_charts || {};

    if (config.temperature && arr(d.temperature_reconstructions).length) {
      const rows = d.temperature_reconstructions.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const raws = rows.map((r) => num(r.temperature_raw) ?? num(r.temperature));
      const emas = emaSeries(raws, 3);
      const rawByKey = new Map(), emaByKey = new Map();
      rows.forEach((r, i) => { const k = tfKey(r.date, tf); rawByKey.set(k, raws[i]); emaByKey.set(k, emas[i]); });
      model.tempRaw = bars.map((b) => rawByKey.has(b.key) ? rawByKey.get(b.key) : null);
      model.tempEma = bars.map((b) => emaByKey.has(b.key) ? emaByKey.get(b.key) : null);
      model.tempThreshold = num(config.temperature.low_threshold) ?? num(d.threshold) ?? 30;
    }
    if (config.active_market_cap && arr(d.active_market_cap_history).length) {
      model.maDays = num(config.active_market_cap.ma_days) ?? 10;
      model.acValue = alignedByKey(d.active_market_cap_history, tf, bars, (r) => r.value);
      model.acMa = alignedByKey(d.active_market_cap_history, tf, bars, (r) => r[`ma${model.maDays}`] ?? r.ma10);
    }
    if (config.weekly_kdj && arr(d.weekly_kdj_history).length) {
      model.kdjEntry = num(config.weekly_kdj.entry);
      model.kdjExit = num(config.weekly_kdj.exit);
      model.kdj = alignedByKey(d.weekly_kdj_history, tf, bars, (r) => r.j);
    }

    const keyToIndex = new Map();
    bars.forEach((b, i) => keyToIndex.set(b.key, i));
    const markers = new Map();
    const defaultSymbol = d.rotation ? state.symbol : (d.etf && d.etf.symbol) || state.symbol;
    for (const trade of arr(d.trades)) {
      const legs = arr(trade.legs).length ? trade.legs : [Object.assign({ symbol: defaultSymbol }, trade)];
      for (const leg of legs) {
        const sym = String(leg.symbol || defaultSymbol || "");
        if (d.rotation && sym !== String(state.symbol)) continue;
        const points = [
          { type: "buy", date: leg.entry_date || trade.entry_date, price: leg.entry_price ?? trade.entry_price },
          { type: "sell", date: leg.exit_date || trade.exit_date, price: leg.exit_price ?? trade.exit_price },
        ];
        for (const p of points) {
          if (!p.date) continue;
          const idx = keyToIndex.get(tfKey(p.date, tf));
          if (idx === undefined) continue;
          const key = `${idx}|${p.type}`;
          const old = markers.get(key);
          if (old) old.count += 1;
          else markers.set(key, { idx, type: p.type, count: 1, date: p.date, price: num(p.price), symbol: sym });
        }
      }
    }
    model.markers = [...markers.values()];
    model.hasIndicator = Boolean(model.tempRaw || model.acValue || model.kdj);
    const nameBySymbol = new Map(arr(d.rotation && d.rotation.candidates).map((c) => [c.symbol, c.name || c.index_name || c.symbol]));
    model.idxName = (d.market_charts && d.market_charts.index && d.market_charts.index.name)
      || (d.rotation ? (nameBySymbol.get(state.symbol) || state.symbol) : (d.etf && d.etf.symbol) || "K 线");
    return model;
  }

  /* ---------------------------- canvas renderer --------------------------- */
  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function dashed(ctx, x1, y1, x2, y2, color, dash = [3, 3]) {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
    ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
    ctx.stroke();
    ctx.restore();
  }
  function paddedRange(values, padRatio = 0.08) {
    const vals = values.filter((v) => num(v) !== null && Number.isFinite(Number(v))).map(Number);
    if (!vals.length) return { lo: 0, hi: 1 };
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi === lo) { const pad = Math.abs(hi) * 0.03 || 1; return { lo: lo - pad, hi: hi + pad }; }
    const pad = (hi - lo) * padRatio;
    return { lo: lo - pad, hi: hi + pad };
  }
  function makeY(top, height, lo, hi) {
    return (v) => top + (1 - (Number(v) - lo) / (hi - lo)) * height;
  }
  function drawPolyline(ctx, values, xAt, yAt, color, width = 1.5, dash = null) {
    ctx.save();
    ctx.beginPath();
    if (dash) ctx.setLineDash(dash);
    let started = false;
    values.forEach((v, i) => {
      if (v === null || v === undefined || !Number.isFinite(Number(v))) { started = false; return; }
      if (!started) { ctx.moveTo(xAt(i), yAt(v)); started = true; }
      else ctx.lineTo(xAt(i), yAt(v));
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  }
  function drawPaneGrid(ctx, pane, L, R, lo, hi, fmt, ticks = 3) {
    const border = alpha(token("--border"), 0.85);
    const muted = token("--muted");
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = "middle";
    for (let i = 0; i <= ticks; i++) {
      const yy = pane.top + (pane.height * i) / ticks;
      ctx.beginPath();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.moveTo(L, Math.round(yy) + 0.5);
      ctx.lineTo(R, Math.round(yy) + 0.5);
      ctx.stroke();
      const value = hi - ((hi - lo) * i) / ticks;
      ctx.fillStyle = muted;
      ctx.textAlign = "left";
      ctx.fillText(fmt(value), R + 7, yy);
    }
  }
  function lastFinite(series) {
    for (let i = arr(series).length - 1; i >= 0; i--) if (num(series[i]) !== null) return Number(series[i]);
    return null;
  }
  function visibleRange(state, total) {
    const last = Math.max(0, total - 1);
    let start = 0, end = last;
    if (state.view && Number.isFinite(Number(state.view.start)) && Number.isFinite(Number(state.view.end))) {
      start = Math.max(0, Math.min(last, Math.round(Number(state.view.start))));
      end = Math.max(0, Math.min(last, Math.round(Number(state.view.end))));
      if (end <= start) { end = Math.min(last, start + Math.min(24, last)); start = Math.max(0, end - Math.min(24, last)); }
    }
    return { start, end };
  }
  function drawStrategyCanvas(canvas, model, state) {
    if (!canvas || !C.prep) return;
    const total = model.bars.length;
    const vr = visibleRange(state, total);
    if (vr.start > 0 || vr.end < total - 1) {
      const full = model;
      const cut = (series) => arr(series).slice(vr.start, vr.end + 1);
      model = Object.assign({}, full, {
        bars: cut(full.bars), maShort: cut(full.maShort), maLong: cut(full.maLong),
        tempRaw: full.tempRaw ? cut(full.tempRaw) : null, tempEma: full.tempEma ? cut(full.tempEma) : null,
        acValue: full.acValue ? cut(full.acValue) : null, acMa: full.acMa ? cut(full.acMa) : null,
        kdj: full.kdj ? cut(full.kdj) : null,
        markers: arr(full.markers).filter((m) => m.idx >= vr.start && m.idx <= vr.end).map((m) => Object.assign({}, m, { idx: m.idx - vr.start })),
      });
    }
    const H = model.hasIndicator ? 640 : 520;
    canvas.style.height = `${H}px`;
    const p = C.prep(canvas, { height: H });
    if (!p) return;
    const { ctx, width: W, height } = p;
    const d = model.detail, bars = model.bars, n = bars.length;
    const textCol = token("--text"), muted = token("--muted"), border = alpha(token("--border"), 0.9);
    const upCol = token("--up-rgb"), downCol = token("--down-rgb");
    const L = 16, R = W - 62;
    if (!n) {
      ctx.fillStyle = muted; ctx.font = '13px "Microsoft YaHei", sans-serif'; ctx.textAlign = "center";
      ctx.fillText("暂无净值记录。", W / 2, H / 2);
      return;
    }
    const plotW = Math.max(30, R - L);
    const xAt = (i) => L + (n <= 1 ? plotW / 2 : (plotW * i) / (n - 1));
    const mainTop = 34;
    const gap = 30;
    const indH = model.hasIndicator ? 104 : 0;
    const navH = 108;
    const bottom = 24;
    const mainH = Math.max(160, height - mainTop - bottom - navH - indH - (model.hasIndicator ? gap * 2 : gap));
    const main = { top: mainTop, height: mainH, bottom: mainTop + mainH };
    const ind = model.hasIndicator ? { top: main.bottom + gap, height: indH } : null;
    const nav = { top: (ind ? ind.top + indH + gap : main.bottom + gap), height: navH, bottom: (ind ? ind.top + indH + gap : main.bottom + gap) + navH };
    const isEtf = Boolean(d.etf || d.rotation);
    const dec = isEtf ? 3 : 2;
    const hoverGlobal = Number.isInteger(state.hover) && state.hover >= vr.start && state.hover <= vr.end ? state.hover - vr.start : null;
    const hover = hoverGlobal !== null && hoverGlobal >= 0 && hoverGlobal < n ? hoverGlobal : null;
    const curIdx = hover === null ? n - 1 : hover;
    const cur = bars[curIdx];

    /* Main K-line pane */
    let lo = Infinity, hi = -Infinity;
    if (model.hasPrice) {
      for (const b of bars) {
        if (num(b.low) === null || num(b.high) === null) continue;
        lo = Math.min(lo, b.low); hi = Math.max(hi, b.high);
      }
      if (state.indicators.shortTrend) for (const v of model.maShort) if (num(v) !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (state.indicators.longTrend) for (const v of model.maLong) if (num(v) !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
    if (hi === lo) { hi += Math.abs(hi) * 0.03 + 0.1; lo -= Math.abs(lo) * 0.03 + 0.1; }
    const pad = (hi - lo) * 0.07; lo -= pad; hi += pad;
    const py = makeY(main.top, main.height, lo, hi);
    drawPaneGrid(ctx, main, L, R, lo, hi, (v) => Number(v).toFixed(dec), 4);
    if (model.hasPrice) {
      const slot = plotW / Math.max(1, n);
      const bw = Math.max(1, Math.min(7, slot * 0.64));
      for (let i = 0; i < n; i++) {
        const b = bars[i];
        if (num(b.open) === null || num(b.high) === null || num(b.low) === null || num(b.close) === null) continue;
        const isUp = b.close >= b.open;
        const col = isUp ? upCol : downCol;
        const x = xAt(i);
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, Math.min(1.3, slot * 0.14));
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, py(b.high));
        ctx.lineTo(Math.round(x) + 0.5, py(b.low));
        ctx.stroke();
        const topY = py(Math.max(b.open, b.close));
        const botY = py(Math.min(b.open, b.close));
        ctx.fillStyle = col;
        ctx.fillRect(x - bw / 2, topY, bw, Math.max(1, botY - topY));
      }
      if (state.indicators.shortTrend && model.maShort.length) drawPolyline(ctx, model.maShort, xAt, py, "#4f58d9", 1.25);
      if (state.indicators.longTrend && model.maLong.length) drawPolyline(ctx, model.maLong, xAt, py, "#dc9a27", 1.25);
      if (state.indicators.tradeMarkers) {
        const dense = n > 420;
        for (const m of model.markers) {
          if (m.idx < 0 || m.idx >= n) continue;
          const b = bars[m.idx];
          if (!b || num(b.high) === null || num(b.low) === null) continue;
          const x = xAt(m.idx);
          const buy = m.type === "buy";
          if (dense) {
            // Long daily histories contain dozens of trades.  Use compact dots
            // at that scale so labels never bury the candlesticks.
            const y = Math.max(main.top + 4, Math.min(main.bottom - 4, buy ? py(b.low) + 5 : py(b.high) - 5));
            ctx.beginPath();
            ctx.arc(x, y, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = buy ? "#e44747" : "#0b9b76";
            ctx.fill();
            ctx.lineWidth = 0.8;
            ctx.strokeStyle = alpha(token("--surface"), 0.95);
            ctx.stroke();
            continue;
          }
          const label = `${buy ? "买" : "卖"}${m.count > 1 ? `×${m.count}` : ""}`;
          ctx.font = '600 9px "Microsoft YaHei", "Segoe UI", sans-serif';
          const w = Math.max(17, ctx.measureText(label).width + 7);
          const y = Math.max(main.top + 9, Math.min(main.bottom - 9, buy ? py(b.low) + 11 : py(b.high) - 11));
          ctx.fillStyle = buy ? "#e44747" : "#0b9b76";
          rr(ctx, x - w / 2, y - 8, w, 16, 4);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, x, y + 0.5);
        }
      }
    } else {
      ctx.fillStyle = muted; ctx.font = '12px "Microsoft YaHei", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("暂无对应行情", (L + R) / 2, main.top + main.height / 2);
    }

    /* Main pane legend */
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = textCol; ctx.font = '600 11.5px "Microsoft YaHei", "Segoe UI", sans-serif';
    let lx = L;
    const t1 = `${model.idxName} · ${tfLabel(state.timeframe)} K`;
    ctx.fillText(t1, lx, 16); lx += ctx.measureText(t1).width + 20;
    ctx.font = '11px "Microsoft YaHei", "Segoe UI", sans-serif';
    if (model.hasPrice && state.indicators.shortTrend) {
      const v = model.maShort[curIdx];
      ctx.fillStyle = "#4f58d9"; const tx = `MA5 ${num(v) === null ? "—" : Number(v).toFixed(dec)}`;
      ctx.fillText(tx, lx, 16); lx += ctx.measureText(tx).width + 14;
    }
    if (model.hasPrice && state.indicators.longTrend) {
      const v = model.maLong[curIdx];
      ctx.fillStyle = "#dc9a27"; const tx = `MA20 ${num(v) === null ? "—" : Number(v).toFixed(dec)}`;
      ctx.fillText(tx, lx, 16); lx += ctx.measureText(tx).width + 14;
    }
    if (model.hasPrice && model.markers.length && state.indicators.tradeMarkers) {
      ctx.fillStyle = muted; ctx.fillText(`买卖点 ${model.markers.length} 处`, lx, 16);
    }

    /* Indicator pane */
    if (ind) {
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.font = '600 11px "Microsoft YaHei", "Segoe UI", sans-serif';
      if (model.tempRaw) {
        let tlo = 0, thi = 100, ticks = 4;
        const ty = makeY(ind.top, ind.height, tlo, thi);
        drawPaneGrid(ctx, ind, L, R, tlo, thi, (v) => Number(v).toFixed(0), ticks);
        if (model.tempThreshold !== null) {
          const yy = ty(model.tempThreshold);
          dashed(ctx, L, yy, R, yy, "#e8a23a", [4, 4]);
          ctx.fillStyle = "#c4861c"; ctx.font = '10px "Microsoft YaHei", sans-serif'; ctx.textAlign = "right";
          ctx.fillText(`低温线 ${model.tempThreshold}`, R - 6, yy - 7);
        }
        ctx.textAlign = "left"; ctx.font = '600 11px "Microsoft YaHei", "Segoe UI", sans-serif';
        ctx.fillStyle = textCol; let tx = L; const x0 = ind.top + 16;
        const raw = model.tempRaw[curIdx], em = model.tempEma[curIdx];
        ctx.fillText("市场温度计", tx, x0); tx += ctx.measureText("市场温度计").width + 12;
        ctx.fillStyle = "#d98e19"; const s1 = `原始温度 ${num(raw) === null ? "—" : Number(raw).toFixed(1)}`; ctx.fillText(s1, tx, x0); tx += ctx.measureText(s1).width + 12;
        ctx.fillStyle = "#3367d6"; const s2 = `EMA3 ${num(em) === null ? "—" : Number(em).toFixed(1)}`; ctx.fillText(s2, tx, x0);
        drawPolyline(ctx, model.tempRaw, xAt, ty, "#d98e19", 1.35);
        drawPolyline(ctx, model.tempEma, xAt, ty, "#3367d6", 1.35);
      } else if (model.acValue) {
        const rg = paddedRange([...model.acValue, ...model.acMa].filter((v) => v !== null), 0.1);
        const ay = makeY(ind.top, ind.height, rg.lo, rg.hi);
        const fmt = (v) => Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(1)}万` : Number(v).toFixed(0);
        drawPaneGrid(ctx, ind, L, R, rg.lo, rg.hi, fmt, 3);
        drawPolyline(ctx, model.acMa, xAt, ay, "#0e9f79", 1.25);
        drawPolyline(ctx, model.acValue, xAt, ay, "#7c3aed", 1.6);
        ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = '600 11px "Microsoft YaHei", "Segoe UI", sans-serif';
        ctx.fillStyle = textCol; let tx = L; const x0 = ind.top + 16;
        ctx.fillText("活跃市值", tx, x0); tx += ctx.measureText("活跃市值").width + 12;
        const av = model.acValue[curIdx], am = model.acMa[curIdx];
        ctx.fillStyle = "#7c3aed"; const s1 = `${num(av) === null ? "—" : Number(av).toFixed(0)} 亿`; ctx.fillText(s1, tx, x0); tx += ctx.measureText(s1).width + 12;
        ctx.fillStyle = "#0e9f79"; ctx.fillText(`MA${model.maDays} ${num(am) === null ? "—" : Number(am).toFixed(0)}`, tx, x0);
      } else if (model.kdj) {
        const vals = model.kdj.filter((v) => v !== null);
        const rg = paddedRange([...vals, model.kdjEntry ?? 0, model.kdjExit ?? 100], 0.1);
        const ky = makeY(ind.top, ind.height, rg.lo, rg.hi);
        drawPaneGrid(ctx, ind, L, R, rg.lo, rg.hi, (v) => Number(v).toFixed(0), 3);
        if (model.kdjEntry !== null) { const yy = ky(model.kdjEntry); dashed(ctx, L, yy, R, yy, "#2ba767", [4, 4]); }
        if (model.kdjExit !== null) { const yy = ky(model.kdjExit); dashed(ctx, L, yy, R, yy, "#d04c4c", [4, 4]); }
        drawPolyline(ctx, model.kdj, xAt, ky, "#be2c69", 1.5);
        ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = '600 11px "Microsoft YaHei", "Segoe UI", sans-serif';
        ctx.fillStyle = textCol; let tx = L; const x0 = ind.top + 16;
        ctx.fillText("周线 KDJ · J", tx, x0); tx += ctx.measureText("周线 KDJ · J").width + 12;
        const kv = model.kdj[curIdx];
        ctx.fillStyle = "#be2c69"; const s1 = `${num(kv) === null ? "—" : Number(kv).toFixed(2)}`; ctx.fillText(s1, tx, x0); tx += ctx.measureText(s1).width + 14;
        ctx.fillStyle = "#2ba767"; ctx.fillText(`买入线 J≤${model.kdjEntry}`, tx, x0); tx += ctx.measureText(`买入线 J≤${model.kdjEntry}`).width + 12;
        ctx.fillStyle = "#d04c4c"; ctx.fillText(`卖出线 J≥${model.kdjExit}`, tx, x0);
      }
    }

    /* Strategy NAV pane */
    const navVals = bars.map((b) => num(b.nav));
    const bhVals = bars.map((b) => num(b.buyHold));
    const rg = paddedRange([...navVals, ...bhVals], 0.09);
    const ny = makeY(nav.top, nav.height, rg.lo, rg.hi);
    drawPaneGrid(ctx, nav, L, R, rg.lo, rg.hi, (v) => Number(v).toFixed(3), 3);
    const firstValid = navVals.findIndex((v) => v !== null);
    if (firstValid >= 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(xAt(firstValid), nav.top + nav.height);
      for (let i = firstValid; i < n; i++) if (navVals[i] !== null) ctx.lineTo(xAt(i), ny(navVals[i]));
      const lastValid = navVals.length - 1;
      ctx.lineTo(xAt(lastValid), nav.top + nav.height);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, nav.top, 0, nav.top + nav.height);
      grad.addColorStop(0, "rgba(37, 99, 235, 0.17)");
      grad.addColorStop(1, "rgba(37, 99, 235, 0.015)");
      ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
    }
    drawPolyline(ctx, bhVals, xAt, ny, "#14a37b", 1.15, [4, 3]);
    drawPolyline(ctx, navVals, xAt, ny, "#2563eb", 1.8);
    if (firstValid >= 0) {
      const nx = xAt(n - 1), nv = navVals[n - 1];
      if (nv !== null) {
        ctx.beginPath(); ctx.arc(nx, ny(nv), 2.4, 0, Math.PI * 2); ctx.fillStyle = "#2563eb"; ctx.fill();
      }
    }
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    let nx0 = L; const navLegendY = nav.top - 10;
    ctx.font = '600 11px "Microsoft YaHei", "Segoe UI", sans-serif'; ctx.fillStyle = textCol;
    ctx.fillText("策略净值", nx0, navLegendY); nx0 += ctx.measureText("策略净值").width + 8;
    const nv = navVals[curIdx];
    ctx.fillStyle = "#2563eb"; const navTxt = `${bars[curIdx].date} ${num(nv) === null ? "—" : Number(nv).toFixed(4)}`;
    ctx.fillText(navTxt, nx0, navLegendY); nx0 += ctx.measureText(navTxt).width + 18;
    if (bhVals.some((v) => v !== null)) {
      ctx.fillStyle = "#14a37b"; const bv = bhVals[curIdx];
      ctx.fillText(`ETF 买入持有 ${num(bv) === null ? "—" : Number(bv).toFixed(4)}`, nx0, navLegendY);
    }

    /* Date axis under the NAV pane */
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.fillStyle = muted; ctx.textBaseline = "middle";
    const count = W < 560 ? 3 : 5;
    const ticks = [...new Set(Array.from({ length: count }, (_, i) => Math.round((n - 1) * i / (count - 1))))];
    const dateLabel = (idx) => {
      const s = String(bars[idx] && bars[idx].date || "");
      return s.length >= 7 ? s.slice(0, 7) : s;
    };
    ticks.forEach((idx, k) => {
      ctx.textAlign = k === 0 ? "left" : k === ticks.length - 1 ? "right" : "center";
      const x = k === 0 ? L : k === ticks.length - 1 ? R : xAt(idx);
      ctx.fillText(dateLabel(idx), x, height - 9);
    });

    /* Crosshair and floating tooltip */
    if (hover !== null) {
      const x = xAt(hover);
      dashed(ctx, x, main.top, x, main.bottom, alpha(muted, 0.52), [3, 3]);
      if (ind) dashed(ctx, x, ind.top, x, ind.top + ind.height, alpha(muted, 0.42), [3, 3]);
      dashed(ctx, x, nav.top, x, nav.top + nav.height, alpha(muted, 0.52), [3, 3]);
      if (model.hasPrice && num(cur.close) !== null) {
        const cy = py(cur.close);
        ctx.beginPath(); ctx.arc(x, cy, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#fff"; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = "#2563eb"; ctx.stroke();
      }
      const rows = [];
      rows.push({ text: cur.date, color: textCol, bold: true });
      if (num(cur.open) !== null) {
        rows.push({ text: `开 ${priceNumber(cur.open, isEtf)}  高 ${priceNumber(cur.high, isEtf)}  低 ${priceNumber(cur.low, isEtf)}  收 ${priceNumber(cur.close, isEtf)}`, color: muted });
      }
      if (num(cur.nav) !== null) rows.push({ text: `策略净值 ${Number(cur.nav).toFixed(4)}`, color: "#2563eb" });
      if (model.tempRaw) rows.push({ text: `原始温度 ${num(model.tempRaw[hover]) === null ? "—" : Number(model.tempRaw[hover]).toFixed(1)}  EMA3 ${num(model.tempEma[hover]) === null ? "—" : Number(model.tempEma[hover]).toFixed(1)}`, color: "#b7791f" });
      if (model.acValue) rows.push({ text: `活跃市值 ${num(model.acValue[hover]) === null ? "—" : Number(model.acValue[hover]).toFixed(0)} 亿  MA${model.maDays} ${num(model.acMa[hover]) === null ? "—" : Number(model.acMa[hover]).toFixed(0)}`, color: "#7c3aed" });
      if (model.kdj) rows.push({ text: `周线 KDJ · J ${num(model.kdj[hover]) === null ? "—" : Number(model.kdj[hover]).toFixed(2)}`, color: "#be2c69" });
      const boxW = Math.min(258, W - 20);
      ctx.font = '10.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      const lineH = 17;
      const boxH = rows.length * lineH + 15;
      const boxX = x > W * 0.64 ? L + 6 : R - boxW - 8;
      const boxY = main.top + 9;
      ctx.save();
      ctx.shadowColor = "rgba(15,23,42,.14)"; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
      ctx.fillStyle = alpha(token("--surface"), 0.98);
      ctx.strokeStyle = border;
      rr(ctx, boxX, boxY, boxW, boxH, 7); ctx.fill(); ctx.shadowColor = "transparent"; ctx.stroke();
      ctx.restore();
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      rows.forEach((r, ri) => {
        ctx.font = `${r.bold ? "600 " : ""}10.5px "Segoe UI", "Microsoft YaHei", sans-serif`;
        ctx.fillStyle = r.color || muted;
        ctx.fillText(r.text, boxX + 9, boxY + 14 + ri * lineH);
      });
    }
  }

  /* ------------------------------ detail DOM ------------------------------ */
  function chartToolbarHtml(d, state) {
    const isRotation = Boolean(d.rotation && arr(d.rotation.candidates).length);
    const symbolControl = isRotation
      ? `<label class="strat-symbol-label" for="stratSymbolSelect">K 线标的</label><select id="stratSymbolSelect" class="select strat-symbol-select" aria-label="K 线标的">${arr(d.rotation.candidates).map((c) => `<option value="${esc(c.symbol)}" ${c.symbol === state.symbol ? "selected" : ""}>${esc(c.name || c.symbol)} ${esc(c.symbol)}</option>`).join("")}</select>`
      : `<span class="strat-instrument-chip">${esc((d.market_charts && d.market_charts.index && d.market_charts.index.name) || (d.etf && d.etf.symbol) || "K 线")}</span>`;
    const frames = ["day", "week", "month"];
    return `<div class="strat-chart-toolbar" role="toolbar" aria-label="策略图表快捷操作">
      <div class="strat-toolbar-left">
        <span class="strat-chart-title">${icon("chart", 16)} 策略主图</span>
        ${symbolControl}
        ${arr(d.weekly_etf_bars).length ? '<span class="strat-mini-note">前复权</span>' : ""}
      </div>
      <div class="strat-toolbar-right">
        <div class="strat-segment" role="group" aria-label="K 线周期">
          ${frames.map((f) => `<button type="button" data-strat-timeframe="${f}" class="${state.timeframe === f ? "active" : ""}" aria-pressed="${state.timeframe === f}">${tfLabel(f)}</button>`).join("")}
        </div>
        <div class="strat-indicator-toggles" role="group" aria-label="主图指标">
          <label><input type="checkbox" data-strat-ind="shortTrend" ${state.indicators.shortTrend ? "checked" : ""}> <span>短趋势</span></label>
          <label><input type="checkbox" data-strat-ind="longTrend" ${state.indicators.longTrend ? "checked" : ""}> <span>长趋势</span></label>
          <label><input type="checkbox" data-strat-ind="tradeMarkers" ${state.indicators.tradeMarkers ? "checked" : ""}> <span>买卖点</span></label>
        </div>
      </div>
    </div>`;
  }
  function headerHtml(d) {
    const latest = d.latest || {};
    const note = signalNote(d);
    const sigLine = latestSignalLine(d);
    const hasReplay = Boolean((d.etf && d.etf.index_strategy_id) || d.etf_strategy_id);
    return `<header class="strat-head">
      <div class="strat-head-top">
        <a class="strat-back" href="#/strategies" data-strat-back>${icon("arrowLeft", 16)}<span>返回策略</span></a>
        <div class="strat-asof">收益截至 <b>${esc(latest.date || "—")}</b>${latest.published_at ? `<span title="更新于 ${esc(publishedText(latest.published_at))}"> · 更新于 ${esc(publishedText(latest.published_at))}</span>` : ""}</div>
      </div>
      <div class="strat-title-row">
        <div>
          <h1 class="strat-detail-title">${esc(d.name || "策略")} <span class="strat-title-dot">·</span> ${esc(d.instrument_name || "")}</h1>
          <div class="strat-head-meta">
            <span class="strategy-status ${stateClass(latest.state)}"><i></i>${stateText(latest.state)}</span>
            ${d.execution !== "same_close" ? '<span class="strat-pill">指数模拟</span>' : ""}
            ${hasReplay ? '<span class="strat-pill blue">指数回放</span>' : ""}
            ${sigLine ? `<span class="strat-pill muted">${esc(sigLine)}</span>` : ""}
          </div>
        </div>
        ${note ? `<div class="strat-head-note">${icon("clock", 14)}<span>${esc(note)}</span></div>` : ""}
      </div>
    </header>`;
  }
  function summaryStripHtml(d) {
    const latest = d.latest || {}, perf = d.performance || {}, cap = d.capital || {};
    const cells = [
      ["累计收益", signedPct(latest.total_return), returnClass(latest.total_return)],
      ["年化收益率", signedPct(perf.annualized_return), returnClass(perf.annualized_return)],
      ["最大回撤", plainPct(perf.max_drawdown), ""],
      ["夏普比率", fixed(perf.sharpe, 2), ""],
      ["资金占用率", wholePct(cap.occupied_ratio), ""],
    ];
    return `<div class="strat-summary-strip">${cells.map(([label, value, cls], i) => `<div class="strat-summary-cell ${i === 0 ? "featured" : ""}"><div class="strat-summary-label">${label}</div><div class="strat-summary-value ${cls}">${value}</div></div>`).join("")}</div>`;
  }
  function statsSectionHtml(d) {
    const cells = performanceStats(d);
    return `<section class="strat-panel strat-stats-panel" aria-label="收益与交易统计">
      <div class="strat-section-head">
        <div><h2>收益与交易统计</h2><p>从跟踪首日起按交易日计算，收益与风险指标均基于已保存的历史净值。</p></div>
        <button type="button" class="strat-help-btn" data-strat-help aria-label="查看指标计算方式">${icon("info", 14)} 查看指标计算方式</button>
      </div>
      <div class="strat-stat-grid">${cells.map((c) => `<div class="strat-stat"><div class="strat-stat-label">${esc(c.label)}</div><div class="strat-stat-value ${c.cls || ""}">${c.value}</div></div>`).join("")}</div>
    </section>`;
  }
  function rulesSectionHtml(d) {
    const r = rulesFor(d);
    return `<section class="strat-panel strat-rules-panel" aria-label="交易规则">
      <div class="strat-section-head"><div><h2>交易规则</h2><p>${esc(r.summary)}</p></div></div>
      <div class="strat-rule-grid">
        <div class="strat-rule-box buy"><div class="strat-rule-label">${icon("arrowDown", 14)} ${r.inWord}规则</div>${r.buy.map((x) => `<p>${esc(x)}</p>`).join("")}</div>
        <div class="strat-rule-box sell"><div class="strat-rule-label">${icon("arrowUp", 14)} ${r.outWord}规则</div>${r.sell.map((x) => `<p>${esc(x)}</p>`).join("")}</div>
      </div>
      <div class="strat-rule-foot"><span>${icon("info", 13)} ${esc(r.fee)}</span>${r.unavailable.length ? `<span class="strat-rule-warning">${r.unavailable.length} 个交易日信号缺失，沿用原仓位。</span>` : ""}</div>
    </section>`;
  }
  function tradeTableHtml(d, fullPage = false) {
    const trades = arr(d.trades);
    const sameClose = d.execution === "same_close";
    if (!trades.length) return `<div class="strategy-empty">暂无已结束交易。</div>`;
    const cached = new Map(arr(d.rotation && d.rotation.candidates).map((c) => [c.symbol, c]));
    const isEtf = Boolean(d.etf || d.rotation);
    const defaultSymbol = (d.etf && d.etf.symbol) || (d.market_charts && d.market_charts.index && d.market_charts.index.symbol) || "";
    const rows = trades.map((t) => {
      const legs = arr(t.legs).length ? t.legs : [Object.assign({ symbol: defaultSymbol }, t)];
      const names = legs.map((leg) => {
        const symbol = String(leg.symbol || t.symbol || defaultSymbol || "");
        const cand = cached.get(symbol) || {};
        const displayName = cand.name || d.instrument_name || symbol || "—";
        const entry = leg.entry_price !== undefined ? leg.entry_price : t.entry_price;
        const exit = leg.exit_price !== undefined ? leg.exit_price : t.exit_price;
        const weight = num(leg.entry_weight);
        const hrefSymbol = symbol ? `#/kline/${encodeURIComponent(symbol)}` : "";
        const nameHtml = symbol ? `<a class="strat-trade-name" href="${hrefSymbol}" title="查看 ${esc(symbol)} K 线">${esc(displayName)}</a>` : `<span class="strat-trade-name">${esc(displayName)}</span>`;
        const meta = [];
        if (symbol) meta.push(symbol);
        if (num(entry) !== null) meta.push(`买 ${priceNumber(entry, isEtf)}`);
        if (weight !== null) meta.push(`${wholePct(weight)}`);
        if (num(exit) !== null && legs.length > 1) meta.push(`卖 ${priceNumber(exit, isEtf)}`);
        return `<div class="strat-trade-leg">${nameHtml}<span class="strat-leg-meta">${esc(meta.join(" · "))}</span></div>`;
      }).join("");
      const exitDate = t.exit_date || legs.map((l) => l.exit_date).filter(Boolean).sort().pop() || "—";
      return `<tr>
        <td class="strat-trade-instrument">${names}</td>
        ${sameClose ? "" : `<td class="strat-mono">${esc(t.signal_date || "—")}</td>`}
        <td class="strat-mono">${esc(t.entry_date || "—")}</td>
        <td class="strat-mono">${esc(exitDate)}</td>
        <td class="strat-mono">${num(t.holding_sessions) === null ? "—" : `${Number(t.holding_sessions)} 天`}</td>
        <td class="strat-mono strat-return ${returnClass(t.return)}">${signedPct(t.return)}</td>
      </tr>`;
    }).join("");
    const head = sameClose
      ? ["买入品种", "买入日期", "卖出日期", "持有天数", "收益"]
      : ["买入品种", "信号日期", "入场日期", "退出日期", "持有天数", "收益"];
    return `<div class="strat-table-wrap ${fullPage ? "strat-table-full" : "strat-table-scroll"}"><table class="strat-trade-table" aria-label="交易记录明细"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function tradesSectionHtml(d) {
    const n = arr(d.trades).length;
    return `<section class="strat-panel strat-trades-panel" aria-label="交易记录">
      <div class="strat-section-head"><div><h2>交易记录</h2><p>已结束交易共 ${n} 笔；点击标的可查看本地 K 线。</p></div><a class="strat-more-link" href="#/strategies/${encodeURIComponent(d.id)}/trades">查看全部 ${n} 笔 ${icon("chevronRight", 13)}</a></div>
      ${tradeTableHtml(d)}
    </section>`;
  }
  function annualSectionHtml(d) {
    const { rows, hasBenchmark, hasBenchmarkField } = annualRows(d);
    if (!rows.length) return `<section class="strat-panel strat-annual-panel"><div class="strat-section-head"><div><h2>年度表现</h2></div></div><div class="strategy-empty">暂无年度净值记录。</div></section>`;
    const head = ["年份", "策略收益率", "年内最大回撤", "夏普比率", "卡玛比率", "平仓笔数", "盈亏比", "胜率"];
    if (hasBenchmark || hasBenchmarkField) head.push("基准收益率", "超额收益（百分点）");
    const body = rows.map((r) => `<tr>
      <td class="strat-mono"><b>${esc(r.year)}</b></td>
      <td class="strat-mono strat-return ${returnClass(r.strategyReturn)}">${signedPct(r.strategyReturn)}</td>
      <td class="strat-mono">${plainPct(r.maxDrawdown)}</td>
      <td class="strat-mono">${fixed(r.sharpe, 2)}</td>
      <td class="strat-mono">${fixed(r.calmar, 2)}</td>
      <td class="strat-mono">${r.trades} 笔</td>
      <td class="strat-mono">${r.pl === null ? "—" : `${r.pl.toFixed(2)} 倍`}</td>
      <td class="strat-mono">${r.winRate === null ? "—" : wholePct(r.winRate)}</td>
      ${(hasBenchmark || hasBenchmarkField) ? `<td class="strat-mono strat-return ${returnClass(r.benchmarkReturn)}">${signedPct(r.benchmarkReturn)}</td><td class="strat-mono">${r.excess === null ? "—" : `${r.excess > 0 ? "+" : ""}${r.excess.toFixed(2)}`}</td>` : ""}
    </tr>`).join("");
    const benchNote = d.etf && d.etf.benchmark ? `基准：${d.etf.benchmark.name || d.etf.benchmark.symbol || "—"}` : "";
    return `<section class="strat-panel strat-annual-panel" aria-label="年度表现">
      <div class="strat-section-head"><div><h2>年度表现</h2>${benchNote ? `<p>${esc(benchNote)}</p>` : ""}</div></div>
      <div class="strat-table-wrap strat-table-full"><table class="strat-annual-table" title="年度表现明细"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>
    </section>`;
  }
  function detailShellHtml(d, state) {
    const aria = `${d.instrument_name || d.name} 策略主图：K 线、市场指标与策略净值`;
    return `${headerHtml(d)}
      ${summaryStripHtml(d)}
      <section class="strat-panel strat-chart-card" aria-label="策略主图">
        ${chartToolbarHtml(d, state)}
        <div id="stratReadout" class="strat-readout"></div>
        <div class="strat-chart-wrap"><canvas id="stratMainChart" class="strat-main-canvas" role="img" aria-label="${esc(aria)}"></canvas></div>
        <div class="strat-chart-foot">${icon("info", 13)} 滚轮缩放时间轴，按住拖动平移，悬停查看历史数据；复权、指标和买卖点会随周期切换同步重算。</div>
      </section>
      ${statsSectionHtml(d)}
      ${rulesSectionHtml(d)}
      ${tradesSectionHtml(d)}
      ${annualSectionHtml(d)}`;
  }
  function tradesPageHtml(d) {
    const trades = arr(d.trades);
    const st = tradeStats(trades);
    const latest = d.latest || {};
    return `<header class="strat-head strat-trades-head">
        <div class="strat-head-top"><a class="strat-back" href="#/strategies/${encodeURIComponent(d.id)}" data-strat-back>${icon("arrowLeft", 16)}<span>返回策略详情</span></a></div>
        <div class="strat-title-row"><div><h1 class="strat-detail-title">${esc(d.name || "策略")} <span class="strat-title-dot">·</span> ${esc(d.instrument_name || "")}</h1><div class="strat-head-meta"><span class="strategy-status ${stateClass(latest.state)}"><i></i>${stateText(latest.state)}</span><span class="strat-pill muted">交易记录 ${trades.length} 笔</span><span class="strat-pill muted">已实现盈亏合计 <b class="${returnClass(trades.reduce((a, t) => a + (num(t.pnl) || 0), 0))}">${signedPct(trades.reduce((a, t) => a + (num(t.return) || 0), 0) / Math.max(1, trades.length))}</b>（收益率均值）</span></div></div></div>
      </header>
      <section class="strat-panel strat-trades-panel strat-trades-full" aria-label="全部交易记录">
        <div class="strat-trade-overview"><div><span>已结束交易</span><b>${trades.length} 笔</b></div><div><span>盈利交易</span><b class="up">${st.wins} 笔</b></div><div><span>亏损交易</span><b class="down">${st.losses} 笔</b></div><div><span>胜率</span><b>${wholePct(st.winRate)}</b></div><div><span>盈亏比</span><b>${st.profitLossRatio === null ? "—" : `${st.profitLossRatio.toFixed(2)} 倍`}</b></div></div>
        ${tradeTableHtml(d, true)}
      </section>`;
  }
  function showMetricHelp() {
    const body = `<div class="strat-help"><p>以下为页面展示的统计口径说明，所有指标均按策略跟踪期内的历史净值与已结束交易计算。</p>
      <h4>净值与收益</h4>
      <ul><li>累计收益 = 最新净值 / 初始净值 1 − 1；当日收益 = 当日净值 / 前一交易日净值 − 1。</li>
      <li>年化收益率 = (1 + 累计收益)<sup>365 / 自然日天数</sup> − 1。</li>
      <li>年度收益按自然年独立计算：以上一年最后一个净值为基期；首年以 1 为基期，或在上一年缺失时使用当年第一条净值。</li></ul>
      <h4>风险指标</h4>
      <ul><li>最大回撤：逐日计算 1 − 当日净值 / 截至当日最高净值，取区间最大值。回撤持续为从高点次日到首次恢复或创新高所经历的交易日数；尚未恢复的标注“回撤持续中”。</li>
      <li>年化波动率 = 日收益样本标准差 × √252。夏普比率 = 日收益均值 / 样本标准差 × √252（无风险利率按 0）。</li>
      <li>索提诺比率 = 日收益均值 / 下行波动率 × √252；目标收益为 0，正收益记 0，负收益保留后平方平均再开方。</li>
      <li>卡玛比率 = 年化收益率 / 最大回撤（最大回撤按正数参与计算）。</li></ul>
      <h4>交易与仓位</h4>
      <ul><li>胜率 = 盈利平仓笔数 / 全部已结束交易；盈亏比 = 平均盈利收益率 / 平均亏损收益率的绝对值。</li>
      <li>平均持有、最长持有按已结束交易的持有交易日统计；年均交易 = 交易笔数 × 365 / 跟踪自然日天数。</li>
      <li>资金占用率 = 开盘前已有持仓的交易日 / 跟踪总交易日；收盘买入当天不计入，收盘卖出当天计入。</li></ul>
      <p class="strat-help-note">日收益不足 2 条、分母为 0 或缺少数据时，相关比率显示为“—”。</p></div>`;
    TZ.openModal({
      title: "指标说明",
      body,
      size: "wide",
      footer: `<button type="button" class="btn btn-primary" data-close-modal="1">关闭指标说明</button>`,
    });
  }
  async function ensureRotationQuotes(d, symbol) {
    if (arr((d.rotation_quotes || {})[symbol]).length) return true;
    try {
      const data = await TZ.api(`/api/instruments/${encodeURIComponent(symbol)}/daily-bars?limit=1000`);
      const bars = arr(data.bars || data);
      if (!bars.length) return false;
      d.rotation_quotes = d.rotation_quotes || {};
      d.rotation_quotes[symbol] = bars.map((b) => ({ date: b.date, bar: { date: b.date, open: b.open, high: b.high, low: b.low, close: b.close }, suspended: false }));
      return true;
    } catch (_) { return false; }
  }
  function initialStrategySymbol(d) {
    if (!d.rotation) return (d.etf && d.etf.symbol) || (d.market_charts && d.market_charts.index && d.market_charts.index.symbol) || "";
    const keys = Object.keys(d.rotation_quotes || {}).filter((k) => arr(d.rotation_quotes[k]).length);
    if (keys.length) return keys[0];
    if (d.rotation_quote_symbol) return d.rotation_quote_symbol;
    for (let i = arr(d.trades).length - 1; i >= 0; i--) {
      const t = d.trades[i];
      if (arr(t.legs).length && t.legs[0].symbol) return t.legs[0].symbol;
      if (t.symbol) return t.symbol;
    }
    return (arr(d.rotation.candidates)[0] || {}).symbol || "";
  }
  function readoutText(model, idx) {
    if (!model || !model.bars.length) return '<span class="muted">暂无对应行情</span>';
    const d = model.detail, isEtf = Boolean(d.etf || d.rotation);
    const i = idx === null || idx === undefined ? model.bars.length - 1 : idx;
    const b = model.bars[i];
    const parts = [`<span class="strat-readout-date">${esc(b.date)}</span>`];
    if (num(b.open) !== null) {
      parts.push(`<span>开 <b>${priceNumber(b.open, isEtf)}</b></span>`, `<span>高 <b>${priceNumber(b.high, isEtf)}</b></span>`, `<span>低 <b>${priceNumber(b.low, isEtf)}</b></span>`, `<span>收 <b>${priceNumber(b.close, isEtf)}</b></span>`);
    }
    if (num(b.nav) !== null) parts.push(`<span>策略净值 <b>${Number(b.nav).toFixed(4)}</b></span>`);
    if (model.tempRaw) parts.push(`<span>原始温度 <b>${num(model.tempRaw[i]) === null ? "—" : Number(model.tempRaw[i]).toFixed(1)}</b></span>`);
    if (model.acValue) parts.push(`<span>活跃市值 <b>${num(model.acValue[i]) === null ? "—" : Number(model.acValue[i]).toFixed(0)}</b> 亿</span>`);
    if (model.kdj) parts.push(`<span>KDJ · J <b>${num(model.kdj[i]) === null ? "—" : Number(model.kdj[i]).toFixed(2)}</b></span>`);
    return parts.join("");
  }
  function bindDetailChart(d, state, host) {
    const canvas = $("#stratMainChart", host);
    const readout = $("#stratReadout", host);
    if (!canvas) return;
    let model = null;
    const redraw = () => {
      if (!document.body.contains(canvas)) return;
      model = buildChartModel(d, state);
      state.model = model;
      drawStrategyCanvas(canvas, model, state);
      if (readout) readout.innerHTML = readoutText(model, state.hover);
    };
    const drawOnly = () => {
      if (!model) return;
      drawStrategyCanvas(canvas, model, state);
      if (readout) readout.innerHTML = readoutText(model, state.hover);
    };
    redraw();
    TZ.onResize(drawOnly);

    let drag = null;
    const R_INSET = 62, L_INSET = 16;
    const currentRange = () => visibleRange(state, model ? model.bars.length : 1);
    const indexAt = (clientX) => {
      if (!model || !model.bars.length) return 0;
      const rect = canvas.getBoundingClientRect();
      const vr = currentRange();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left - L_INSET) / Math.max(1, rect.width - L_INSET - R_INSET)));
      return Math.max(vr.start, Math.min(vr.end, Math.round(vr.start + ratio * (vr.end - vr.start))));
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !model || !model.bars.length) return;
      drag = { x: e.clientX, range: currentRange(), moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      canvas.classList.add("is-dragging");
      e.preventDefault();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!model || !model.bars.length) return;
      if (drag) {
        const rect = canvas.getBoundingClientRect();
        const span = drag.range.end - drag.range.start;
        if (!span) return;
        const shift = Math.round((-(e.clientX - drag.x) / Math.max(1, rect.width - L_INSET - R_INSET)) * span);
        const last = model.bars.length - 1;
        let start = Math.max(0, Math.min(last - span, drag.range.start + shift));
        const next = { start, end: start + span };
        if (next.start !== drag.range.start) drag.moved = true;
        state.view = next;
        state.hover = null;
        drawOnly();
        return;
      }
      const idx = indexAt(e.clientX);
      if (state.hover !== idx) {
        state.hover = idx;
        drawOnly();
      }
    });
    const endDrag = (e) => {
      if (!drag) return;
      drag = null;
      canvas.classList.remove("is-dragging");
      try { if (e && e.pointerId !== undefined) canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("wheel", (e) => {
      if (!model || !model.bars.length) return;
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (!delta) return;
      const last = model.bars.length - 1;
      const vr = currentRange();
      const span = vr.end - vr.start;
      const minSpan = Math.min(24, last);
      const zoomIn = delta < 0;
      const factor = zoomIn ? 0.82 : 1 / 0.82;
      const nextSpan = Math.max(minSpan, Math.min(last, Math.round(span * factor)));
      // Let the page keep scrolling when the chart is already fully zoomed out.
      if (!zoomIn && nextSpan >= span) return;
      if (zoomIn && nextSpan >= span) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - L_INSET) / Math.max(1, rect.width - L_INSET - R_INSET)));
      const anchor = vr.start + ratio * span;
      let start = Math.round(anchor - ratio * nextSpan);
      let end = start + nextSpan;
      if (start < 0) { end -= start; start = 0; }
      if (end > last) { start -= end - last; end = last; }
      start = Math.max(0, Math.min(last - nextSpan, start));
      end = start + nextSpan;
      state.view = { start, end };
      state.hover = Math.max(start, Math.min(end, Math.round(anchor)));
      drawOnly();
    }, { passive: false });
    canvas.addEventListener("pointerleave", () => {
      if (state.hover !== null) { state.hover = null; drawOnly(); }
    });

    host.addEventListener("click", (e) => {
      const tf = e.target.closest("[data-strat-timeframe]");
      if (tf) {
        const next = tf.dataset.stratTimeframe;
        if (!next || next === state.timeframe) return;
        state.timeframe = next;
        state.hover = null;
        state.view = null;
        $$("[data-strat-timeframe]", host).forEach((b) => {
          const on = b.dataset.stratTimeframe === next;
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", String(on));
        });
        redraw();
        return;
      }
      if (e.target.closest("[data-strat-help]")) { showMetricHelp(); return; }
    });
    host.addEventListener("change", async (e) => {
      const chk = e.target.closest("[data-strat-ind]");
      if (chk) { state.indicators[chk.dataset.stratInd] = chk.checked; drawOnly(); return; }
      const sel = e.target.closest("#stratSymbolSelect");
      if (sel && d.rotation) {
        const prev = state.symbol;
        const next = sel.value;
        if (next === prev) return;
        sel.disabled = true;
        const ok = await ensureRotationQuotes(d, next);
        sel.disabled = false;
        if (!ok) {
          sel.value = prev;
          TZ.toast("该候选标的的本地行情快照暂不可用", "info");
          return;
        }
        state.symbol = next;
        state.hover = null;
        state.view = null;
        redraw();
      }
    });
  }
  async function renderStrategyDetail(ctx, tradesOnly = false) {
    const id = ctx.params.id;
    TZ.setTitle(tradesOnly ? "交易记录" : "策略详情");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const host = ctx.root;
    host.innerHTML = `<div class="strategy-detail-page" id="strategyDetailPage">${TZ.loading("正在加载策略…")}</div>`;
    let d;
    try {
      d = await TZ.api(`/api/strategies/cards/${encodeURIComponent(id)}?view=page`, { signal: ac.signal });
      if (!alive) return;
    } catch (err) {
      if (!alive || (err && err.name === "AbortError")) return;
      const page = $("#strategyDetailPage", host);
      if (err && err.status === 404) {
        page.innerHTML = `<div class="card">${TZ.emptyBlock("未找到该策略。", "该策略可能已下线，或策略编号有误。", "layers", '<a class="btn btn-primary" href="#/strategies">返回策略</a>', "large")}</div>`;
      } else {
        page.innerHTML = `<div class="card">${TZ.errorBlock(err)}</div>`;
        TZ.bindRetry(page, () => TZ.renderRoute());
      }
      return;
    }
    if (!alive) return;
    const page = $("#strategyDetailPage", host);
    if (tradesOnly) {
      TZ.setTitle(`${d.instrument_name || d.name} · 交易记录 · 策略`);
      page.innerHTML = tradesPageHtml(d);
      return;
    }
    TZ.setTitle(`${d.instrument_name || d.name} · 策略详情`);
    const state = {
      timeframe: d.weekly_kdj ? "week" : "day",
      indicators: { shortTrend: true, longTrend: true, tradeMarkers: true },
      symbol: initialStrategySymbol(d),
      hover: null,
      detail: d,
      model: null,
    };
    page.innerHTML = detailShellHtml(d, state);
    bindDetailChart(d, state, page);
  }

  /* -------------------------------- routes -------------------------------- */
  TZ.register("/strategies", renderStrategyList, { loading: false });
  TZ.register("/strategies/:id/trades", (ctx) => renderStrategyDetail(ctx, true));
  TZ.register("/strategies/:id", (ctx) => renderStrategyDetail(ctx, false));
})();
