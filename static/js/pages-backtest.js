/* 策略回测：复刻原站数据口径的列表、详情、净值图、交易分布与买卖明细。 */
(function () {
  "use strict";
  const TZ = window.TZ;
  if (!TZ) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const num = (v, d = 2) => {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(d) : "—";
  };
  const int = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n).toLocaleString("zh-CN") : "—";
  };
  const pct = (v, d = 2, plus = true) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return "—";
    return `${plus && n > 0 ? "+" : ""}${n.toFixed(d)}%`;
  };
  const tone = (v) => Number(v) > 0 ? "up" : Number(v) < 0 ? "down" : "";
  const money = (v) => Number.isFinite(Number(v)) ? Number(v).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
  const fmtTs = (s) => {
    const m = String(s || "").match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/);
    return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : String(s || "—");
  };
  const rangeText = (detail, run) => {
    const p = (detail && detail.params) || (run && run.params) || {};
    return `${p.start_date || "—"} ~ ${p.end_date || "—"}`;
  };
  const COLORS = { sh000001: "#2F80ED", sh000852: "#41A36B", ths883957: "#E9A23B" };
  const REASON = {
    fixed_stop: "固定止损", max_hold: "最长持有退出", max_hold_days: "持有到期",
    t3_weak: "T+3不足2%", t3_gain_below_2pct: "T+3不足2%", drop_trend_long: "跌破长均线",
    below_long_ma_1d: "跌破长均线", below_short_ma_after_above: "跌破短均线",
    period_end: "回测结束清仓", green: "绿砖退出", red7: "7块红砖退出",
    bearish_heavy_vol: "放量阴线风险", partial_tp_lvN: "分批止盈",
  };

  const DISCLAIMER = [
    ["模拟性质", "本页面展示的所有历史净值、收益率、胜率、回撤等数据，均属于基于历史公开数据的计算机模拟回测结果，非真实实盘交易账户的真实资产走势。"],
    ["过拟合与历史局限", "历史业绩绝不代表未来表现。模拟回测具有天然的局限性：它是基于历史特定市场环境下的数据拟合。市场结构、监管政策、宏观经济环境的改变，均可能导致策略在未来实盘中彻底失效。"],
    ["无摩擦假设提示", "本回测未完全扣除或无法精准预估真实交易中的摩擦成本（包括但不限于：高频交易税费、盘中真实交易滑点、极端行情下的限价断层、停牌股影响及资金容量限制）。真实实盘表现通常会显著低于模拟回测数据。"],
    ["请勿盲目投顾", "策略展示仅供量化方法论的研究交流与学习，平台不对任何依据本回测数据做出的实盘投资决策承担任何形式的收益保证或损失分担责任。"],
  ];
  function disclaimerHtml() {
    return `<section class="bt-disclaimer" aria-label="量化回测数据重要提示与局限性声明">
      <h2>量化回测数据重要提示与局限性声明</h2>
      ${DISCLAIMER.map(([k, v]) => `<p><span class="bt-dis-k">【${k}】</span>${v}</p>`).join("")}
    </section>`;
  }

  async function renderBacktestList(ctx) {
    TZ.setTitle("策略回测");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    ctx.root.innerHTML = `<div class="bt-page"><div class="bt-loading">${TZ.loading("正在加载回测记录…")}</div></div>`;
    try {
      const raw = await TZ.api("/api/strategy-backtest/runs", { signal: ac.signal });
      if (!alive) return;
      const runs = Array.isArray(raw) ? raw.slice() : (raw.items || raw.runs || []);
      runs.sort((a, b) => String(b.run_timestamp).localeCompare(String(a.run_timestamp)));
      const rows = runs.map((r, i) => {
        const st = r.stats || {};
        return `<tr class="bt-run-row" data-run-id="${TZ.esc(r.run_id)}" tabindex="0">
          <td class="bt-time">${TZ.esc(fmtTs(r.run_timestamp))}</td>
          <td class="bt-run-name"><a href="#/strategy-backtest/${encodeURIComponent(r.run_id)}">${TZ.esc(r.strategy_name || "未命名策略")}</a></td>
          <td class="bt-range">${TZ.esc(rangeText(r, r))}</td>
          <td class="bt-num ${tone(st.total_return_pct)}">${pct(st.total_return_pct)}</td>
          <td class="bt-num ${tone(st.annualized_return_pct)}">${pct(st.annualized_return_pct)}</td>
          <td class="bt-num">${pct(st.max_drawdown_pct, 2, false)}</td>
          <td class="bt-num">${pct(st.win_rate_pct, 1, false)}</td>
          <td class="bt-num">${int(st.trade_count)}</td>
        </tr>`;
      }).join("");
      ctx.root.innerHTML = `<div class="bt-page" id="btListPage">
        <div class="bt-page-head"><h1>策略回测</h1><p>共 ${runs.length} 条记录，按运行时间倒序</p></div>
        ${disclaimerHtml()}
        <div class="card bt-list-card">
          <div class="bt-table-scroll"><table class="bt-list-table" aria-label="策略回测记录">
            <thead><tr><th>运行时间</th><th>策略</th><th>区间</th><th class="bt-num">总收益</th><th class="bt-num">年化</th><th class="bt-num">最大回撤</th><th class="bt-num">胜率</th><th class="bt-num">交易笔数</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="8">暂无回测记录</td></tr>`}</tbody>
          </table></div>
        </div>
        <p class="bt-footnote">回测结果是基于历史公开数据的模拟，不代表真实交易结果或未来收益。点击任意记录可查看净值曲线、风控规则、收益分布与逐笔明细。</p>
      </div>`;
      const page = $("#btListPage", ctx.root);
      page.addEventListener("click", (e) => {
        if (e.target.closest("a")) return;
        const tr = e.target.closest("[data-run-id]");
        if (tr) TZ.navigate(`/strategy-backtest/${encodeURIComponent(tr.dataset.runId)}`);
      });
      page.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const tr = e.target.closest("[data-run-id]");
        if (tr) { e.preventDefault(); TZ.navigate(`/strategy-backtest/${encodeURIComponent(tr.dataset.runId)}`); }
      });
    } catch (err) {
      if (!alive) return;
      ctx.root.innerHTML = `<div class="bt-page"><div class="card">${TZ.errorBlock(err)}</div></div>`;
      TZ.bindRetry(ctx.root, () => renderBacktestList(ctx));
    }
  }

  function statsHtml(detail) {
    const s = detail.stats || {};
    const primary = [
      ["总收益率", pct(s.total_return_pct), tone(s.total_return_pct), true],
      ["年化收益率", pct(s.annualized_return_pct), tone(s.annualized_return_pct), false],
      ["最大回撤", pct(s.max_drawdown_pct, 2, false), "", false],
      ["胜率", pct(s.win_rate_pct, 1, false), "", false],
      ["交易笔数", int(s.trade_count), "", false],
    ];
    const secondary = [
      ["初始资金", money(s.initial_capital), "", false],
      ["最终资金", money(s.final_capital), "", false],
      ["已实现盈亏", money(s.realized_pnl), "", false],
      ["平均收益", pct(s.avg_return_pct), "", false],
      ["交易天数", int(s.buy_days), "", false],
    ];
    const tertiary = [
      ["平均盈利", pct(s.avg_win_pct), tone(s.avg_win_pct), false],
      ["平均亏损", pct(s.avg_loss_pct), tone(s.avg_loss_pct), false],
      ["最佳交易", s.best_trade || "—", "small", false],
      ["最差交易", s.worst_trade || "—", "small", false],
    ];
    const card = (arr, key) => arr.map(([label, value, cls, hero]) => `<div class="bt-stat ${cls === "small" ? "bt-stat-small" : ""} ${hero ? "bt-stat-hero" : ""}"><span>${TZ.esc(label)}</span><strong class="${cls === "small" ? "" : cls}">${TZ.esc(value)}</strong></div>`).join("");
    return `<div class="bt-stats bt-stats-5">${card(primary)}</div>
      <div class="bt-stats bt-stats-5">${card(secondary)}</div>
      <div class="bt-stats bt-stats-4">${card(tertiary)}</div>`;
  }

  function specHtml(detail) {
    const spec = detail.strategy_spec || {};
    const notes = Array.isArray(spec.overview_notes) ? spec.overview_notes : [];
    const sells = Array.isArray(spec.sell_strategy) ? spec.sell_strategy : [];
    const repro = Array.isArray(spec.repro_steps) ? spec.repro_steps : [];
    const buy = spec.buy_strategy || {};
    return `<section class="bt-card bt-spec">
      <h2>${TZ.esc(detail.strategy_name || "策略")}</h2>
      ${notes.length ? `<ul class="bt-spec-notes">${notes.map((n) => `<li>${TZ.esc(n)}</li>`).join("")}</ul>` : (detail.strategy_description ? `<p>${TZ.esc(detail.strategy_description)}</p>` : "")}
      ${sells.length ? `<div class="bt-spec-label">卖出策略</div><div class="bt-sell-rules">${sells.map((r) => `<div><b>${TZ.esc(r.title || REASON[r.code] || r.code || "规则")}</b><p>${TZ.esc(r.detail || "")}</p></div>`).join("")}</div>` : ""}
      ${repro.length ? `<details class="bt-repro"><summary>查看复现步骤</summary><ol>${repro.map((x) => `<li>${TZ.esc(x)}</li>`).join("")}</ol></details>` : ""}
      ${buy.selection ? `<div class="bt-spec-meta"><span>选股逻辑：${TZ.esc(buy.selection)}</span><span>Top N：${TZ.esc(buy.top_n ?? "—")}</span><span>执行方式：${TZ.esc(buy.buy_execution || "—")}</span></div>` : ""}
    </section>`;
  }

  function tradeRows(trades) {
    return trades.map((t, i) => {
      const pnl = Number(t.total_pnl);
      const ret = Number(t.total_return_pct);
      const score = t.score_on_buy;
      return `<tr>
        <td class="bt-stock"><a href="#/kline/${encodeURIComponent(t.symbol)}"><b>${TZ.esc(t.name || t.symbol)}</b><small>${TZ.esc(t.symbol)}</small></a></td>
        <td>${score === null || score === undefined ? "—" : num(score, 1)}</td>
        <td>${TZ.esc(t.signal_date || "—")}</td>
        <td>${TZ.esc(t.buy_date || "—")}</td>
        <td>${num(t.buy_price, 2)}</td>
        <td>${TZ.esc(t.last_sell_date || "—")}</td>
        <td>${Number.isFinite(Number(t.holding_days)) ? Math.round(Number(t.holding_days)) : "—"}</td>
        <td>${TZ.esc(REASON[t.last_sell_reason] || t.last_sell_reason || "—")}</td>
        <td class="bt-num ${pnl >= 0 ? "up" : "down"}">${pnl >= 0 ? "+" : ""}${money(pnl)}</td>
        <td class="bt-num ${ret >= 0 ? "up" : "down"}">${pct(ret)}</td>
      </tr>`;
    }).join("");
  }

  function prep(canvas, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, canvas.parentElement ? canvas.parentElement.clientWidth : 900);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = "100%";
    canvas.style.height = `${height}px`;
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c, w, h: height };
  }
  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + rr, y); c.arcTo(x + w, y, x + w, y + h, rr); c.arcTo(x + w, y + h, x, y + h, rr); c.arcTo(x, y + h, x, y, rr); c.arcTo(x, y, x + w, y, rr); c.closePath();
  }
  function drawNavChart(canvas, detail, daily, bench, state) {
    const { c, w, h } = prep(canvas, 372);
    c.clearRect(0, 0, w, h);
    const left = 46, right = 58, top = 26, bottom = 76, barBottom = h - 35;
    const plotW = Math.max(80, w - left - right), plotH = barBottom - bottom - 6;
    const plotBottom = bottom + plotH;
    const allRows = Array.isArray(daily) ? daily : [];
    if (!allRows.length) { c.fillStyle = "#94a3b8"; c.font = "14px sans-serif"; c.fillText("暂无净值数据", left, 70); return; }
    const lastIdx = allRows.length - 1;
    let start = 0, end = lastIdx;
    if (state.view) {
      start = Math.max(0, Math.min(lastIdx, Math.round(Number(state.view.start) || 0)));
      end = Math.max(0, Math.min(lastIdx, Math.round(Number(state.view.end) || lastIdx)));
      if (end - start < Math.min(30, lastIdx)) { end = Math.min(lastIdx, start + Math.min(30, lastIdx)); start = Math.max(0, end - Math.min(30, lastIdx)); }
    }
    const rows = allRows.slice(start, end + 1);
    const initial = Number(detail.stats && detail.stats.initial_capital) || 1000000;
    const stepX = plotW / Math.max(1, rows.length - 1);
    const series = bench && Array.isArray(bench.series) ? bench.series : [];
    const seriesMaps = series.map((s) => {
      const m = new Map();
      (s.rows || []).forEach((r) => m.set(r.date, Number(r.nav)));
      return { symbol: s.symbol, name: s.name, color: COLORS[s.symbol] || "#60a5fa", map: m };
    });
    const indicators = rows.map((r) => ({ strategy: Number(r.capital_after_close) / initial }));
    // Background waves
    let segmentStart = -1;
    for (let i = 0; i <= rows.length; i++) {
      const on = i < rows.length && ((state.bg === "market" ? Number(rows[i].is_market_bull) : Number(rows[i].in_active_wave)) > 0);
      if (on && segmentStart < 0) segmentStart = i;
      if (!on && segmentStart >= 0) {
        const x1 = left + Math.max(0, segmentStart - 0.35) * stepX;
        const x2 = left + Math.min(rows.length - 1, i - 1 + 0.35) * stepX;
        c.fillStyle = state.bg === "market" ? "rgba(253,230,138,.38)" : "rgba(254,226,183,.55)";
        c.fillRect(x1, top, Math.max(2, x2 - x1), plotBottom - top);
        segmentStart = -1;
      }
    }
    const visible = [{ key: "strategy", color: "#E0524F", navs: indicators.map((x) => x.strategy) }];
    seriesMaps.forEach((s) => { if (state.compare.includes(s.symbol)) visible.push({ key: s.symbol, color: s.color, navs: rows.map((r) => s.map.get(r.date)) }); });
    let minV = Infinity, maxV = -Infinity;
    visible.forEach((s) => s.navs.forEach((v) => { if (Number.isFinite(v)) { minV = Math.min(minV, v); maxV = Math.max(maxV, v); } }));
    if (!Number.isFinite(minV)) { minV = 0.9; maxV = 1.1; }
    if (state.log) { minV = Math.max(0.05, minV); }
    const span = Math.max(0.02, maxV - minV);
    let lo, hi, mapY;
    if (state.log) {
      lo = Math.log10(minV) - 0.035; hi = Math.log10(maxV) + 0.035;
      mapY = (v) => plotBottom - ((Math.log10(Math.max(0.05, v)) - lo) / (hi - lo)) * plotH;
    } else {
      lo = minV - span * 0.07; hi = maxV + span * 0.07;
      mapY = (v) => plotBottom - ((v - lo) / (hi - lo)) * plotH;
    }
    // Grid and y-axis
    c.font = "11px -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif";
    c.textBaseline = "middle";
    const ticks = 5;
    for (let i = 0; i < ticks; i++) {
      const ratio = i / (ticks - 1);
      const y = plotBottom - ratio * plotH;
      const val = state.log ? Math.pow(10, lo + ratio * (hi - lo)) : lo + ratio * (hi - lo);
      c.strokeStyle = i === 0 ? "#dbe4ef" : "#edf2f7"; c.lineWidth = 1;
      c.beginPath(); c.moveTo(left, y + .5); c.lineTo(w - right, y + .5); c.stroke();
      c.fillStyle = "#8b9bb0"; c.textAlign = "right"; c.fillText(val.toFixed(2), left - 7, y);
    }
    // Baseline 1.0
    const yOne = mapY(1);
    if (yOne > top && yOne < plotBottom) {
      c.save(); c.strokeStyle = "#9fb0c3"; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(left, yOne); c.lineTo(w - right, yOne); c.stroke(); c.restore();
    }
    // Bottom holding-value bars
    const maxPos = Math.max(1, ...rows.map((r) => Number(r.positions_market_value) || 0));
    const barBase = barBottom;
    rows.forEach((r, i) => {
      const val = Number(r.positions_market_value) || 0;
      const bh = Math.max(0, (val / maxPos) * 35);
      if (bh > .1) {
        c.fillStyle = "rgba(224,82,79,.42)";
        c.fillRect(left + i * stepX - 1, barBase - bh, Math.max(1, stepX * .7), bh);
      }
    });
    // Clip plot for series
    c.save(); c.beginPath(); c.rect(left, top, plotW, plotBottom - top); c.clip();
    visible.forEach((s) => {
      c.strokeStyle = s.color; c.lineWidth = s.key === "strategy" ? 1.9 : 1.25; c.lineJoin = "round"; c.lineCap = "round";
      let started = false; c.beginPath();
      s.navs.forEach((v, i) => {
        if (!Number.isFinite(v)) { started = false; return; }
        const x = left + i * stepX, y = mapY(v);
        if (!started) { c.moveTo(x, y); started = true; } else c.lineTo(x, y);
      });
      c.stroke();
    });
    c.restore();
    // X labels
    const labelCount = Math.min(7, Math.max(2, Math.floor(plotW / 150)));
    c.fillStyle = "#8b9bb0"; c.textAlign = "center"; c.textBaseline = "top";
    for (let i = 0; i < labelCount; i++) {
      const idx = Math.round((rows.length - 1) * (i / (labelCount - 1)));
      const raw = String(rows[idx].date || "");
      const label = i === 0 ? `${raw.slice(2, 4)}年 ${Number(raw.slice(5, 7))}月` : `${Number(raw.slice(5, 7))}月`;
      const x = Math.min(w - right + 16, Math.max(left + 28, left + idx * stepX));
      c.fillText(label, x, plotBottom + 8);
    }
    // Right-side values
    c.textAlign = "left"; c.textBaseline = "middle";
    visible.forEach((s) => {
      let last = null; for (let i = s.navs.length - 1; i >= 0; i--) { if (Number.isFinite(s.navs[i])) { last = { v: s.navs[i], i }; break; } }
      if (!last) return;
      const y = Math.max(top + 8, Math.min(plotBottom - 8, mapY(last.v)));
      c.fillStyle = s.color; c.fillRect(w - right + 6, y - 8, 36, 16);
      c.fillStyle = "#fff"; c.font = "10px sans-serif"; c.fillText(last.v.toFixed(2), w - right + 10, y);
    });
    canvas._btMeta = {
      rows, allRows, start, end, total: allRows.length, left, right, top, plotBottom, plotW, stepX, indicators, seriesMaps, state, mapY, detail,
    };
  }

  function bindNavHover(canvas, tip, redraw) {
    if (!canvas || !tip) return;
    let drag = null;
    canvas.style.cursor = "crosshair";
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const meta = canvas._btMeta; if (!meta || !meta.rows.length) return;
      drag = { x: e.clientX, view: { start: meta.start, end: meta.end }, plotW: meta.plotW };
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      canvas.style.cursor = "grabbing";
      tip.hidden = true;
      e.preventDefault();
    });
    canvas.addEventListener("pointerup", (e) => {
      drag = null;
      canvas.style.cursor = "crosshair";
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener("pointercancel", () => { drag = null; canvas.style.cursor = "crosshair"; });
    canvas.addEventListener("pointermove", (e) => {
      const meta = canvas._btMeta; if (!meta) return;
      if (drag) {
        const span = drag.view.end - drag.view.start;
        if (!span) return;
        const shift = Math.round((-(e.clientX - drag.x) / Math.max(1, drag.plotW)) * span);
        const nextStart = Math.max(0, Math.min(meta.total - 1 - span, drag.view.start + shift));
        meta.state.view = { start: nextStart, end: nextStart + span };
        tip.hidden = true;
        if (redraw) redraw();
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (x < meta.left || x > meta.left + meta.plotW || y < meta.top || y > meta.plotBottom + 40) { tip.hidden = true; return; }
      const idx = Math.max(0, Math.min(meta.rows.length - 1, Math.round((x - meta.left) / meta.stepX)));
      const row = meta.rows[idx], nav = meta.indicators[idx].strategy;
      const lines = [`<div class="bt-tip-date">${TZ.esc(row.date)}</div>`,
        `<div><i style="background:#E0524F"></i>策略净值 <b>${nav.toFixed(4)}</b><em class="${nav >= 1 ? "up" : "down"}">${pct((nav - 1) * 100)}</em></div>`];
      meta.seriesMaps.forEach((s) => {
        if (!meta.state.compare.includes(s.symbol)) return;
        const v = s.map.get(row.date);
        if (Number.isFinite(v)) lines.push(`<div><i style="background:${s.color}"></i>${TZ.esc(s.name)} <b>${v.toFixed(4)}</b><em class="${v >= 1 ? "up" : "down"}">${pct((v - 1) * 100)}</em></div>`);
      });
      lines.push(`<div class="bt-tip-dim"><span>资金: ${int(row.capital_after_close)}</span><span>股票仓位: ${row.capital_after_close ? (100 * Number(row.positions_market_value) / Number(row.capital_after_close)).toFixed(0) : 0}%</span><span>持仓: ${int(row.open_positions)}只</span></div>`);
      tip.innerHTML = lines.join("");
      tip.hidden = false;
      const tw = tip.offsetWidth, canvasW = rect.width;
      tip.style.left = `${Math.min(canvasW - tw - 8, Math.max(8, x + 16))}px`;
      tip.style.top = `${Math.max(8, Math.min(y - 12, rect.height - tip.offsetHeight - 8))}px`;
    });
    canvas.addEventListener("wheel", (e) => {
      const meta = canvas._btMeta; if (!meta || !meta.rows.length) return;
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (!delta) return;
      const last = meta.total - 1, span = meta.end - meta.start;
      const minSpan = Math.min(30, last);
      const nextSpan = Math.max(minSpan, Math.min(last, Math.round(span * (delta < 0 ? 0.82 : 1 / 0.82))));
      if (nextSpan === span) { if (delta < 0) e.preventDefault(); return; }
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - meta.left) / Math.max(1, meta.plotW)));
      const anchor = meta.start + ratio * span;
      let newStart = Math.round(anchor - ratio * nextSpan);
      let newEnd = newStart + nextSpan;
      if (newStart < 0) { newEnd -= newStart; newStart = 0; }
      if (newEnd > last) { newStart -= newEnd - last; newEnd = last; }
      newStart = Math.max(0, Math.min(last - nextSpan, newStart));
      meta.state.view = { start: newStart, end: newStart + nextSpan };
      tip.hidden = true;
      if (redraw) redraw();
    }, { passive: false });
    canvas.addEventListener("pointerleave", () => { if (!drag) tip.hidden = true; });
  }

  function drawHistogram(canvas, values, opts) {
    const { c, w, h } = prep(canvas, 244);
    c.clearRect(0, 0, w, h);
    const vals = values.map(Number).filter(Number.isFinite);
    if (!vals.length) return;
    const left = 54, right = 18, top = 16, bottom = 68, plotW = w - left - right, plotH = h - top - bottom;
    const min = Math.min(0, ...vals), max = Math.max(0, ...vals);
    const bins = opts.bins || 22;
    const span = (max - min) || 1, bw = span / bins;
    const counts = new Array(bins).fill(0);
    vals.forEach((v) => { let i = Math.floor((v - min) / bw); if (i >= bins) i = bins - 1; if (i < 0) i = 0; counts[i]++; });
    const maxC = Math.max(1, ...counts);
    c.font = "11px -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif";
    // y grid
    for (let i = 0; i <= 4; i++) {
      const y = top + plotH * (1 - i / 4);
      c.strokeStyle = "#eef2f7"; c.beginPath(); c.moveTo(left, y + .5); c.lineTo(w - right, y + .5); c.stroke();
      c.fillStyle = "#94a3b8"; c.textAlign = "right"; c.textBaseline = "middle";
      c.fillText(String(Math.round(maxC * i / 4)), left - 8, y);
    }
    // zero axis
    if (min < 0 && max > 0) {
      const zx = left + ((0 - min) / span) * plotW;
      c.strokeStyle = "#cbd5e1"; c.beginPath(); c.moveTo(zx + .5, top); c.lineTo(zx + .5, top + plotH); c.stroke();
    }
    const barW = Math.max(3, (plotW / bins) - 2);
    counts.forEach((cnt, i) => {
      if (!cnt) return;
      const center = min + bw * (i + .5);
      const bh = cnt / maxC * plotH;
      const x = left + (i / bins) * plotW + (plotW / bins - barW) / 2;
      c.fillStyle = center >= 0 ? "rgba(224,82,79,.88)" : "rgba(22,163,116,.9)";
      roundRect(c, x, top + plotH - bh, barW, bh, 2); c.fill();
    });
    // x ticks
    const tickCount = Math.min(7, Math.max(4, Math.floor(plotW / 95)));
    c.fillStyle = "#8b9bb0"; c.textBaseline = "top";
    for (let i = 0; i < tickCount; i++) {
      const val = min + span * (i / (tickCount - 1));
      const x = left + plotW * (i / (tickCount - 1));
      c.save(); c.translate(x, top + plotH + 9); c.rotate(-Math.PI / 5); c.textAlign = "right"; c.fillText(opts.xFormat(val, i), 0, 0); c.restore();
    }
  }

  async function renderBacktestDetail(ctx) {
    TZ.setTitle("策略回测");
    const runId = decodeURIComponent(ctx.params.runId || "");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const enc = encodeURIComponent(runId);
    ctx.root.innerHTML = `<div class="bt-page"><div class="bt-loading">${TZ.loading("正在加载回测详情…")}</div></div>`;
    try {
      const [detail, dailyRaw, tradesRaw, bench] = await Promise.all([
        TZ.api(`/api/strategy-backtest/runs/${enc}`, { signal: ac.signal }),
        TZ.api(`/api/strategy-backtest/runs/${enc}/daily`, { signal: ac.signal }),
        TZ.api(`/api/strategy-backtest/runs/${enc}/trades`, { signal: ac.signal }),
        TZ.api(`/api/strategy-backtest/runs/${enc}/benchmark`, { signal: ac.signal }),
      ]);
      if (!alive) return;
      const daily = Array.isArray(dailyRaw) ? dailyRaw : (dailyRaw.items || dailyRaw.rows || []);
      const trades = Array.isArray(tradesRaw) ? tradesRaw : (tradesRaw.items || tradesRaw.trades || []);
      const latestTs = fmtTs(detail.run_timestamp);
      ctx.root.innerHTML = `<div class="bt-page bt-detail-page" id="btDetailPage">
        <div class="bt-breadcrumb"><a href="#/strategy-backtest">策略回测</a><span>/</span><b>${TZ.esc(detail.strategy_name || "策略详情")}</b><time>${TZ.esc(latestTs)}</time></div>
        ${disclaimerHtml()}
        ${specHtml(detail)}
        <div class="bt-stat-wrap">${statsHtml(detail)}</div>
        <section class="bt-card bt-visual-card">
          <div class="bt-tabs"><button type="button" class="bt-tab active" data-bt-tab="nav">净值曲线</button><button type="button" class="bt-tab" data-bt-tab="trades">买卖明细（${int(trades.length)}笔）</button></div>
          <div class="bt-tab-panel" data-bt-panel="nav">
            <div class="bt-chart-controls">
              <div class="bt-ctrl-group"><span>背景</span><button type="button" class="bt-chip gold active" data-bt-bg="wave">活跃市值</button><button type="button" class="bt-chip" data-bt-bg="market">大盘多头</button></div>
              <div class="bt-ctrl-group"><span>比较</span>${(bench.series || []).map((s) => `<button type="button" class="bt-chip active" data-bt-compare="${TZ.esc(s.symbol)}" style="--chip:${COLORS[s.symbol] || "#60a5fa"}">${TZ.esc(s.name)}</button>`).join("")}</div>
              <div class="bt-ctrl-group"><span>Y轴</span><button type="button" class="bt-chip active" data-bt-y="linear">线性</button><button type="button" class="bt-chip" data-bt-y="log">等比(Log)</button></div>
            </div>
            <div class="bt-chart-hint">将鼠标移到净值曲线上：滚轮缩放时间轴，按住拖动可左右平移。</div>
            <div class="bt-nav-wrap"><canvas id="btNavCanvas" height="372" aria-label="${TZ.esc(detail.strategy_name)} 净值曲线"></canvas><div id="btNavTip" class="bt-nav-tip" hidden></div></div>
            <div class="bt-dist-grid">
              <div class="bt-dist-card"><h3>每笔交易盈亏金额分布（元）</h3><canvas id="btDistAmount" height="244" aria-label="每笔交易盈亏金额分布"></canvas></div>
              <div class="bt-dist-card"><h3>每笔交易盈亏比例分布（%）</h3><canvas id="btDistPct" height="244" aria-label="每笔交易盈亏比例分布"></canvas></div>
            </div>
          </div>
          <div class="bt-tab-panel" data-bt-panel="trades" hidden>
            <div class="bt-trade-summary"><span>共 <b>${int(trades.length)}</b> 笔交易</span><span>已实现盈亏合计 <b class="${Number(detail.stats && detail.stats.realized_pnl) >= 0 ? "up" : "down"}">${money(detail.stats && detail.stats.realized_pnl)}</b> 元</span><span class="muted">点击股票名称可打开本地 K 线</span></div>
            <div class="bt-trade-scroll"><table class="bt-trade-table"><thead><tr><th>股票</th><th>评分</th><th>选股日期</th><th>买入日期</th><th>买入价</th><th>卖出日期</th><th>持有天数</th><th>卖出原因</th><th class="bt-num">盈亏（元）</th><th class="bt-num">收益率</th></tr></thead><tbody>${tradeRows(trades)}</tbody></table></div>
          </div>
        </section>
        <p class="bt-footnote">回测结果来自本地保存的公开快照；标准化净值以初始资金 1,000,000 为基准。历史业绩不代表未来表现，不构成任何投资建议。</p>
      </div>`;
      const page = $("#btDetailPage", ctx.root);
      const canvas = $("#btNavCanvas", page);
      const tip = $("#btNavTip", page);
      const state = { compare: (bench.series || []).map((s) => s.symbol), bg: "wave", log: false, view: null };
      const redraw = () => { if (!alive || !canvas || !document.body.contains(canvas)) return; drawNavChart(canvas, detail, daily, bench, state); };
      redraw();
      bindNavHover(canvas, tip, redraw);
      const amountCanvas = $("#btDistAmount", page), pctCanvas = $("#btDistPct", page);
      drawHistogram(amountCanvas, trades.map((t) => t.total_pnl), { bins: 22, xFormat: (v) => `${Math.round(v / 1000) >= 0 ? "+" : ""}${(v / 10000).toFixed(1)}万` });
      drawHistogram(pctCanvas, trades.map((t) => t.total_return_pct), { bins: 24, xFormat: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%` });
      let rt = null;
      TZ.onResize(() => {
        clearTimeout(rt);
        rt = setTimeout(() => {
          if (!alive) return;
          redraw();
          drawHistogram(amountCanvas, trades.map((t) => t.total_pnl), { bins: 22, xFormat: (v) => `${Math.round(v / 1000) >= 0 ? "+" : ""}${(v / 10000).toFixed(1)}万` });
          drawHistogram(pctCanvas, trades.map((t) => t.total_return_pct), { bins: 24, xFormat: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%` });
        }, 150);
      });
      TZ.addCleanup(() => clearTimeout(rt));
      page.addEventListener("click", (e) => {
        const tab = e.target.closest("[data-bt-tab]");
        if (tab) {
          $$(".bt-tab", page).forEach((b) => b.classList.toggle("active", b === tab));
          $$(".bt-tab-panel", page).forEach((p) => { p.hidden = p.dataset.btPanel !== tab.dataset.btTab; });
          if (tab.dataset.btTab === "nav") setTimeout(redraw, 0);
          return;
        }
        const bg = e.target.closest("[data-bt-bg]");
        if (bg) { state.bg = bg.dataset.btBg; $$("[data-bt-bg]", page).forEach((b) => b.classList.toggle("active", b === bg)); redraw(); return; }
        const cp = e.target.closest("[data-bt-compare]");
        if (cp) {
          const sym = cp.dataset.btCompare;
          if (state.compare.includes(sym)) state.compare = state.compare.filter((x) => x !== sym); else state.compare.push(sym);
          cp.classList.toggle("active", state.compare.includes(sym));
          redraw(); return;
        }
        const yBtn = e.target.closest("[data-bt-y]");
        if (yBtn) { state.log = yBtn.dataset.btY === "log"; $$("[data-bt-y]", page).forEach((b) => b.classList.toggle("active", b === yBtn)); redraw(); }
      });
    } catch (err) {
      if (!alive) return;
      ctx.root.innerHTML = `<div class="bt-page"><div class="card">${TZ.errorBlock(err)}</div><p style="margin-top:12px"><a class="btn" href="#/strategy-backtest">返回回测列表</a></p></div>`;
      TZ.bindRetry(ctx.root, () => renderBacktestDetail(ctx));
    }
  }

  TZ.pagesBacktest = { renderList: renderBacktestList, renderDetail: renderBacktestDetail, drawNavChart, drawHistogram };
  TZ.register("/strategy-backtest", renderBacktestList);
  TZ.register("/strategy-backtest/:runId/kline/:symbol", async (ctx) => {
    TZ.toast("回测 K 线视图已合并到 K 线工作台", "info");
    TZ.navigate(`/strategy-backtest/${encodeURIComponent(ctx.params.runId)}`);
  }, { loading: false });
  TZ.register("/strategy-backtest/:runId", renderBacktestDetail);
})();
