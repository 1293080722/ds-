/* Core SPA utilities, API client, session, shell, modal, toast and router. */
(function () {
  "use strict";
  const TZ = (window.TZ = window.TZ || {});
  TZ.state = { user: null, meta: null, booted: false, theme: localStorage.getItem("tz-theme") || "light" };
  TZ.pages = [];
  TZ._cleanups = [];
  TZ._resizeHandlers = [];

  /* ----------------------------- icons ----------------------------- */
  const PATHS = {
    sparkles: '<path d="m12 3-1.7 4.3L6 9l4.3 1.7L12 15l1.7-4.3L18 9l-4.3-1.7L12 3Z"/><path d="m19 15-.8 2.2L16 18l2.2.8L19 21l.8-2.2L22 18l-2.2-.8L19 15Z"/><path d="m5 15-.6 1.4L3 17l1.4.6L5 19l.6-1.4L7 17l-1.4-.6L5 15Z"/>',
    home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M8 7h8M8 11h6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    star: '<path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4L2.8 9.5l6.4-.9L12 2.8Z"/>',
    activity: '<path d="M2 12h4l3-8 6 16 3-8h4"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    shield: '<path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    crown: '<path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7Z"/><path d="M5 22h14"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4.5a4 4 0 0 1 0 7.5"/><path d="M18 14a6 6 0 0 1 4 7"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronRight: '<path d="m9 6 6 6-6 6"/>',
    chevronLeft: '<path d="m15 6-6 6 6 6"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="m3 3 18 18M10.6 5.1A11 11 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 4M6.5 6.5C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.2-.9M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    unlock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.2-2.4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5"/>',
    login: '<path d="M14 7l5 5-5 5M19 12H9"/><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>',
    refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M6.1 8a7 7 0 0 1 11.7-1L20 12M4 12l2.2 5a7 7 0 0 0 11.7-1"/>',
    external: '<path d="M14 3h7v7M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7h.01"/>',
    alert: '<path d="M10.3 3.7 1.9 18a2 2 0 0 0 1.7 3h16.8a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    wallet: '<path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v5"/><path d="M3 7v12a2 2 0 0 0 2 2h15v-5"/><path d="M20 12h-5a2 2 0 0 0 0 4h5"/>',
    pie: '<path d="M21 12A9 9 0 1 1 12 3v9h9Z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15V3.5Z"/>',
    bars: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    flame: '<path d="M12 22c4 0 7-2.8 7-7 0-3.5-2.2-5.4-3.4-7.1C14.3 6.1 14 4.1 14 2c-3.4 1.4-5 4.6-5 7.2 0 1.3.3 2.3.8 3.2-1.1-.5-2-1.4-2.5-2.7C5.8 11.5 5 13.2 5 15c0 4.2 3 7 7 7Z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    clipboard: '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2M9 10h6M9 14h6M9 18h4"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 16 4-5 4 3 5-7"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M7 3v6h9V3M7 21v-8h10v8"/>',
    play: '<path d="m7 4 13 8-13 8V4Z"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/>',
    filter: '<path d="M3 4h18l-7 8v7l-4 2v-9L3 4Z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9M15 8l3 3"/>',
    send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    circleCheck: '<circle cx="12" cy="12" r="10"/><path d="m8 12 2.5 2.5L16 9"/>',
    circleX: '<circle cx="12" cy="12" r="10"/><path d="m9 9 6 6M15 9l-6 6"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
    quote: '<path d="M10 11H6a1 1 0 0 0-1 1v4h5v-5Zm0 0c0-3-1.5-5-4-5M19 11h-4a1 1 0 0 0-1 1v4h5v-5Zm0 0c0-3-1.5-5-4-5"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    compass2: '<path d="m12 2 3 6 6 1-4.5 4.2 1.1 6.3L12 16.5 6.4 19.5l1.1-6.3L3 9l6-1 3-6Z"/>',
  };
  TZ.icon = function (name, size = 16, className = "") {
    const key = String(name || "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const inner = PATHS[name] || PATHS[key] || PATHS.info;
    return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  };
  TZ.brandSvg = function () {
    return '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="3" width="36" height="34" rx="8" fill="rgba(255,255,255,.14)"/><path d="M9 27 17 20l5 4 9-11" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 13h8v8" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 33h22" stroke="rgba(255,255,255,.62)" stroke-width="2" stroke-linecap="round"/></svg>';
  };

  /* ----------------------------- helpers ----------------------------- */
  TZ.esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  TZ.attr = TZ.esc;
  TZ.qs = (sel, root = document) => root.querySelector(sel);
  TZ.qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  TZ.fmtNum = function (value, digits = 2) {
    if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return "—";
    return Number(value).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  TZ.fmtInt = function (value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
    return Math.round(Number(value)).toLocaleString("zh-CN");
  };
  TZ.pctText = function (value, digits = 2, plus = true) {
    if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return "—";
    const n = Number(value);
    return `${plus && n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
  };
  TZ.pctClass = function (value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n === 0) return "flat";
    return n > 0 ? "up" : "down";
  };
  TZ.fmtAmount = function (value, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
    const v = Number(value);
    if (Math.abs(v) >= 1e12) return `${(v / 1e12).toFixed(digits)}万亿`;
    if (Math.abs(v) >= 1e8) return `${(v / 1e8).toFixed(digits)}亿`;
    if (Math.abs(v) >= 1e4) return `${(v / 1e4).toFixed(digits)}万`;
    return v.toFixed(digits);
  };
  TZ.fmtPrice = function (value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
    const n = Number(value);
    return n >= 1000 ? n.toFixed(2) : n.toFixed(n < 10 ? 3 : 2);
  };
  TZ.fmtDate = function (value) {
    if (!value) return "—";
    const s = String(value);
    return s.length >= 10 ? s.slice(0, 10) : s;
  };
  TZ.fmtDateTime = function (value) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).replace("T", " ").slice(0, 16);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  TZ.fmtShortTime = function (value) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  TZ.timeAgo = function (value) {
    if (!value) return "";
    const t = new Date(value).getTime();
    if (!Number.isFinite(t)) return String(value).slice(0, 16);
    const diff = Math.max(0, Date.now() - t);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "刚刚";
    if (mins < 60) return `${mins} 分钟前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} 小时前`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} 天前`;
    return TZ.fmtDate(value);
  };
  TZ.debounce = function (fn, wait = 200) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  };
  TZ.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  TZ.queryString = function (obj) {
    const params = new URLSearchParams();
    Object.entries(obj || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") params.set(k, v); });
    const s = params.toString();
    return s ? `?${s}` : "";
  };
  TZ.parseHash = function () {
    const raw = (location.hash || "#/ai").replace(/^#/, "") || "/ai";
    const [pathPart, queryPart = ""] = raw.split("?");
    const path = decodeURIComponent(pathPart || "/ai").replace(/\/+$/, "") || "/ai";
    const query = {};
    new URLSearchParams(queryPart).forEach((v, k) => (query[k] = v));
    return { path, query, raw };
  };
  TZ.href = function (path, query) {
    return `#${path}${TZ.queryString(query)}`;
  };
  TZ.navigate = function (path, query, replace = false) {
    const target = `#${path}${TZ.queryString(query)}`;
    if (replace) history.replaceState(null, "", target);
    else location.hash = target;
    if (replace) TZ.renderRoute();
  };
  TZ.setTitle = function (title) {
    document.title = title ? `${title} - 投资科学` : "投资科学 · 本地克隆版";
  };

  /* ----------------------------- API client ----------------------------- */
  class ApiError extends Error {
    constructor(status, message, code, data) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code || "request_failed";
      this.data = data;
    }
  }
  TZ.ApiError = ApiError;
  TZ.api = async function (path, options = {}) {
    const url = path.startsWith("/api") ? path : `/api${path.startsWith("/") ? "" : "/"}${path}`;
    const init = { method: options.method || "GET", credentials: "same-origin", headers: { Accept: "application/json", ...(options.headers || {}) } };
    if (options.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
    if (options.signal) init.signal = options.signal;
    let response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      if (err && err.name === "AbortError") throw err;
      throw new ApiError(0, "无法连接本地服务，请确认后端正在运行", "network_error");
    }
    let data = null;
    const contentType = response.headers.get("content-type") || "";
    if (response.status !== 204) {
      try {
        data = contentType.includes("json") ? await response.json() : await response.text();
      } catch (_) {
        data = null;
      }
    }
    if (!response.ok) {
      const message = (data && typeof data === "object" && (data.detail || data.message)) || `请求失败（${response.status}）`;
      const code = data && typeof data === "object" ? data.code : undefined;
      const error = new ApiError(response.status, typeof message === "string" ? message : JSON.stringify(message), code, data);
      if (response.status === 401 && TZ.state.user && !options.noAuthRefresh) {
        TZ.state.user = null;
        TZ.renderTopbar();
      }
      throw error;
    }
    return data;
  };
  TZ.apiBlob = async function (path) {
    const url = path.startsWith("/api") ? path : `/api${path}`;
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) throw new ApiError(response.status, "文件下载失败", "download_failed");
    return response.blob();
  };
  TZ.errMessage = function (err) {
    if (!err) return "操作失败，请稍后重试";
    if (err.name === "AbortError") return "";
    return err.message || "操作失败，请稍后重试";
  };

  /* ----------------------------- auth ----------------------------- */
  TZ.refreshSession = async function () {
    try {
      const data = await TZ.api("/auth/me", { noAuthRefresh: true });
      TZ.state.user = data.user;
      TZ.state.user.entitlements = data.entitlements || data.user.entitlements || [];
      TZ.state.user.membership = data.membership || data.user.membership;
    } catch (err) {
      if (err.status !== 401) console.warn("Session refresh failed", err);
      TZ.state.user = null;
    }
    TZ.renderTopbar();
    window.dispatchEvent(new CustomEvent("tz:auth", { detail: { user: TZ.state.user } }));
    return TZ.state.user;
  };
  TZ.hasEntitlement = function (name) {
    const u = TZ.state.user;
    if (!u) return false;
    if (u.role === "admin") return true;
    return Array.isArray(u.entitlements) && (u.entitlements.includes("*") || u.entitlements.includes(name));
  };
  TZ.isAdmin = () => TZ.state.user && TZ.state.user.role === "admin";
  TZ.planName = function (plan) {
    return ({ free: "免费体验", basic: "普通会员", pro: "高级会员" })[plan] || plan || "免费体验";
  };
  TZ.requireLogin = function (next) {
    if (TZ.state.user) return true;
    const current = next || (location.hash.replace(/^#/, "") || "/ai");
    TZ.toast("请先登录后使用该功能", "info");
    TZ.navigate("/login", { next: current });
    return false;
  };

  /* ----------------------------- toast ----------------------------- */
  TZ.toast = function (message, type = "success", duration = 2800) {
    const root = document.getElementById("toast-root");
    if (!root) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    const ic = type === "error" ? "circleX" : type === "info" ? "info" : type === "warn" ? "alert" : "circleCheck";
    el.innerHTML = `${TZ.icon(ic, 17)}<span>${TZ.esc(message)}</span>`;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 220);
    }, duration);
  };

  /* ----------------------------- modal ----------------------------- */
  let modalStack = [];
  TZ.openModal = function ({ title = "", body = "", size = "", footer = "", onMount = null, closeOnBackdrop = true } = {}) {
    const root = document.getElementById("modal-root");
    if (!root) return null;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `<section class="modal ${size}" role="dialog" aria-modal="true" aria-label="${TZ.esc(title || "对话框")}">
      <header class="modal-head"><h3>${TZ.esc(title)}</h3><button type="button" class="icon-btn modal-close" aria-label="关闭">${TZ.icon("x", 18)}</button></header>
      <div class="modal-body">${body}</div>
      ${footer ? `<footer class="modal-foot">${footer}</footer>` : ""}
    </section>`;
    const close = () => {
      backdrop.remove();
      modalStack = modalStack.filter((m) => m !== backdrop);
      document.body.classList.toggle("modal-open", modalStack.length > 0);
    };
    backdrop.addEventListener("mousedown", (e) => { if (closeOnBackdrop && e.target === backdrop) close(); });
    backdrop.querySelector(".modal-close").addEventListener("click", close);
    root.appendChild(backdrop);
    modalStack.push(backdrop);
    document.body.classList.add("modal-open");
    backdrop._close = close;
    if (onMount) onMount(backdrop, close);
    return { element: backdrop, close };
  };
  TZ.closeModal = function () {
    const top = modalStack[modalStack.length - 1];
    if (top && top._close) top._close();
  };
  TZ.confirm = function ({ title = "请确认", message = "", confirmText = "确认", cancelText = "取消", danger = false } = {}) {
    return new Promise((resolve) => {
      const m = TZ.openModal({
        title,
        body: `<p class="confirm-text">${TZ.esc(message)}</p>`,
        footer: `<button class="btn" data-m="cancel">${TZ.esc(cancelText)}</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-m="ok">${TZ.esc(confirmText)}</button>`,
        onMount(el, close) {
          el.querySelector('[data-m="cancel"]').onclick = () => { close(); resolve(false); };
          el.querySelector('[data-m="ok"]').onclick = () => { close(); resolve(true); };
          el.addEventListener("mousedown", (e) => { if (e.target === el) resolve(false); });
        },
      });
      if (!m) resolve(false);
    });
  };

  /* ----------------------------- shell ----------------------------- */
  TZ.navItems = [
    { path: "/ai", label: "AI投研", icon: "sparkles", match: ["/ai"] },
    { path: "/daily-watch", label: "每日看盘", icon: "book", match: ["/daily-watch"] },
    { path: "/screener", label: "选股", icon: "filter", match: ["/screener"] },
    { path: "/heatmap", label: "板块热度", icon: "grid", match: ["/heatmap", "/sector-heatmap"] },
    { path: "/search", label: "搜索", icon: "search", match: ["/search"] },
    { path: "/watchlist", label: "自选股", icon: "star", match: ["/watchlist"], breakBefore: true },
    { path: "/indicators", label: "指标", icon: "activity", match: ["/indicators"] },
    { path: "/research", label: "深度研究", icon: "book", match: ["/research"] },
    { path: "/strategies", label: "策略", icon: "layers", match: ["/strategies"] },
    { path: "/strategy-backtest", label: "策略回测", icon: "history", match: ["/strategy-backtest", "/backtest"] },
    { path: "/membership", label: "会员中心", icon: "crown", match: ["/membership"] },
    { path: "/about", label: "关于我", icon: "info", match: ["/about"] },
  ];
  TZ.renderTopbar = function () {
    const top = document.getElementById("topbar");
    if (!top) return;
    const { path } = TZ.parseHash();
    const user = TZ.state.user;
    const nav = TZ.navItems.map((it) => {
      const active = it.match.some((m) => path === m || path.startsWith(m + "/"));
      return `${it.breakBefore ? '<span class="nav-break" aria-hidden="true"></span>' : ""}<a class="nav-item ${active ? "active" : ""}" href="#${it.path}">${TZ.icon(it.icon, 16)}<span>${it.label}</span></a>`;
    }).join("");
    let right;
    if (user) {
      const initial = (user.display_name || user.name || user.email || "投").slice(0, 1).toUpperCase();
      const plan = user.role === "admin" ? "管理员" : (user.plan_name || TZ.planName(user.membership_plan));
      right = `<div class="account-area">
        ${user.role === "admin" ? `<a class="btn btn-sm btn-ghost admin-link" href="#/admin">${TZ.icon("shield", 14)}管理台</a>` : ""}
        <a class="plan-pill ${user.membership_plan === "pro" ? "pro" : user.membership_plan === "basic" ? "basic" : ""}" href="#/membership">${TZ.esc(plan)}</a>
        <button type="button" class="account-chip" id="account-toggle" aria-haspopup="menu" aria-expanded="false"><span class="avatar">${TZ.esc(initial)}</span><span class="account-name">${TZ.esc(user.display_name || user.name)}</span>${TZ.icon("chevronDown", 14)}</button>
        <div class="account-menu" id="account-menu" role="menu" hidden>
          <div class="account-menu-head"><strong>${TZ.esc(user.display_name || user.name)}</strong><span>${TZ.esc(user.email || "")}</span></div>
          <a href="#/account" role="menuitem">${TZ.icon("user", 15)}个人中心</a>
          <a href="#/watchlist" role="menuitem">${TZ.icon("star", 15)}我的自选</a>
          <a href="#/membership" role="menuitem">${TZ.icon("crown", 15)}会员中心</a>
          ${user.role === "admin" ? `<a href="#/admin" role="menuitem">${TZ.icon("shield", 15)}管理后台</a>` : ""}
          <button type="button" data-action="toggle-theme" role="menuitem">${TZ.icon(TZ.state.theme === "dark" ? "sun" : "moon", 15)}${TZ.state.theme === "dark" ? "切换浅色模式" : "切换夜间模式"}</button>
          <button type="button" data-action="logout" role="menuitem" class="danger">${TZ.icon("logout", 15)}退出登录</button>
        </div>
      </div>`;
    } else {
      right = `<a class="btn btn-sm btn-ghost" href="#/login">登录</a><a class="btn btn-sm btn-primary" href="#/register">注册</a>`;
    }
    top.innerHTML = `<a class="brand" href="#/ai" aria-label="投资科学首页">${TZ.brandSvg()}<span>投资科学</span></a>
      <nav class="main-nav" aria-label="主导航">${nav}</nav>
      <div class="topbar-right">
        <button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-btn" aria-label="打开导航" aria-expanded="false">${TZ.icon("menu", 21)}</button>
        ${right}
      </div>`;
    const menuBtn = document.getElementById("mobile-menu-btn");
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        const open = top.classList.toggle("menu-open");
        menuBtn.setAttribute("aria-expanded", String(open));
        menuBtn.innerHTML = TZ.icon(open ? "x" : "menu", 21);
      });
      top.querySelectorAll(".main-nav a").forEach((a) => a.addEventListener("click", () => top.classList.remove("menu-open")));
    }
    const toggle = document.getElementById("account-toggle");
    const menu = document.getElementById("account-menu");
    if (toggle && menu) {
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = menu.hidden;
        menu.hidden = !willOpen;
        toggle.setAttribute("aria-expanded", String(willOpen));
      });
      menu.addEventListener("click", () => { menu.hidden = true; toggle.setAttribute("aria-expanded", "false"); });
      document.addEventListener("click", () => { if (!menu.hidden) { menu.hidden = true; toggle.setAttribute("aria-expanded", "false"); } }, { once: true });
    }
  };
  TZ.applyTheme = function () {
    document.documentElement.dataset.theme = TZ.state.theme;
    localStorage.setItem("tz-theme", TZ.state.theme);
  };
  TZ.toggleTheme = function () {
    TZ.state.theme = TZ.state.theme === "dark" ? "light" : "dark";
    TZ.applyTheme();
    TZ.renderTopbar();
    window.dispatchEvent(new CustomEvent("tz:theme"));
  };
  document.addEventListener("click", async (e) => {
    const actionEl = e.target.closest ? e.target.closest("[data-action]") : null;
    if (!actionEl) return;
    const action = actionEl.getAttribute("data-action");
    if (action === "toggle-theme") { e.preventDefault(); TZ.toggleTheme(); }
    if (action === "logout") {
      e.preventDefault();
      try { await TZ.api("/auth/logout", { method: "POST" }); } catch (_) { /* cookie may already be gone */ }
      TZ.state.user = null;
      TZ.renderTopbar();
      TZ.toast("已退出登录", "success");
      TZ.navigate("/ai");
    }
  });
  document.addEventListener("click", (e) => {
    const closer = e.target.closest ? e.target.closest("[data-close-modal]") : null;
    if (closer && closer.closest(".modal-backdrop")) TZ.closeModal();
  });
  TZ.renderFooter = function () {
    const footer = document.getElementById("footer");
    if (!footer) return;
    footer.innerHTML = `<div><b>投资科学 · 本地克隆版</b><span class="dot">·</span>公开页面时点快照 2026-12-22<span class="dot">·</span>仅供学习与界面复刻演示</div><div>本站为独立本地演示，与目标网站无关联；不构成任何投资建议。${TZ.state.user ? "" : ' <a href="#/login" style="color:var(--blue)">登录本地账号</a>'}</div>`;
  };

  /* ----------------------------- layout helpers ----------------------------- */
  TZ.loading = function (text = "正在加载数据…") {
    return `<div class="loading-block"><span class="spinner"></span><span>${TZ.esc(text)}</span></div>`;
  };
  TZ.errorBlock = function (err, retry = "") {
    const message = typeof err === "string" ? err : TZ.errMessage(err);
    return `<div class="error-block">${TZ.icon("alert", 42)}<h3>内容加载失败</h3><p>${TZ.esc(message || "请稍后重试")}</p><button class="btn" data-retry="1">${TZ.icon("refresh", 15)}重新加载</button></div>`;
  };
  TZ.emptyBlock = function (title, desc = "", iconName = "fileText", actionHtml = "") {
    return `<div class="empty-state ${arguments[4] || ""}"><div class="empty-icon">${TZ.icon(iconName, 34)}</div><h3>${TZ.esc(title)}</h3>${desc ? `<p>${TZ.esc(desc)}</p>` : ""}${actionHtml || ""}</div>`;
  };
  TZ.pageHead = function (title, subtitle = "", actions = "") {
    return `<div class="page-heading"><div><h1>${TZ.esc(title)}</h1>${subtitle ? `<p>${TZ.esc(subtitle)}</p>` : ""}</div>${actions ? `<div class="page-heading-actions">${actions}</div>` : ""}</div>`;
  };
  TZ.bindRetry = function (root, fn) {
    const btn = root.querySelector("[data-retry]");
    if (btn) btn.addEventListener("click", fn);
  };

  /* ----------------------------- router ----------------------------- */
  TZ.register = function (pattern, handler, options = {}) {
    if (typeof pattern === "string") {
      const keys = [];
      const regex = new RegExp("^" + pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return "([^/]+)"; }) + "$");
      TZ.pages.push({ regex, keys, handler, options });
    } else {
      TZ.pages.push({ regex: pattern, keys: [], handler, options });
    }
  };
  TZ.onResize = function (fn) { TZ._resizeHandlers.push(fn); };
  TZ.addCleanup = function (fn) { if (typeof fn === "function") TZ._cleanups.push(fn); };
  window.addEventListener("resize", TZ.debounce(() => {
    for (const fn of TZ._resizeHandlers) {
      try { fn(); } catch (e) { console.warn(e); }
    }
  }, 120));
  TZ.renderRoute = async function () {
    const { path, query, raw } = TZ.parseHash();
    TZ.renderTopbar();
    TZ.renderFooter();
    for (const cleanup of TZ._cleanups) { try { cleanup(); } catch (e) { console.warn(e); } }
    TZ._cleanups = [];
    TZ._resizeHandlers = [];
    const view = document.getElementById("view");
    if (!view) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const route = TZ.pages.find((p) => p.regex.test(path));
    if (!route) {
      TZ.setTitle("页面不存在");
      view.innerHTML = `<div class="page"><div class="page-inner"><div class="card">${TZ.emptyBlock("页面不存在", "你访问的地址可能已经变更，请从导航重新进入。", "compass", '<a class="btn btn-primary mt-12" href="#/ai">返回首页</a>', "large")}</div></div></div>`;
      return;
    }
    const m = path.match(route.regex);
    const params = {};
    route.keys.forEach((key, i) => (params[key] = decodeURIComponent(m[i + 1] || "")));
    const root = document.createElement("div");
    root.className = "route-view";
    root.dataset.route = path;
    view.replaceChildren(root);
    document.body.classList.toggle("bare-route", Boolean(route.options.bare));
    const ctx = { path, query, params, raw, root, route, app: view };
    try {
      if (route.options.loading !== false) root.innerHTML = TZ.loading(route.options.loadingText || "正在加载数据…");
      const result = await route.handler(ctx);
      if (typeof result === "function") TZ.addCleanup(result);
      window.dispatchEvent(new CustomEvent("tz:route", { detail: { path, query, params } }));
    } catch (err) {
      if (err && err.name === "AbortError") return;
      console.error("Route render failed:", err);
      if (TZ._routeAbort && TZ._routeAbort === ctx) return;
      if (err && err.status === 401) {
        TZ.toast("登录状态已失效，请重新登录", "info");
        TZ.navigate("/login", { next: raw });
        return;
      }
      root.innerHTML = `<div class="page"><div class="page-inner"><div class="card">${TZ.errorBlock(err)}</div></div></div>`;
      TZ.bindRetry(root, () => TZ.renderRoute());
    }
  };
  TZ.boot = async function () {
    if (TZ.state.booted) return;
    TZ.state.booted = true;
    TZ.applyTheme();
    TZ.renderTopbar();
    TZ.renderFooter();
    await TZ.refreshSession();
    window.addEventListener("hashchange", TZ.renderRoute);
    if (!location.hash) history.replaceState(null, "", "#/ai");
    await TZ.renderRoute();
  };
})();
