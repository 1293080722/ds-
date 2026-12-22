/* 原站 11 个市场指标：基于公开快照重建真实数据图表、图例与摘要。 */
(function () {
  "use strict";
  const TZ = window.TZ;
  const C = window.TZCharts;
  if (!TZ) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const n = (v, d = 2) => Number.isFinite(Number(v)) ? Number(v).toFixed(d) : "—";
  const int = (v) => Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString("zh-CN") : "—";
  const signPct = (v, d = 2) => `${Number(v) > 0 ? "+" : ""}${n(v, d)}%`;
  const tone = (v) => Number(v) > 0 ? "up" : Number(v) < 0 ? "down" : "";
  const esc = TZ.esc;
  const ALIASES = { "advance-decline": "market-rise-count", "active-market-value": "active-market-cap", "valuation-position": "market-valuation", "limit-height": "limit-up-height" };
  const ITEMS = [
    { slug: "market-temperature", name: "市场温度", icon: "activity", desc: "市场温度是综合指数趋势、市场参与度、流动性与投机情绪四类分项得到的 0–100 度市场冷热指标。数值越低代表市场越寒冷，越高代表越火热；它用于观察市场所处阶段，不构成买卖信号。" },
    { slug: "market-rise-count", name: "上涨家数", icon: "bars", desc: "统计全市场上涨家数，观察当日赚钱效应与市场广度。与指数涨跌相比，上涨家数更能反映普遍个股的真实温度；本页展示最近 250 个交易日。" },
    { slug: "active-market-cap", name: "活跃市值", icon: "pie", desc: "活跃市值是市场活跃筹码总市值的模拟指标，上涨代表增量资金流入、下跌代表资金流出。通过 K 线、MA10 与 MA20 观察资金趋势及多头波段。" },
    { slug: "national-team", name: "国家队持仓", icon: "shield", desc: "基于公开披露的宽基与红利 ETF 份额及净值估算长期资金行为。净流入为正表示 ETF 份额增加（申购），为负表示份额减少（赎回）；估算值不构成对任何机构真实持仓的确认。" },
    { slug: "margin-balance", name: "融资余额", icon: "wallet", desc: "展示沪深两市融资余额变化，反映杠杆资金的风险偏好。余额上升往往意味着资金加杠杆意愿增强，快速回落则需关注去杠杆压力。" },
    { slug: "market-cap-gdp", name: "A股市值/GDP比", icon: "layers", desc: "也称巴菲特指标，用 A 股总市值与 GDP 的比值衡量权益市场整体估值与证券化水平。图中同时给出历史 20%、50%、80% 分位参考线。" },
    { slug: "market-valuation", name: "估值位置", icon: "target", desc: "基于全 A 估值分布合成的估值温度（0–100），综合 PB、PE 中位数与分位数。可结合指数走势与各宽基指数估值排行，观察当前估值处于历史何处。" },
    { slug: "dividend-bond-spread", name: "红利股债利差", icon: "chart", desc: "红利指数股息率与十年期国债收益率之差，用于比较红利资产的相对吸引力。利差越高，红利股息率相对无风险利率的补偿越厚。" },
    { slug: "market-breadth", name: "市场宽度", icon: "activity", desc: "右侧占比统计收盘价位于长期趋势之上且短期趋势强于长期趋势的个股占有效样本的比例。比例越高代表市场内在趋势越健康、参与面越广。" },
    { slug: "market-concentration", name: "市场集中度", icon: "pie", desc: "通过行业 CR3、个股 HHI 与加权 CSD 观察资金是否向少数行业或龙头集中。集中度持续抬升常伴随结构性行情，快速回落则可能意味着筹码扩散。" },
    { slug: "limit-up-height", name: "连板高度", icon: "flame", desc: "观察涨停家数、二板以上家数与最高连板高度的变化，刻画出短线情绪周期与赚钱效应强弱。高标晋级情况可用于判断投机情绪所处阶段。" },
  ];

  function prep(canvas, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, canvas.parentElement ? canvas.parentElement.clientWidth : 960);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = "100%";
    canvas.style.height = `${height}px`;
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c, w, h: height };
  }
  function rgba(hex, a) {
    const m = String(hex || "").match(/^#([0-9a-f]{6})$/i);
    if (!m) return `rgba(37,99,235,${a})`;
    const v = parseInt(m[1], 16);
    return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
  }
  function drawLines(canvas, opts = {}) {
    const height = opts.height || 220;
    const { c, w, h } = prep(canvas, height);
    c.clearRect(0, 0, w, h);
    const series = Array.isArray(opts.series) ? opts.series : [];
    const labels = Array.isArray(opts.labels) ? opts.labels : [];
    const left = opts.left ?? 52, right = opts.right ?? 22, top = 16, bottom = opts.bottom ?? 28;
    const plotW = Math.max(80, w - left - right), plotH = Math.max(50, h - top - bottom), baseY = top + plotH;
    const all = [];
    series.forEach((s) => (s.values || []).forEach((v) => { if (Number.isFinite(Number(v)) && v !== null && v !== undefined) all.push(Number(v)); }));
    (opts.refLines || []).forEach((r) => { if (Number.isFinite(Number(r.value))) all.push(Number(r.value)); });
    if (!all.length) {
      c.fillStyle = "#94a3b8"; c.font = "13px sans-serif"; c.textAlign = "center"; c.fillText("暂无可展示的数据", w / 2, h / 2); return;
    }
    let lo = opts.yMin, hi = opts.yMax;
    if (!Number.isFinite(lo)) lo = Math.min(...all);
    if (!Number.isFinite(hi)) hi = Math.max(...all);
    if (opts.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * .07;
    if (!Number.isFinite(opts.yMin)) lo -= pad;
    if (!Number.isFinite(opts.yMax)) hi += pad;
    const count = Math.max(1, labels.length || Math.max(...series.map((s) => (s.values || []).length), 1));
    const mapX = (i) => left + (count <= 1 ? plotW / 2 : (i / (count - 1)) * plotW);
    const mapY = (v) => baseY - ((Number(v) - lo) / (hi - lo)) * plotH;
    c.font = "11px -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif";
    c.textBaseline = "middle";
    const yFmt = opts.yFormat || ((v) => Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(1)}万` : Math.abs(v) >= 1000 ? `${Math.round(v).toLocaleString("zh-CN")}` : Number(v).toFixed(Math.abs(hi - lo) < 10 ? 1 : 0));
    for (let i = 0; i <= 4; i++) {
      const y = baseY - (i / 4) * plotH, val = lo + (hi - lo) * (i / 4);
      c.strokeStyle = i === 0 ? "#dbe4ef" : "#eef2f7"; c.lineWidth = 1;
      c.beginPath(); c.moveTo(left, y + .5); c.lineTo(w - right, y + .5); c.stroke();
      c.fillStyle = "#8b9bb0"; c.textAlign = "right"; c.fillText(yFmt(val), left - 8, y);
    }
    (opts.refLines || []).forEach((r) => {
      if (!Number.isFinite(Number(r.value))) return;
      const y = mapY(r.value);
      if (y < top || y > baseY) return;
      c.save(); c.strokeStyle = r.color || "#94a3b8"; c.lineWidth = 1; c.setLineDash([4, 4]);
      c.beginPath(); c.moveTo(left, y); c.lineTo(w - right, y); c.stroke(); c.restore();
      if (r.label) { c.fillStyle = r.color || "#94a3b8"; c.font = "10px sans-serif"; c.textAlign = "right"; c.textBaseline = "bottom"; c.fillText(r.label, w - right - 2, y - 2); c.textBaseline = "middle"; c.font = "11px -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif"; }
    });
    // x labels
    const tickCount = Math.min(6, Math.max(2, Math.floor(plotW / 145)));
    c.fillStyle = "#8b9bb0"; c.textAlign = "center"; c.textBaseline = "top";
    for (let i = 0; i < tickCount; i++) {
      let idx = Math.round((count - 1) * (i / Math.max(1, tickCount - 1)));
      if (labels.length) idx = Math.min(labels.length - 1, idx);
      const raw = labels[idx] === undefined ? "" : String(labels[idx]);
      const text = opts.xFormat ? opts.xFormat(raw, idx) : raw.length >= 10 ? raw.slice(2, 10) : raw;
      const x = Math.min(w - right - 4, Math.max(left + 4, mapX(idx)));
      c.fillText(text, x, baseY + 8);
    }
    // series
    series.forEach((s) => {
      const vals = s.values || [];
      if (s.type === "bar") {
        const step = plotW / Math.max(1, vals.length);
        const bw = Math.max(1.2, step * .64);
        const y0 = mapY(Math.max(lo, Math.min(hi, 0)));
        vals.forEach((v, i) => {
          if (!Number.isFinite(Number(v)) || v === null || v === undefined) return;
          const y = mapY(v);
          c.fillStyle = typeof s.color === "function" ? s.color(v, i) : (s.color || "#60a5fa");
          const yy = Math.min(y, y0), hh = Math.max(1, Math.abs(y - y0));
          c.fillRect(mapX(i) - bw / 2, yy, bw, hh);
        });
        return;
      }
      const segments = [];
      let seg = [];
      vals.forEach((v, i) => {
        if (v === null || v === undefined || !Number.isFinite(Number(v))) { if (seg.length) segments.push(seg); seg = []; }
        else seg.push({ x: mapX(i), y: mapY(v), v: Number(v) });
      });
      if (seg.length) segments.push(seg);
      segments.forEach((sg) => {
        if (sg.length < 2) {
          c.fillStyle = s.color || "#2563EB"; c.beginPath(); c.arc(sg[0].x, sg[0].y, 1.8, 0, Math.PI * 2); c.fill(); return;
        }
        if (s.fill) {
          c.beginPath(); c.moveTo(sg[0].x, baseY); sg.forEach((p) => c.lineTo(p.x, p.y)); c.lineTo(sg[sg.length - 1].x, baseY); c.closePath();
          const grd = c.createLinearGradient(0, top, 0, baseY);
          grd.addColorStop(0, rgba(s.color, s.fillAlpha ?? .24)); grd.addColorStop(1, rgba(s.color, .015));
          c.fillStyle = grd; c.fill();
        }
        c.beginPath(); sg.forEach((p, i) => { if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
        c.strokeStyle = s.color || "#2563EB"; c.lineWidth = s.width || 1.65; c.lineJoin = "round"; c.lineCap = "round";
        if (s.dash) c.setLineDash(s.dash); c.stroke(); c.setLineDash([]);
      });
    });
    if (opts.marker) {
      const p = opts.marker;
      const x = mapX(Math.max(0, Math.min(count - 1, p.index))), y = mapY(p.value);
      c.fillStyle = "#fff"; c.strokeStyle = p.color || "#E53935"; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 3.2, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }
  function legendHtml(list) { return list.map((s) => `<span class="iw-legend-item"><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join(""); }
  function paneHead(title, legend = "") { return `<div class="iw-pane-head"><b>${esc(title)}</b>${legend ? `<div class="iw-legend">${legend}</div>` : ""}</div>`; }
  function summaryCard(label, value, cls = "", sub = "") { return `<div class="iw-summary-card"><span>${esc(label)}</span><b class="${cls}">${value}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`; }
  function regimeLabel(v) {
    const x = Number(v);
    if (x < 20) return "极寒"; if (x < 40) return "寒冷"; if (x < 60) return "中性"; if (x < 80) return "偏热"; return "过热";
  }
  function dirLabel(v) { return v === "rising" ? "上升" : v === "falling" ? "下降" : "平稳"; }
  function dateLabel(raw) { const s = String(raw || ""); return s.length >= 10 ? `${s.slice(5, 7)}-${s.slice(8, 10)}` : s; }

  async function renderIndicatorV2(ctx) {
    TZ.setTitle("市场指标");
    const ac = new AbortController();
    TZ.addCleanup(() => ac.abort());
    let alive = true;
    TZ.addCleanup(() => { alive = false; });
    const rawSlug = ctx.params.slug || "market-temperature";
    const slug = ALIASES[rawSlug] || rawSlug;
    const item = ITEMS.find((x) => x.slug === slug) || ITEMS[0];
    ctx.root.innerHTML = `<div class="indicator-layout iw-layout">
      <aside class="indicator-side card"><div class="indicator-side-title">指标列表</div>
        ${ITEMS.map((it) => `<a class="indicator-link ${it.slug === item.slug ? "active" : ""}" href="#/indicators/${it.slug}">${TZ.icon(it.icon, 15)}<span>${esc(it.name)}</span>${it.slug === item.slug ? TZ.icon("chevronRight", 14) : ""}</a>`).join("")}
      </aside>
      <main class="indicator-main iw-main" id="iwMain"><div class="card iw-loading">${TZ.loading("正在加载指标数据…")}</div></main>
    </div>`;
    const main = $("#iwMain", ctx.root);
    const toolbar = `<div class="indicator-toolbar card iw-toolbar">
      <div class="indicator-title-wrap"><span class="indicator-title-icon">${TZ.icon(item.icon, 16)}</span><h1>${esc(item.name)}</h1><button type="button" class="link-btn" id="indicatorExpand">展开说明 ${TZ.icon("chevronDown", 13)}</button></div>
      <div class="iw-tools-right"><div class="segmented"><button type="button" class="active">日</button><button type="button" data-ind-period="周">周</button><button type="button" data-ind-period="月">月</button></div>
        <button type="button" class="tool-btn" data-ind-tool="indicator">${TZ.icon("sliders", 14)}指标</button><button type="button" class="tool-btn" data-ind-tool="range">${TZ.icon("chart", 14)}价格范围</button><button type="button" class="tool-btn" data-ind-tool="chip">${TZ.icon("book", 14)}筹码</button></div>
    </div>
    <div class="indicator-desc card" id="indicatorDesc" hidden><div class="info-banner">${TZ.icon("info", 15)}<div><b>${esc(item.name)}</b>：${esc(item.desc)} 数据来自公开快照，仅用于研究与界面演示，不构成投资建议。</div></div></div>`;
    function bindCommon() {
      const exp = $("#indicatorExpand", main), desc = $("#indicatorDesc", main);
      if (exp && desc) exp.addEventListener("click", () => {
        desc.hidden = !desc.hidden;
        exp.innerHTML = `${desc.hidden ? "展开说明" : "收起说明"} ${TZ.icon(desc.hidden ? "chevronDown" : "chevronUp", 13)}`;
      });
      main.addEventListener("click", (e) => {
        const period = e.target.closest("[data-ind-period]");
        if (period) { $$(".iw-toolbar .segmented button", main).forEach((b) => b.classList.toggle("active", b === period)); TZ.toast(`已切换到${period.dataset.indPeriod}度视角（公开快照以日频展示）`, "info", 1900); }
        const tool = e.target.closest("[data-ind-tool]");
        if (tool) TZ.toast({ indicator: "图表已加载全部可用技术指标", range: "纵轴随可见数据自动适配", chip: "筹码分布为原站会员工具入口，本地以公开指标快照展示" }[tool.dataset.indTool] || "演示入口", "info", 1700);
      });
    }
    try {
      const view = await buildIndicatorView(slug, ac.signal, ctx);
      if (!alive) return;
      main.innerHTML = toolbar + `<div class="indicator-desc card" id="indicatorDesc" hidden><div class="info-banner">${TZ.icon("info", 15)}<div><b>${esc(item.name)}</b>：${esc(item.desc)} 数据来自公开快照，仅用于研究与界面演示，不构成投资建议。</div></div></div>` + view.html;
      bindCommon();
      const redraw = () => { if (alive) view.draw && view.draw(main); };
      redraw();
      view.bind && view.bind(main, ctx, redraw);
      let rt = null;
      TZ.onResize(() => { clearTimeout(rt); rt = setTimeout(redraw, 160); });
      TZ.addCleanup(() => clearTimeout(rt));
    } catch (err) {
      if (!alive) return;
      main.innerHTML = `<div class="card">${TZ.errorBlock(err)}</div>`;
      TZ.bindRetry(main, () => renderIndicatorV2(ctx));
    }
  }

  async function fetchIndexFallback(signal) {
    try { const t = await TZ.api("/api/market-indicators/temperature-v2?days=250", { signal }); return t.index_bars || []; }
    catch (_) { return []; }
  }
  function klineHtml(id, bars, opts = {}) {
    return `<div class="iw-chart-card card iw-${opts.card || "normal"}">
      <div class="iw-index-head">${opts.head || `<b>上证指数</b><span class="muted">日线 · MA10 / MA20</span>`}</div>
      <div class="iw-canvas-wrap"><canvas id="${id}" height="${opts.height || 300}" aria-label="${esc(opts.label || "上证指数 K 线")}"></canvas></div>
      ${opts.after || ""}
    </div>`;
  }
  function drawIndexK(main, id, bars, opts = {}) {
    const cv = $("#" + id, main);
    if (cv) C.drawKLine(cv, Array.isArray(bars) ? bars : [], Object.assign({ height: opts.height || 300, volume: false, name: "上证指数", limit: 120, maPeriods: [10, 20], maColors: ["#5f67d7", "#d8a033"] }, opts.k || {}));
  }
  function signalCard(id, title, legend, height = 220, sub = "") {
    return `<div class="iw-chart-card card iw-signal-card"><div class="iw-signal-head"><div>${paneHead(title, legend)}</div><span class="muted iw-signal-sub">${esc(sub)}</span></div><div class="iw-canvas-wrap"><canvas id="${id}" height="${height}" aria-label="${esc(title)}"></canvas></div></div>`;
  }

  async function buildIndicatorView(slug, signal, ctx) {
    if (slug === "market-temperature") {
      const data = await TZ.api("/api/market-indicators/temperature-v2?days=250", { signal });
      const rows = data.temperature_series || [], bars = data.index_bars || [], latest = rows[rows.length - 1] || {}, lb = bars[bars.length - 1] || {};
      const scores = [["趋势", latest.trend_score], ["参与度", latest.participation_score], ["流动性", latest.liquidity_score], ["投机度", latest.speculation_score]];
      const raw = Number(latest.temperature_raw ?? latest.temperature ?? 0);
      return {
        html: klineHtml("iwIndexCanvas", bars, {
          height: 300, label: "上证指数 K 线",
          head: `<b>上证指数</b><span>${n(lb.close)}</span><span class="${tone(lb.change_pct)}">${signPct(lb.change_pct)}</span><span class="iw-short">短 ${n(lb.trend_short)}</span><span class="iw-long">长 ${n(lb.trend_long)}</span>`,
        }) + signalCard("iwSignalCanvas", "市场温度 · 原值 / EMA3", legendHtml([{ name: "温度原值", color: "#F59E0B" }, { name: "EMA3", color: "#2563EB" }]), 206, "虚线 30 / 70 为情绪参考位") +
          `<div class="iw-temp-summary card"><div class="iw-gauge-box"><canvas id="iwGauge" height="150" aria-label="市场温度仪表盘"></canvas></div>
            <div class="iw-scores">${scores.map(([k, v]) => `<div class="iw-score-row"><span>${k}</span><div><i style="width:${Math.max(0, Math.min(100, Number(v) || 0))}%"></i></div><b>${n(v, 1)}</b></div>`).join("")}</div>
            <div class="iw-latest-note"><b>最新快照</b><span>${esc(latest.date || "—")} · ${esc((latest.calculated_at || "").replace("T", " ").slice(0, 16))}</span><p>市场温度处于「${regimeLabel(raw)}」区间，方向「${dirLabel(latest.direction)}」。</p></div></div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", bars, { height: 300 });
          const cv = $("#iwSignalCanvas", main);
          if (cv) drawLines(cv, { height: 206, labels: rows.map((d) => d.date), series: [{ name: "原值", color: "#F59E0B", values: rows.map((d) => d.temperature_raw), fill: true, fillAlpha: .22 }, { name: "EMA3", color: "#2563EB", values: rows.map((d) => d.temperature), width: 1.5 }], yMin: 0, yMax: 100, refLines: [{ value: 30, color: "#f59e0b" }, { value: 70, color: "#ef4444" }], zero: false });
          const gc = $("#iwGauge", main); if (gc) C.drawGauge(gc, raw, { height: 150, label: regimeLabel(raw) });
        },
      };
    }
    if (slug === "market-rise-count" || slug === "market-breadth") {
      const data = await TZ.api("/api/market-breadth/right-side-ratio?days=250", { signal });
      const rows = data.ratio_series || [], bars = data.index_bars || [], latest = rows[rows.length - 1] || {};
      if (slug === "market-rise-count") {
        return {
          html: klineHtml("iwIndexCanvas", bars, { height: 300, label: "上证指数 K 线" }) +
            signalCard("iwSignalCanvas", "上涨家数", legendHtml([{ name: "上涨家数", color: "#E53935" }]), 220, `最新 ${int(latest.rise_count)} 家 / 有效样本 ${int(latest.total_count)} 家`) +
            `<div class="iw-summary-grid iw-grid-3">${summaryCard("上涨家数", int(latest.rise_count), "up", latest.date)}${summaryCard("有效样本", int(latest.total_count))}${summaryCard("上涨占比", `${n(Number(latest.rise_count) / Math.max(1, Number(latest.total_count)) * 100, 2)}%`)}</div>`,
          draw(main) {
            drawIndexK(main, "iwIndexCanvas", bars, { height: 300 });
            const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 220, labels: rows.map((d) => d.date), series: [{ name: "上涨家数", color: "#E53935", values: rows.map((d) => d.rise_count), fill: true, fillAlpha: .08 }], zero: true, yFormat: (v) => v.toFixed(0) });
          },
        };
      }
      return {
        html: klineHtml("iwIndexCanvas", bars, { height: 300, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "市场宽度 · 右侧占比", legendHtml([{ name: "右侧占比（%）", color: "#1976D2" }]), 220, `右侧个股 ${int(latest.right_count)} / ${int(latest.total_count)}`) +
          `<div class="iw-summary-grid iw-grid-4">${summaryCard("市场宽度", `${n(latest.ratio, 2)}%`, tone(Number(latest.ratio) - 50), latest.date)}${summaryCard("右侧个股", int(latest.right_count))}${summaryCard("有效样本", int(latest.total_count))}${summaryCard("KDJ 低位右侧占比", `${n(latest.right_kdj_low_ratio, 2)}%`)}</div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", bars, { height: 300 });
          const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 220, labels: rows.map((d) => d.date), series: [{ name: "市场宽度", color: "#1976D2", values: rows.map((d) => d.ratio), fill: true, fillAlpha: .28 }, { name: "20日均线", color: "#F59E0B", values: rows.map((d, i, a) => { if (i < 19) return null; let s = 0; for (let j = i - 19; j <= i; j++) s += Number(a[j].ratio) || 0; return s / 20; }), width: 1.2 }], yMin: 0, yMax: 100, yFormat: (v) => `${v.toFixed(0)}%` });
        },
      };
    }
    if (slug === "active-market-cap") {
      const data = await TZ.api("/api/market-indicators/active-market-cap?days=250", { signal });
      const rows = data.series || [], latest = rows[rows.length - 1] || {};
      const last = rows.slice(-20);
      return {
        html: `<div class="iw-chart-card card iw-normal"><div class="iw-index-head"><b>活跃市值</b><span>${int(latest.value)}</span><span class="${tone(latest.change_pct)}">${signPct(latest.change_pct)}</span><span class="iw-short">MA10 ${int(latest.ma10 ?? rows.slice(-10).reduce((a, r) => a + Number(r.close || 0), 0) / Math.max(1, Math.min(10, rows.length)))}</span><span class="iw-long">MA20 ${int(latest.ma20 ?? rows.slice(-20).reduce((a, r) => a + Number(r.close || 0), 0) / Math.max(1, Math.min(20, rows.length)))}</span></div>
          <div class="iw-canvas-wrap"><canvas id="iwActiveCanvas" height="410" aria-label="活跃市值 K 线"></canvas></div></div>
          <div class="iw-summary-grid iw-grid-4">${summaryCard("最新活跃市值", int(latest.value), tone(latest.change_pct), latest.date)}${summaryCard("当日涨跌", signPct(latest.change_pct), tone(latest.change_pct))}${summaryCard("MACD DIF", n(latest.macd_dif, 0))}${summaryCard("MACD 柱", n(latest.macd_hist, 0), tone(latest.macd_hist))}</div>
          <div class="card iw-note-card">${TZ.icon("info", 15)}<span>活跃市值代表市场活跃筹码总市值；K 线由官方指标序列的 <code>open / high / low / close</code> 绘制，叠加 MA10 与 MA20。推断起点：${esc(data.inference_start_date || "—")}。</span></div>`,
        draw(main) { const cv = $("#iwActiveCanvas", main); if (cv) C.drawKLine(cv, rows, { height: 410, volume: false, name: "活跃市值", limit: 250, maPeriods: [10, 20], maColors: ["#2563EB", "#F59E0B"] }); },
      };
    }
    if (slug === "national-team") {
      const [chart, shares] = await Promise.all([
        TZ.api("/api/market-indicators/national-team?view=chart", { signal }),
        TZ.api("/api/market-indicators/national-team?view=shares", { signal }),
      ]);
      const latest = chart.estimate && chart.estimate.latest || {};
      const colors = ["#2563EB", "#7C3AED", "#F59E0B", "#10B981", "#EF4444", "#0EA5E9", "#EC4899", "#64748B"];
      const rawSeries = (shares.series || []).map((s, i) => ({ name: s.index_name || s.index_category, color: colors[i % colors.length], points: s.points || [] }));
      const labels = (rawSeries[0] && rawSeries[0].points || []).map((p) => p[0]);
      const start = Math.max(0, labels.length - 170);
      const viewLabels = labels.slice(start);
      const lines = rawSeries.map((s) => ({ name: `${s.name}`, color: s.color, values: s.points.slice(start).map((p) => Number(p[1]) / 1e8) }));
      const yi = (v) => `${n(Number(v) / 1e8, 2)} 亿`;
      const flow = (v) => `${Number(v) > 0 ? "+" : ""}${n(Number(v) / 1e8, 2)} 亿`;
      const ratio = chart.etf_ratios || {};
      const leaders = (latest.flow_leaders && latest.flow_leaders["1d"] && latest.flow_leaders["1d"].items)
        || (Array.isArray(latest.flow_leaders) ? latest.flow_leaders : []);
      return {
        html: `<div class="iw-summary-grid iw-grid-4">
            ${summaryCard("ETF 净申赎金额 · 当日", flow(latest.net_flow_yuan), tone(latest.net_flow_yuan), latest.date || "—")}
            ${summaryCard("近 5 日净申赎", flow(latest.net_flow_5d_yuan), tone(latest.net_flow_5d_yuan))}
            ${summaryCard("近 20 日净申赎", flow(latest.net_flow_20d_yuan), tone(latest.net_flow_20d_yuan))}
            ${summaryCard("ETF 估算持仓市值", yi(latest.market_value_yuan), "", "公开份额估算")}
          </div>
          <div class="iw-summary-grid iw-grid-3">
            ${summaryCard("沪深300 ETF 占流通市值", `${n(Number(ratio["000300"] || 0) * 100, 2)}%`)}
            ${summaryCard("科创50 ETF 占流通市值", `${n(Number(ratio["000688"] || 0) * 100, 2)}%`)}
            ${summaryCard("估算口径", chart.estimate && chart.estimate.scope === "broad_dividend" ? "宽基 + 红利 ETF" : esc(chart.estimate && chart.estimate.scope || "宽基 + 红利 ETF"), "", "仅供研究参考")}
          </div>
          <div class="iw-chart-card card iw-signal-card"><div class="iw-signal-head"><div>${paneHead("ETF 持仓份额走势（亿份）", legendHtml(lines.map((s) => ({ name: s.name, color: s.color }))))}</div><span class="muted iw-signal-sub">最近 ${viewLabels.length} 个交易日 · 8 类指数</span></div>
            <div class="iw-canvas-wrap"><canvas id="iwNtShares" height="310" aria-label="国家队 ETF 份额走势"></canvas></div></div>
          <div class="iw-chart-card card iw-normal">${paneHead("上证指数 · 长期走势", "")}<div class="iw-canvas-wrap"><canvas id="iwNtIndex" height="260" aria-label="上证指数长期走势"></canvas></div></div>
          ${leaders.length ? `<div class="card iw-note-card">${TZ.icon("info", 15)}<span>当日净流入领先：${leaders.slice(0, 6).map((x) => `${esc(typeof x === "string" ? x : (x.name || x.code || x.index_name || "—"))}${x.net_flow_yuan !== undefined ? `（+${n(Number(x.net_flow_yuan) / 1e8, 2)} 亿）` : ""}`).join("、")}</span></div>` : ""}`,
        draw(main) {
          const cv = $("#iwNtShares", main); if (cv) drawLines(cv, { height: 310, labels: viewLabels, series: lines, xFormat: dateLabel, yFormat: (v) => Math.abs(v).toFixed(0) });
          const idx = $("#iwNtIndex", main); if (idx) C.drawKLine(idx, chart.index_bars || [], { height: 260, volume: false, name: "上证指数", limit: 150, maPeriods: [10, 20], maColors: ["#5f67d7", "#d8a033"] });
        },
      };
    }
    if (slug === "margin-balance") {
      const [data, fallbackBars] = await Promise.all([TZ.api("/api/market-indicators/margin-balance", { signal }), fetchIndexFallback(signal)]);
      const all = data.series || [], rows = all.slice(-250), latest = rows[rows.length - 1] || {}, prev = rows[rows.length - 2] || {};
      const value = Number(latest.balance_yuan) / 1e8, delta = Number(latest.balance_yuan) - Number(prev.balance_yuan);
      return {
        html: klineHtml("iwIndexCanvas", fallbackBars, { height: 290, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "沪深两市融资余额（亿元）", legendHtml([{ name: "融资余额", color: "#2563EB" }]), 220, `最新 ${latest.date || "—"}`) +
          `<div class="iw-summary-grid iw-grid-3">${summaryCard("融资余额", `${value.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} 亿元`, "", latest.date)}${summaryCard("较上一交易日", `${delta >= 0 ? "+" : ""}${n(delta / 1e8, 2)} 亿元`, tone(delta))}${summaryCard("数据来源", esc(data.latest_source || "—"), "", "公开数据快照")}</div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", fallbackBars, { height: 290 });
          const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 220, labels: rows.map((r) => r.date), series: [{ name: "融资余额", color: "#2563EB", values: rows.map((r) => Number(r.balance_yuan) / 1e8), fill: true, fillAlpha: .22 }], yFormat: (v) => Math.abs(v).toFixed(0) });
        },
      };
    }
    if (slug === "market-cap-gdp") {
      const [data, fallbackBars] = await Promise.all([TZ.api("/api/market-indicators/market-cap-gdp", { signal }), fetchIndexFallback(signal)]);
      const all = data.series || [], rows = all.slice(-720), latest = rows[rows.length - 1] || {};
      const sorted = all.map((r) => Number(r.ratio_pct)).filter(Number.isFinite).sort((a, b) => a - b);
      const quant = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
      const p20 = quant(.2), p50 = quant(.5), p80 = quant(.8);
      return {
        html: klineHtml("iwIndexCanvas", fallbackBars, { height: 290, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "A股市值 / GDP（%）", legendHtml([{ name: "证券化率", color: "#2563EB" }, { name: "20% 分位", color: "#10B981" }, { name: "50% 分位", color: "#64748B" }, { name: "80% 分位", color: "#EF4444" }]), 226, `最新 ${n(latest.ratio_pct)}% · ${latest.date || "—"}`) +
          `<div class="iw-summary-grid iw-grid-5">${summaryCard("A股市值/GDP", `${n(latest.ratio_pct)}%`, "", latest.date)}${summaryCard("A股总市值", `${int(Number(latest.market_cap_yi) / 10000)} 万亿`)}${summaryCard("GDP（现价）", `${int(Number(latest.gdp_yi) / 10000)} 万亿`)}${summaryCard("20% / 50% 分位", `${n(p20, 1)}% / ${n(p50, 1)}%`)}${summaryCard("80% 分位", `${n(p80, 1)}%`)}</div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", fallbackBars, { height: 290 });
          const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 226, labels: rows.map((r) => r.date), series: [{ name: "A股市值/GDP", color: "#2563EB", values: rows.map((r) => r.ratio_pct), fill: true, fillAlpha: .22 }], refLines: [{ value: p20, color: "#10B981", label: "20%分位" }, { value: p50, color: "#64748B", label: "50%分位" }, { value: p80, color: "#EF4444", label: "80%分位" }], yFormat: (v) => `${v.toFixed(0)}%` });
        },
      };
    }
    if (slug === "market-valuation") {
      const data = await TZ.api("/api/market-indicators/valuation?days=250", { signal });
      const rows = data.valuation_series || [], bars = data.index_bars || [], latest = rows[rows.length - 1] || {};
      return {
        html: klineHtml("iwIndexCanvas", bars, { height: 300, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "全 A 估值温度", legendHtml([{ name: "估值温度", color: "#7C3AED" }]), 220, `最新 ${n(latest.valuation_score, 1)} · ${latest.date || "—"}`) +
          `<div class="iw-summary-grid iw-grid-5">${summaryCard("估值温度", n(latest.valuation_score, 1), tone(Number(latest.valuation_score) - 50), regimeLabel(latest.valuation_score))}${summaryCard("中位 PB", n(latest.median_pb))}${summaryCard("整体 PB", n(latest.aggregate_pb))}${summaryCard("整体 PE", n(latest.aggregate_pe))}${summaryCard("PB / PE 分位", `${n(latest.pb_percentile, 1)}% / ${n(latest.pe_percentile, 1)}%`)}</div>
          <div class="iw-valuation-actions"><button type="button" class="btn" id="iwRankingBtn">${TZ.icon("list", 15)} 查看宽基指数估值排行</button></div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", bars, { height: 300 });
          const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 220, labels: rows.map((r) => r.date), series: [{ name: "估值温度", color: "#7C3AED", values: rows.map((r) => r.valuation_score), fill: true, fillAlpha: .18 }], yMin: 0, yMax: 100, refLines: [{ value: 20, color: "#10B981", label: "低估" }, { value: 80, color: "#EF4444", label: "高估" }] });
        },
        bind(main) {
          const btn = $("#iwRankingBtn", main);
          if (!btn) return;
          btn.addEventListener("click", async () => {
            btn.disabled = true;
            try {
              const rank = await TZ.api("/api/market-indicators/valuation/ranking");
              const rowsRank = (rank.rows || []).slice().sort((a, b) => Number(b.valuation_score) - Number(a.valuation_score));
              TZ.openModal({
                title: `宽基指数估值排行 · ${rank.date || ""}`, size: "wide",
                body: `<div class="iw-rank-note">估值温度越高代表相对历史越贵；PB / PE 分位为各自历史区间内的分位数。</div><div class="iw-rank-scroll"><table class="iw-rank-table"><thead><tr><th>指数代码</th><th class="num">估值温度</th><th class="num">中位 PB</th><th class="num">整体 PB</th><th class="num">PB 分位</th><th class="num">PE 分位</th><th class="num">有效样本</th></tr></thead><tbody>${rowsRank.map((r) => `<tr><td><b>${esc(r.symbol)}</b></td><td class="num ${tone(Number(r.valuation_score) - 50)}"><b>${n(r.valuation_score, 1)}</b></td><td class="num">${n(r.median_pb)}</td><td class="num">${n(r.aggregate_pb)}</td><td class="num">${n(r.pb_percentile, 1)}%</td><td class="num">${n(r.pe_percentile, 1)}%</td><td class="num">${int(r.valid_stock_count)}</td></tr>`).join("")}</tbody></table></div>`,
                footer: `<button type="button" class="btn btn-primary" data-close-modal="1">关闭</button>`,
              });
            } catch (e) { TZ.toast(TZ.errMessage(e), "error"); }
            finally { btn.disabled = false; }
          });
        },
      };
    }
    if (slug === "dividend-bond-spread") {
      const [data, fallbackBars] = await Promise.all([TZ.api("/api/market-indicators/dividend-bond-spread?days=500", { signal }), fetchIndexFallback(signal)]);
      const benchmarks = data.benchmarks || [];
      const groups = benchmarks.map((b) => ({ b, rows: (data.series || []).filter((r) => r.index_code === b.code).slice(-150) }));
      const legend = groups.map((g) => ({ name: g.b.name, color: g.b.color || "#2563EB" }));
      const mainLabels = (groups[0] && groups[0].rows || []).map((r) => r.date);
      return {
        html: klineHtml("iwIndexCanvas", fallbackBars, { height: 290, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "红利股债利差（%）", legendHtml(legend), 228, "股息率 − 十年期国债收益率") +
          `<div class="iw-summary-grid iw-grid-4">${groups.map((g) => { const l = g.rows[g.rows.length - 1] || {}; return summaryCard(`${esc(g.b.name)} · 股息率 / 利差`, `${n(l.dividend_yield)}% / ${n(l.spread)}%`, tone(l.spread), l.date || "—"); }).join("")}${summaryCard("十年期国债收益率", `${n((groups[0] && groups[0].rows.slice(-1)[0] || {}).bond_yield)}%`, "", "无风险利率参考")}</div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", fallbackBars, { height: 290 });
          const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 228, labels: mainLabels, series: groups.map((g) => ({ name: g.b.name, color: g.b.color || "#2563EB", values: g.rows.map((r) => r.spread), fill: g === groups[0], fillAlpha: .10 })), yFormat: (v) => `${v.toFixed(1)}%` });
        },
      };
    }
    if (slug === "market-concentration") {
      const data = await TZ.api("/api/market-concentration/industry-cr?days=250", { signal });
      const rows = data.cr_series || [], bars = data.index_bars || [], latest = rows[rows.length - 1] || {};
      return {
        html: klineHtml("iwIndexCanvas", bars, { height: 280, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "集中度指标", legendHtml([{ name: "行业 CR3", color: "#2563EB" }, { name: "个股 HHI", color: "#F59E0B" }, { name: "加权 CSD", color: "#7C3AED" }]), 218, "指标越高代表资金与成交越集中") +
          `<div class="iw-chart-card card iw-signal-card"><div class="iw-signal-head">${paneHead("全 A 成交额（亿元）", legendHtml([{ name: "全A成交额", color: "#9CA3AF" }]))}</div><div class="iw-canvas-wrap"><canvas id="iwAmountCanvas" height="112" aria-label="全A成交额"></canvas></div></div>
          <div class="iw-summary-grid iw-grid-4">${summaryCard("行业 CR3", n(latest.industry_cr3, 2), "", latest.date || "—")}${summaryCard("个股 HHI", n(latest.stock_hhi, 2))}${summaryCard("加权 CSD", n(latest.csd_weighted, 3))}${summaryCard("最新全A成交额", `${int(Number((data.alla_amounts || []).slice(-1)[0]?.amount || 0) / 1e8)} 亿元`)}</div>`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", bars, { height: 280 });
          const cv = $("#iwSignalCanvas", main);
          if (cv) drawLines(cv, { height: 218, labels: rows.map((r) => r.date), series: [{ name: "CR3", color: "#2563EB", values: rows.map((r) => r.industry_cr3) }, { name: "HHI", color: "#F59E0B", values: rows.map((r) => r.stock_hhi) }, { name: "CSD", color: "#7C3AED", values: rows.map((r) => r.csd_weighted) }], yFormat: (v) => v.toFixed(0) });
          const ac = $("#iwAmountCanvas", main), amounts = data.alla_amounts || [];
          if (ac) drawLines(ac, { height: 112, labels: amounts.map((r) => r.date), series: [{ type: "bar", color: "rgba(156,163,175,.62)", values: amounts.map((r) => Number(r.amount) / 1e8) }], zero: true, bottom: 22, yFormat: (v) => Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toFixed(0) });
        },
      };
    }
    if (slug === "limit-up-height") {
      const data = await TZ.api("/api/market-indicators/limit-up-height?days=250", { signal });
      const rows = data.height_series || [], bars = data.index_bars || [], latest = rows[rows.length - 1] || {};
      const leaders = latest.leaders || [];
      return {
        html: klineHtml("iwIndexCanvas", bars, { height: 290, label: "上证指数 K 线" }) +
          signalCard("iwSignalCanvas", "连板高度与涨停情绪", legendHtml([{ name: "最高连板高度", color: "#F59E0B" }, { name: "涨停家数", color: "#10B981" }, { name: "二板以上家数", color: "#8B5CF6" }]), 226, "柱状/折线同轴展示数量与高度") +
          `<div class="iw-summary-grid iw-grid-4">${summaryCard("最高连板", `${int(latest.max_height)} 板`, "up", latest.date || "—")}${summaryCard("涨停家数", int(latest.limit_up_count), "up")}${summaryCard("二板以上", int(latest.multi_board_count), "up")}${summaryCard("连板梯队", (Object.entries(latest.height_distribution || {}).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 4).map(([k, v]) => `${k}板 ${v}`).join(" · ")))}</div>
          ${leaders.length ? `<div class="card iw-leaders-card"><b>${TZ.icon("flame", 15)} 高标梯队</b><div class="iw-leaders">${leaders.slice(0, 12).map((x) => `<a href="#/kline/${encodeURIComponent(x.symbol || "")}" class="iw-leader"><span>${esc(x.name || x.symbol)}</span><em>${int(x.height)}板</em></a>`).join("")}</div></div>` : ""}`,
        draw(main) {
          drawIndexK(main, "iwIndexCanvas", bars, { height: 290 });
          const cv = $("#iwSignalCanvas", main); if (cv) drawLines(cv, { height: 226, labels: rows.map((r) => r.date), series: [{ type: "bar", color: (v) => Number(v) >= 5 ? "rgba(239,68,68,.7)" : Number(v) >= 3 ? "rgba(245,158,11,.75)" : "rgba(148,163,184,.65)", values: rows.map((r) => r.max_height) }, { name: "涨停家数", color: "#10B981", values: rows.map((r) => r.limit_up_count), width: 1.45 }, { name: "二板以上", color: "#8B5CF6", values: rows.map((r) => r.multi_board_count), width: 1.35 }], zero: true, yFormat: (v) => v.toFixed(0) });
        },
      };
    }
    throw new Error("未知指标");
  }

  TZ.__renderIndicatorsV2 = renderIndicatorV2;
  TZ.indicatorCatalog = ITEMS;
  TZ.indicatorDrawLines = drawLines;
})();
