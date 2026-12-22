/*
 * Lightweight Canvas chart primitives for the Touzi Kexue clone.
 * No external chart library is required; all charts redraw on resize.
 */
(function () {
  "use strict";

  const rootStyle = () => getComputedStyle(document.documentElement);
  const token = (name) => {
    const value = rootStyle().getPropertyValue(name).trim();
    return value ? `rgb(${value.replace(/\s+/g, ", ")})` : "#333";
  };
  const alpha = (color, a) => {
    if (!color) return `rgba(80,80,80,${a})`;
    if (color.startsWith("#")) {
      const hex = color.slice(1);
      const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
      const n = parseInt(full, 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const bits = m[1].split(/[,\s/]+/).filter(Boolean).slice(0, 3);
      return `rgba(${bits.join(",")},${a})`;
    }
    return color;
  };
  const fmt = (n, digits = 2) => {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
    return Number(n).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  const compactAmount = (value) => {
    const v = Number(value || 0);
    if (Math.abs(v) >= 1e12) return `${(v / 1e12).toFixed(2)}万亿`;
    if (Math.abs(v) >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
    if (Math.abs(v) >= 1e4) return `${(v / 1e4).toFixed(2)}万`;
    return `${v.toFixed(0)}`;
  };
  const crisp = (v) => Math.round(v) + 0.5;

  function prep(canvas, opts = {}) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(160, Math.round(rect.width || opts.width || 360));
    const height = Math.max(70, Math.round(opts.height || rect.height || 180));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    if (!canvas.style.height) canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function dash(ctx, x1, y1, x2, y2, color, dashes = [3, 3]) {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(dashes);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.moveTo(crisp(x1), crisp(y1));
    ctx.lineTo(crisp(x2), crisp(y2));
    ctx.stroke();
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  /* ------------------------------------------------------------------ */
  /* Sparkline                                                           */
  /* ------------------------------------------------------------------ */
  function drawSparkline(canvas, series, opts = {}) {
    const p = prep(canvas, { height: opts.height || 72 });
    if (!p || !series || !series.length) return;
    const { ctx, width, height } = p;
    const key = opts.key || "value";
    const values = series.map((d) => {
      const raw = typeof d === "number" ? d : (opts.accessor ? opts.accessor(d) : d[key]);
      return Number(raw);
    }).filter((v) => Number.isFinite(v));
    if (values.length < 2) return;
    const padX = opts.padX ?? 2;
    const padTop = opts.padTop ?? 9;
    const padBottom = opts.padBottom ?? 7;
    const min = opts.min ?? Math.min(...values);
    const max = opts.max ?? Math.max(...values);
    const span = max - min || Math.max(Math.abs(max) * 0.01, 1);
    const x = (i) => padX + (i / (values.length - 1)) * (width - padX * 2);
    const y = (v) => padTop + (1 - (v - min) / span) * (height - padTop - padBottom);
    let color = opts.color || token("--blue-rgb");
    if (opts.signColor) color = values[values.length - 1] >= values[0] ? token("--up-rgb") : token("--down-rgb");
    if (opts.colorVar) color = token(opts.colorVar);

    if (opts.baseline !== false) {
      const base = opts.baselineValue ?? values[0];
      dash(ctx, padX, y(base), width - padX, y(base), alpha(token("--border"), 0.9), [4, 4]);
    }
    if (opts.fill !== false) {
      const gradient = ctx.createLinearGradient(0, padTop, 0, height - padBottom);
      gradient.addColorStop(0, alpha(color, opts.fillAlpha ?? 0.15));
      gradient.addColorStop(1, alpha(color, 0));
      ctx.beginPath();
      values.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
      ctx.lineTo(x(values.length - 1), height - padBottom + 2);
      ctx.lineTo(x(0), height - padBottom + 2);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
    }
    ctx.beginPath();
    values.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.strokeStyle = color;
    ctx.lineWidth = opts.lineWidth || 1.7;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
    if (opts.endDot) {
      ctx.beginPath();
      ctx.arc(x(values.length - 1), y(values[values.length - 1]), 2.6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Filled area / line chart with axes                                  */
  /* ------------------------------------------------------------------ */
  function drawAreaChart(canvas, series, opts = {}) {
    const p = prep(canvas, { height: opts.height || 180 });
    if (!p || !series || series.length < 2) return;
    const { ctx, width, height } = p;
    const values = series.map((d) => Number(opts.accessor ? opts.accessor(d) : d.value)).filter(Number.isFinite);
    if (values.length < 2) return;
    const margin = { left: 8, right: opts.right ?? 48, top: 16, bottom: 24 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;
    let min = opts.min ?? Math.min(...values);
    let max = opts.max ?? Math.max(...values);
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.08;
    min -= pad; max += pad;
    const x = (i) => margin.left + (i / (values.length - 1)) * plotW;
    const y = (v) => margin.top + (1 - (v - min) / (max - min)) * plotH;
    const tickCount = opts.ticks || 4;
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = "middle";
    for (let i = 0; i <= tickCount; i++) {
      const yy = margin.top + (plotH * i) / tickCount;
      ctx.beginPath();
      ctx.strokeStyle = alpha(token("--border"), 0.8);
      ctx.lineWidth = 1;
      ctx.moveTo(margin.left, crisp(yy));
      ctx.lineTo(width - margin.right, crisp(yy));
      ctx.stroke();
      const value = max - ((max - min) * i) / tickCount;
      ctx.fillStyle = token("--muted");
      ctx.textAlign = "left";
      ctx.fillText(opts.yFormat ? opts.yFormat(value) : Number(value).toFixed(1), width - margin.right + 6, yy);
    }
    const color = opts.color || token("--blue-rgb");
    const gradient = ctx.createLinearGradient(0, margin.top, 0, height - margin.bottom);
    gradient.addColorStop(0, alpha(color, 0.3));
    gradient.addColorStop(1, alpha(color, 0.01));
    ctx.beginPath();
    values.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.lineTo(x(values.length - 1), height - margin.bottom);
    ctx.lineTo(x(0), height - margin.bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.beginPath();
    values.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    ctx.stroke();
    if (opts.xLabels && sourceDates(series).length === values.length) {
      const labels = sourceDates(series);
      const count = Math.min(5, labels.length);
      ctx.fillStyle = token("--muted");
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      for (let i = 0; i < count; i++) {
        const idx = Math.round((labels.length - 1) * (i / (count - 1)));
        ctx.fillText(String(labels[idx]).slice(5), x(idx), height - 3);
      }
    }
    if (opts.lastLabel !== false) {
      ctx.beginPath();
      ctx.arc(x(values.length - 1), y(values[values.length - 1]), 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  const sourceDates = (series) => series.map((d) => d.date || d.trade_date || d.label || "");

  /* ------------------------------------------------------------------ */
  /* Sentiment gauge                                                     */
  /* ------------------------------------------------------------------ */
  function drawGauge(canvas, value, opts = {}) {
    const p = prep(canvas, { height: opts.height || 158 });
    if (!p) return;
    const { ctx, width, height } = p;
    const v = Math.max(0, Math.min(100, Number(value) || 0));
    const cx = width / 2;
    const cy = height * 0.74;
    const radius = Math.min(width * 0.32, height * 0.69);
    const lineW = Math.max(8, radius * 0.105);
    const start = Math.PI;
    const end = Math.PI * 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.strokeStyle = alpha(token("--border"), 0.9);
    ctx.lineWidth = lineW;
    ctx.stroke();
    let from = "#2aa3dc";
    let to = "#30b9df";
    if (v > 68) { from = "#f0a12c"; to = "#e35b3e"; }
    else if (v > 36) { from = "#3ba1df"; to = "#e1aa45"; }
    const gradient = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
    gradient.addColorStop(0, from);
    gradient.addColorStop(1, to);
    const arcEnd = start + (end - start) * (v / 100);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, Math.max(start + 0.02, arcEnd));
    ctx.strokeStyle = gradient;
    ctx.lineWidth = lineW;
    ctx.stroke();
    const angle = arcEnd;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.arc(px, py, lineW * 0.31, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = from;
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = token("--text");
    ctx.font = '700 32px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(String(Math.round(v)), cx, cy - radius * 0.34);
    const label = opts.label || (v <= 35 ? "寒冷" : v <= 65 ? "平稳" : "火热");
    const subY = cy - radius * 0.34 + 27;
    ctx.font = '12px "Microsoft YaHei", "Segoe UI", sans-serif';
    if (opts.delta !== undefined && opts.delta !== null) {
      const deltaNum = Number(opts.delta);
      const prefix = `${label} · 较前日 `;
      const deltaText = `${deltaNum > 0 ? "+" : ""}${deltaNum.toFixed(0)}`;
      const prefixW = ctx.measureText(prefix).width;
      const deltaW = ctx.measureText(deltaText).width;
      const startX = cx - (prefixW + deltaW) / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = token("--muted");
      ctx.fillText(prefix, startX, subY);
      ctx.fillStyle = deltaNum > 0 ? token("--up-rgb") : deltaNum < 0 ? token("--down-rgb") : token("--muted");
      ctx.fillText(deltaText, startX + prefixW, subY);
      ctx.textAlign = "center";
    } else {
      ctx.fillStyle = token("--muted");
      ctx.fillText(label, cx, subY);
    }
    ctx.font = '10px "Segoe UI", sans-serif';
    ctx.textBaseline = "middle";
    ctx.fillStyle = token("--muted");
    ctx.fillText("0", cx - radius, cy + 16);
    ctx.fillText("50", cx, cy + 16);
    ctx.fillText("100", cx + radius, cy + 16);
    if (opts.note) {
      ctx.font = '11px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = "#b37422";
      ctx.fillText(opts.note, cx, cy + 33);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Intraday index chart                                                */
  /* ------------------------------------------------------------------ */
  function drawIntraday(canvas, payload, opts = {}) {
    const p = prep(canvas, { height: opts.height || 262 });
    if (!p) return;
    const { ctx, width, height } = p;
    const points = (payload && payload.points) || [];
    if (!points.length) return;
    const prevClose = Number(opts.prevClose ?? payload.prevClose ?? 0);
    const leading = points.map((d) => Number(d.leading)).filter(Number.isFinite);
    const prices = points.map((d) => Number(d.close)).filter(Number.isFinite);
    if (prevClose) prices.push(prevClose);
    if (leading.length) prices.push(...leading);
    let min = Math.min(...prices);
    let max = Math.max(...prices);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return;
    if (min === max) { min -= 1; max += 1; }
    const spread = Math.max(max - min, Math.abs(prevClose || 1) * 0.004);
    const pad = spread * 0.16;
    min -= pad; max += pad;
    const margin = { left: 12, right: 52, top: 14, bottom: 24 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;
    const total = opts.totalSlots || 240;
    const x = (i) => margin.left + (i / (total - 1)) * plotW;
    const y = (v) => margin.top + (1 - (v - min) / (max - min)) * plotH;
    const gridColor = alpha(token("--border"), 0.85);
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const yy = margin.top + (plotH * i) / 4;
      ctx.beginPath();
      ctx.strokeStyle = gridColor;
      ctx.moveTo(margin.left, crisp(yy));
      ctx.lineTo(width - margin.right, crisp(yy));
      ctx.stroke();
      const val = max - ((max - min) * i) / 4;
      ctx.fillStyle = token("--muted");
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(val.toFixed(2), width - margin.right + 5, yy);
    }
    for (const frac of [0.25, 0.5, 0.75]) {
      const xx = margin.left + plotW * frac;
      ctx.beginPath();
      ctx.strokeStyle = gridColor;
      ctx.moveTo(crisp(xx), margin.top);
      ctx.lineTo(crisp(xx), height - margin.bottom);
      ctx.stroke();
    }
    if (prevClose) dash(ctx, margin.left, y(prevClose), width - margin.right, y(prevClose), token("--muted"), [2, 3]);
    const line = (key, color, lineWidth) => {
      ctx.beginPath();
      let started = false;
      points.forEach((d, i) => {
        const v = Number(d[key]);
        if (!Number.isFinite(v)) return;
        if (!started) { ctx.moveTo(x(i), y(v)); started = true; }
        else ctx.lineTo(x(i), y(v));
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
    };
    if (leading.length > 1) line("leading", "#d59a22", 1.8);
    line("close", "#243142", 1.75);
    const timeline = ["09:30", "10:30", "11:30/13:00", "14:00", "15:00"];
    ctx.fillStyle = token("--muted");
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    [0, 0.25, 0.5, 0.75, 1].forEach((frac, i) => {
      ctx.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center";
      ctx.textBaseline = "top";
      ctx.fillText(timeline[i], margin.left + plotW * frac, height - margin.bottom + 7);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Distribution bars                                                   */
  /* ------------------------------------------------------------------ */
  function drawDistribution(canvas, buckets, opts = {}) {
    const p = prep(canvas, { height: opts.height || 210 });
    if (!p || !buckets || !buckets.length) return;
    const { ctx, width, height } = p;
    const margin = { left: 12, right: 12, top: 28, bottom: 36 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;
    const max = Math.max(...buckets.map((b) => Number(b.count) || 0), 1);
    const slot = plotW / buckets.length;
    const barW = Math.min(30, slot * 0.52);
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    buckets.forEach((b, i) => {
      const count = Number(b.count) || 0;
      const barH = Math.max(2, (count / max) * plotH);
      const xx = margin.left + slot * i + (slot - barW) / 2;
      const yy = margin.top + plotH - barH;
      const idx = Number(b.bucket_pct);
      const color = idx < -1 ? "#62bfa1" : idx === -1 ? "#8ac9b5" : idx === 0 ? "#f2b4ae" : idx === 1 ? "#ed8f88" : "#df4039";
      ctx.fillStyle = color;
      roundRect(ctx, xx, yy, barW, barH, 2);
      ctx.fill();
      ctx.fillStyle = idx < 0 ? token("--down-rgb") : token("--up-rgb");
      ctx.textBaseline = "bottom";
      ctx.fillText(count >= 1000 ? `${(count / 1000).toFixed(2)}k` : String(count), xx + barW / 2, yy - 5);
      ctx.fillStyle = token("--muted");
      ctx.textBaseline = "top";
      ctx.font = '9.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText(String(b.range || b.label || "").replace("≤", "≤"), xx + barW / 2, margin.top + plotH + 7);
      ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    });
  }

  /* ------------------------------------------------------------------ */
  /* Candlestick chart with moving averages and volume                   */
  /* ------------------------------------------------------------------ */
  function movingAverage(values, period) {
    return values.map((_, i) => {
      if (i + 1 < period) return null;
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += values[j];
      return sum / period;
    });
  }

  function drawKLine(canvas, bars, opts = {}) {
    const p = prep(canvas, { height: opts.height || 460 });
    if (!p || !bars || !bars.length) return;
    const { ctx, width, height } = p;
    const data = bars.slice(-(opts.limit || bars.length));
    const up = token("--up-rgb");
    const down = token("--down-rgb");
    const muted = token("--muted");
    const border = alpha(token("--border"), 0.85);
    const last = data[data.length - 1];
    const margin = { left: 18, right: 62, top: 30, bottom: 23 };
    const plotW = width - margin.left - margin.right;
    const totalH = height - margin.top - margin.bottom;
    const showVolume = opts.volume !== false;
    const volH = showVolume ? totalH * 0.22 : 0;
    const gap = showVolume ? 18 : 0;
    const priceH = totalH - volH - gap;
    const priceTop = margin.top;
    const volTop = priceTop + priceH + gap;
    const closes = data.map((d) => Number(d.close));
    const highs = data.map((d) => Number(d.high));
    const lows = data.map((d) => Number(d.low));
    const volumes = data.map((d) => Number(d.volume) || 0);
    const periods = opts.maPeriods || [5, 10, 20];
    const maColors = opts.maColors || ["#5f67d7", "#d8a033", "#cc5c99"];
    const mas = periods.map((period) => movingAverage(closes, period));
    let hi = Math.max(...highs, ...mas.flat().filter((v) => v !== null));
    let lo = Math.min(...lows, ...mas.flat().filter((v) => v !== null));
    if (hi === lo) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.08;
    hi += pad; lo -= pad;
    const slot = plotW / data.length;
    const cx = (i) => margin.left + slot * (i + 0.5);
    const py = (v) => priceTop + (1 - (v - lo) / (hi - lo)) * priceH;
    const maxVol = Math.max(...volumes, 1);
    const vy = (v) => volTop + volH - (v / maxVol) * volH;

    // Grid and right-hand labels.
    ctx.font = '10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = "middle";
    const ticks = 5;
    for (let i = 0; i <= ticks; i++) {
      const yy = priceTop + (priceH * i) / ticks;
      ctx.beginPath();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.moveTo(margin.left, crisp(yy));
      ctx.lineTo(width - margin.right, crisp(yy));
      ctx.stroke();
      const value = hi - ((hi - lo) * i) / ticks;
      ctx.fillStyle = muted;
      ctx.textAlign = "left";
      const decimals = hi < 20 ? 2 : 2;
      ctx.fillText(Number(value).toFixed(decimals), width - margin.right + 6, yy);
    }
    if (showVolume) {
      for (let i = 0; i <= 1; i++) {
        const yy = volTop + volH * i;
        ctx.beginPath();
        ctx.strokeStyle = border;
        ctx.moveTo(margin.left, crisp(yy));
        ctx.lineTo(width - margin.right, crisp(yy));
        ctx.stroke();
      }
    }

    // Candles and volume bars.
    data.forEach((d, i) => {
      const o = Number(d.open), c = Number(d.close), h = Number(d.high), l = Number(d.low);
      const isUp = c >= o;
      const col = isUp ? up : down;
      const x = cx(i);
      const bodyW = Math.max(2, Math.min(9, slot * 0.64));
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, Math.min(1.4, slot * 0.12));
      ctx.beginPath();
      ctx.moveTo(crisp(x), py(h));
      ctx.lineTo(crisp(x), py(l));
      ctx.stroke();
      const topBody = py(Math.max(o, c));
      const bottomBody = py(Math.min(o, c));
      const bodyH = Math.max(1.4, bottomBody - topBody);
      ctx.fillStyle = col;
      if (isUp && opts.hollowUp === true) {
        ctx.fillStyle = token("--surface");
        ctx.fillRect(x - bodyW / 2, topBody, bodyW, bodyH);
        ctx.strokeRect(crisp(x - bodyW / 2), crisp(topBody), Math.max(1, bodyW - 1), Math.max(1, bodyH - 1));
      } else {
        ctx.fillRect(x - bodyW / 2, topBody, bodyW, bodyH);
      }
      if (showVolume) {
        const vh = Math.max(1, (volumes[i] / maxVol) * volH);
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = col;
        ctx.fillRect(x - Math.max(1.5, bodyW * 0.42), volTop + volH - vh, Math.max(2, bodyW * 0.84), vh);
        ctx.globalAlpha = 1;
      }
    });

    // Moving average polylines.
    mas.forEach((values, idx) => {
      ctx.beginPath();
      let started = false;
      values.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) return;
        if (!started) { ctx.moveTo(cx(i), py(v)); started = true; }
        else ctx.lineTo(cx(i), py(v));
      });
      ctx.strokeStyle = maColors[idx % maColors.length];
      ctx.lineWidth = 1.35;
      ctx.lineJoin = "round";
      ctx.stroke();
    });

    // Top legend.
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = '11.5px "Microsoft YaHei", "Segoe UI", sans-serif';
    let legendX = margin.left;
    const legendY = 13;
    const closeColor = last && Number(last.close) >= Number(last.open) ? up : down;
    ctx.fillStyle = closeColor;
    ctx.font = '600 11.5px "Segoe UI", "Microsoft YaHei", sans-serif';
    const title = `${opts.name || ""} ${last ? Number(last.close).toFixed(2) : ""}`.trim();
    ctx.fillText(title, legendX, legendY);
    legendX += ctx.measureText(title).width + 16;
    ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
    mas.forEach((values, idx) => {
      const valid = values.filter((v) => v !== null);
      const text = `MA${periods[idx]} ${valid.length ? valid[valid.length - 1].toFixed(2) : "—"}`;
      ctx.fillStyle = maColors[idx % maColors.length];
      ctx.fillText(text, legendX, legendY);
      legendX += ctx.measureText(text).width + 12;
    });

    // Volume caption.
    if (showVolume) {
      ctx.fillStyle = muted;
      ctx.font = '10.5px "Microsoft YaHei", "Segoe UI", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(`成交量 ${compactAmount(volumes[volumes.length - 1])}`, margin.left, volTop - 9);
    }

    // Hover crosshair and OHLC tooltip.
    if (opts.hoverIndex !== undefined && opts.hoverIndex !== null && data[opts.hoverIndex]) {
      const i = Math.max(0, Math.min(data.length - 1, opts.hoverIndex));
      const d = data[i];
      const x = cx(i);
      dash(ctx, x, priceTop, x, volTop + volH, alpha(muted, 0.7), [3, 3]);
      if (opts.hoverY) dash(ctx, margin.left, opts.hoverY, width - margin.right, opts.hoverY, alpha(muted, 0.5), [3, 3]);
      const rows = [
        d.date,
        `开 ${Number(d.open).toFixed(2)}  高 ${Number(d.high).toFixed(2)}`,
        `低 ${Number(d.low).toFixed(2)}  收 ${Number(d.close).toFixed(2)}`,
        `涨跌 ${Number(d.change_pct ?? 0).toFixed(2)}%  量 ${compactAmount(d.volume)}`,
      ];
      ctx.font = '10.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      const boxW = 166, boxH = 18 * rows.length + 10;
      let bx = width - margin.right - boxW - 8;
      if (x > width * 0.55) bx = margin.left + 8;
      const by = priceTop + 8;
      ctx.fillStyle = alpha(token("--surface"), 0.94);
      ctx.strokeStyle = border;
      roundRect(ctx, bx, by, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      rows.forEach((row, idxRow) => {
        ctx.fillStyle = idxRow === 0 ? token("--text") : muted;
        ctx.fillText(row, bx + 9, by + 14 + idxRow * 18);
      });
    }
  }

  function nearestKLineIndex(canvas, clientX, count) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const marginLeft = 18, marginRight = 62;
    const plotW = rect.width - marginLeft - marginRight;
    if (!plotW || !count) return 0;
    const idx = Math.floor(((x - marginLeft) / plotW) * count);
    return Math.max(0, Math.min(count - 1, idx));
  }

  window.TZCharts = {
    prep,
    drawSparkline,
    drawAreaChart,
    drawGauge,
    drawIntraday,
    drawDistribution,
    drawKLine,
    nearestKLineIndex,
    compactAmount,
    alpha,
    token,
    fmt,
  };
})();
