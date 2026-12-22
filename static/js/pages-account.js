/* Account, authentication, membership, watchlist, admin and about pages. */
(function () {
  "use strict";
  const TZ = window.TZ;
  const icon = TZ.icon;
  const esc = TZ.esc;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const PLAN_NAMES = { free: "免费体验", basic: "普通会员", pro: "高级会员" };
  const ROLE_NAMES = { user: "普通用户", admin: "管理员" };
  const DEMO_ACCOUNTS = [
    { label: "管理员", email: "admin@touzikexue.local", password: "Admin@123456" },
    { label: "普通会员", email: "member@touzikexue.local", password: "Member@123456" },
    { label: "高级会员", email: "pro@touzikexue.local", password: "Pro@123456" },
    { label: "免费用户", email: "demo@touzikexue.local", password: "Demo@123456" },
  ];

  const planName = (key) => PLAN_NAMES[key] || key || "免费体验";
  const money = (cents) => `¥${(Number(cents || 0) / 100).toFixed(2)}`;
  const roundYuan = (cents) => Math.round(Number(cents || 0) / 100);
  const fmtDate = (v) => TZ.fmtDate(v);
  const fmtDateTime = (v) => TZ.fmtDateTime(v);
  const pctClass = (n) => Number(n) > 0 ? "up" : Number(n) < 0 ? "down" : "muted";
  const signedPct = (n) => {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
    const x = Number(n);
    return `${x > 0 ? "+" : ""}${x.toFixed(2)}%`;
  };
  const setBusy = (btn, busy, label) => {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
    btn.disabled = Boolean(busy);
    btn.innerHTML = busy ? `<span class="spinner"></span>${esc(label || "处理中…")}` : btn.dataset.label;
  };
  const cleanNext = (raw) => {
    let next = String(raw || "/ai").trim();
    if (next.startsWith("#")) next = next.slice(1);
    if (!next.startsWith("/") || next.startsWith("//")) return "/ai";
    if (/^\/(login|register)(\b|\/|\?)/.test(next)) return "/ai";
    return next;
  };
  const simpleError = (err) => `<div class="card error-block">${icon("alert", 38)}<h3>内容加载失败</h3><p>${esc(TZ.errMessage(err))}</p><button type="button" class="btn" data-reload-page="1">${icon("refresh", 14)}重新加载</button></div>`;
  const bindReload = (root) => {
    const btn = $("[data-reload-page]", root);
    if (btn) btn.addEventListener("click", () => TZ.renderRoute());
  };

  /* ------------------------------------------------------------------ */
  /*  Login / Register                                                   */
  /* ------------------------------------------------------------------ */
  function renderAuth(ctx) {
    const mode = ctx.path === "/register" ? "register" : "login";
    const next = cleanNext(ctx.query.next);
    TZ.setTitle(mode === "login" ? "登录" : "注册");
    const root = ctx.root;
    const isRegister = mode === "register";
    root.innerHTML = `<div class="auth-page">
      <div class="auth-card">
        <aside class="auth-aside">
          <div>
            <div class="auth-brand">${TZ.brandSvg()}<span>投资科学</span></div>
            <div style="margin-top:42px">
              <h2>${isRegister ? "开始建立你的<br>本地投研工作台" : "从容看盘，<br>让决策更有依据。"}</h2>
              <p>每日市场快照、板块资金、个股 K 线与 AI 投研工具，一个账号统一管理。你的自选、研报与会员记录只保存在本地工作区。</p>
            </div>
            <div class="auth-features">
              ${[["AI 投研日报与个股研究", "sparkles"], ["每日看盘 · 市场温度 · 板块热力", "activity"], ["K 线 · 指标 · 策略 · 条件选股", "chart"]].map(([t, ic]) => `<div class="auth-feature">${icon(ic, 15)}<span>${t}</span></div>`).join("")}
            </div>
          </div>
          <div class="auth-aside-foot">本地独立复刻演示 · 不接入真实支付 · 不构成投资建议</div>
        </aside>
        <main class="auth-main">
          <h1>${isRegister ? "创建本地账号" : "欢迎回来"}</h1>
          <p class="auth-sub">${isRegister ? "注册后可在本地保存自选股、生成研报，并由管理员调整会员权限。" : "登录你的本地账号，继续查看与你权限对应的投研内容。"}</p>
          <div class="auth-tabs" role="tablist">
            <a class="auth-tab ${isRegister ? "" : "active"}" href="#/login${next !== "/ai" ? `?next=${encodeURIComponent(next)}` : ""}">登录</a>
            <a class="auth-tab ${isRegister ? "active" : ""}" href="#/register${next !== "/ai" ? `?next=${encodeURIComponent(next)}` : ""}">注册</a>
          </div>
          <div class="auth-alert" id="auth-alert"></div>
          <form class="auth-form" id="auth-form" novalidate>
            ${isRegister ? `<label class="field"><span class="label">昵称</span><div class="input-icon">${icon("user", 16)}<input class="input" id="auth-name" name="display_name" autocomplete="nickname" maxlength="24" placeholder="2–24 个字符，例如：投资新手" required></div></label>` : ""}
            <label class="field"><span class="label">邮箱</span><div class="input-icon">${icon("mail", 16)}<input class="input" id="auth-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" required></div></label>
            <label class="field"><span class="label">密码</span><div class="input-icon">${icon("key", 16)}<input class="input" id="auth-password" name="password" type="password" autocomplete="${isRegister ? "new-password" : "current-password"}" maxlength="128" placeholder="${isRegister ? "8–128 位，需同时包含字母和数字" : "请输入登录密码"}" required><button class="password-toggle" type="button" aria-label="显示密码" data-toggle-password="auth-password">${icon("eye", 16)}</button></div></label>
            ${isRegister ? `<label class="field"><span class="label">确认密码</span><div class="input-icon">${icon("lock", 16)}<input class="input" id="auth-password2" type="password" autocomplete="new-password" placeholder="请再次输入密码" required></div></label>` : ""}
            <button class="btn btn-primary btn-lg btn-block" type="submit" id="auth-submit">${isRegister ? "注册并登录" : "登录"} ${icon("arrowRight", 15)}</button>
          </form>
          ${!isRegister ? `<div class="demo-login"><div class="demo-login-title">${icon("zap", 14)} 演示账号 · 点击自动填入</div><div class="demo-account-btns">${DEMO_ACCOUNTS.map((a, i) => `<button type="button" class="demo-account-btn" data-demo="${i}"><b>${a.label}</b><span>${a.email}</span></button>`).join("")}</div></div>` : ""}
          <p class="auth-alt">${isRegister ? `已有账号？<a class="text-link" href="#/login${next !== "/ai" ? `?next=${encodeURIComponent(next)}` : ""}">直接登录</a>` : `还没有账号？<a class="text-link" href="#/register${next !== "/ai" ? `?next=${encodeURIComponent(next)}` : ""}">免费注册一个</a>`}<br>登录即表示你已了解：本站行情与内容均为本地演示快照，投资有风险，决策需独立。</p>
        </main>
      </div>
    </div>`;

    const form = $("#auth-form", root);
    const alertBox = $("#auth-alert", root);
    const submit = $("#auth-submit", root);
    let busy = false;
    const showError = (msg) => {
      alertBox.innerHTML = msg ? `<div class="alert alert-danger">${icon("alert", 16)}<span>${esc(msg)}</span></div>` : "";
    };
    const toggle = (btn) => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.innerHTML = icon(reveal ? "eyeOff" : "eye", 16);
      btn.setAttribute("aria-label", reveal ? "隐藏密码" : "显示密码");
    };
    function fillDemo(i) {
      const a = DEMO_ACCOUNTS[i];
      if (!a) return;
      $("#auth-email", root).value = a.email;
      $("#auth-password", root).value = a.password;
      showError("");
      const submit = $("#auth-submit", root);
      submit.focus();
    }
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      showError("");
      const email = $("#auth-email", root).value.trim().toLowerCase();
      const password = $("#auth-password", root).value;
      const display_name = isRegister && $("#auth-name", root) ? $("#auth-name", root).value.trim() : undefined;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError("请输入有效的邮箱地址");
      if (!password) return showError("请输入密码");
      if (isRegister) {
        if (display_name.length < 2 || display_name.length > 24) return showError("昵称长度需要在 2–24 个字符之间");
        if (password.length < 8 || password.length > 128) return showError("密码长度需要在 8–128 位之间");
        if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return showError("密码需同时包含字母和数字");
        if (password !== $("#auth-password2", root).value) return showError("两次输入的密码不一致");
      }
      busy = true;
      setBusy(submit, true, isRegister ? "正在创建账号…" : "正在登录…");
      try {
        const res = await TZ.api(`/auth/${mode}`, { method: "POST", body: { email, password, ...(isRegister ? { display_name } : {}) } });
        try { await TZ.refreshSession(); } catch (_) {}
        TZ.toast(res.message || (isRegister ? "注册成功，欢迎加入" : "登录成功"), "success");
        if (location.hash.replace(/^#/, "") === next) TZ.renderRoute();
        else TZ.navigate(next);
      } catch (err) {
        showError(TZ.errMessage(err));
      } finally {
        busy = false;
        setBusy(submit, false);
      }
    });
    root.addEventListener("click", (e) => {
      const t = e.target.closest("[data-toggle-password]");
      if (t) return toggle(t);
      const demo = e.target.closest("[data-demo]");
      if (demo) fillDemo(Number(demo.dataset.demo));
    });
    const first = isRegister ? $("#auth-name", root) : $("#auth-email", root);
    if (first) first.focus();
  }

  /* ------------------------------------------------------------------ */
  /*  Membership                                                         */
  /* ------------------------------------------------------------------ */
  async function renderMembership(ctx) {
    TZ.setTitle("会员中心");
    const root = ctx.root;
    let cycle = "yearly";
    let plansData;
    try {
      plansData = await TZ.api("/membership/plans");
    } catch (err) {
      root.innerHTML = `<div class="page"><div class="page-inner">${simpleError(err)}</div></div>`;
      bindReload(root);
      return;
    }
    const cycles = plansData.billing_cycles || {};
    const plans = plansData.plans || {};
    let memberData = null;
    if (TZ.state.user) {
      try { memberData = await TZ.api("/membership/me", { noAuthRefresh: true }); } catch (_) { memberData = null; }
    }
    const currentPlan = memberData && memberData.membership ? memberData.membership.plan : (TZ.state.user && TZ.state.user.membership_plan) || "free";
    const featuresFor = (plan) => {
      const list = [];
      (plan.features || []).forEach((f) => list.push([f, true]));
      (plan.missing || []).forEach((f) => list.push([f, false]));
      return list;
    };
    const calc = (plan, cycleKey) => {
      const cyc = cycles[cycleKey] || { months: 1, discount: 1, label: cycleKey };
      const cents = Math.round(Number(plan.price_per_month || 0) * 100 * Number(cyc.months || 1) * Number(cyc.discount || 1));
      return { cents, displayYuan: roundYuan(cents), monthly: (roundYuan(cents) / Number(cyc.months || 1)).toFixed(1) };
    };

    function currentBar() {
      if (!TZ.state.user) {
        return `<div class="membership-current"><div>${icon("info", 15)} 你当前未登录。登录后可查看自己的会员状态并开通本地演示会员。</div><a class="btn btn-sm btn-primary" href="#/login?next=${encodeURIComponent("/membership")}">去登录</a></div>`;
      }
      const m = memberData && memberData.membership ? memberData.membership : (TZ.state.user.membership || {});
      const expires = m.expires_at ? `有效期至 ${fmtDate(m.expires_at)}` : "长期有效";
      return `<div class="membership-current"><div>${icon("crown", 15)} 当前会员：<b>${esc(planName(currentPlan))}</b><span class="muted" style="margin-left:8px">${esc(expires)}</span></div><div class="row gap-8"><a class="btn btn-sm" href="#/account">个人中心 / 订单</a>${TZ.state.user.role === "admin" ? `<a class="btn btn-sm" href="#/admin">管理后台</a>` : ""}</div></div>`;
    }

    function priceCard(key, plan) {
      const isPro = key === "pro";
      const rows = Object.entries(cycles).map(([ck, cyc]) => {
        const c = calc(plan, ck);
        const disc = Number(cyc.discount || 1) < 1 ? `${(Number(cyc.discount) * 10).toFixed(1)}折` : "—";
        return `<tr class="${ck === cycle ? "selected" : ""}" data-cycle="${ck}" title="点击选择该付费周期"><td>${esc(cyc.label || ck)}</td><td class="discount">${esc(disc)}</td><td>¥${c.displayYuan}</td><td class="monthly">¥${c.monthly}</td></tr>`;
      }).join("");
      const feats = featuresFor(plan).map(([f, has]) => `<li class="${has ? "" : "feature-missing"}">${icon(has ? "check" : "lock", 15)}<span>${esc(f)}</span></li>`).join("");
      const selectedCycle = cycles[cycle] || {};
      const c = calc(plan, cycle);
      const same = currentPlan === key;
      return `<article class="price-card ${isPro ? "pro" : "basic"}" data-plan="${key}">
        ${isPro ? `<span class="recommend-badge">推荐</span>` : ""}
        <div class="price-card-head"><div class="price-icon">${icon(isPro ? "crown" : "star", 19)}</div><div><h3>${esc(plan.name)}</h3><div class="muted" style="font-size:11px;margin-top:2px">${esc(plan.tagline || "")}</div></div></div>
        <div class="price-display"><span class="currency">¥</span><span class="amount">${Number(plan.price_per_month || 0)}</span><span class="per">/ 每月</span></div>
        <table class="price-table"><thead><tr><th>时长</th><th>折扣</th><th>总价</th><th>折合/月</th></tr></thead><tbody>${rows}</tbody></table>
        <ul class="price-feature-list">${feats}</ul>
        <button type="button" class="btn ${isPro ? "btn-amber" : "btn-blue"} btn-lg btn-block" data-subscribe="${key}">${icon("crown", 16)} ${same ? "续费" : (currentPlan === "pro" ? "切换至" : "本地开通")} ${esc(plan.name)} · ${esc(selectedCycle.label || cycle)} ¥${c.displayYuan}</button>
        <div class="muted" style="font-size:10.5px;text-align:center;margin-top:9px">本地演示计费 · 不会产生真实扣款</div>
      </article>`;
    }

    function paint(newCycle) {
      if (newCycle) cycle = newCycle;
      const basic = plans.basic || { name: "普通会员", price_per_month: 58, features: [], missing: [] };
      const pro = plans.pro || { name: "高级会员", price_per_month: 128, features: [], missing: [] };
      root.innerHTML = `<div class="page"><div class="page-inner membership-page">
        <section class="card membership-intro">
          <div class="kicker">会员中心</div>
          <h1>从容看盘，让生活回归生活。</h1>
          <p>这是个高效的数据提供平台。</p>
          <p>人每天高质量的决策极其有限，不应耗散在海量信息中。真正的赢家，懂得保护稀缺的决策能量。</p>
          <p>省下的大脑带宽，去陪伴家人、去享受午后、去拥抱更广阔的世界。<br>订阅会员，解锁更高效的数据处理工具，让信息获取更快速，让生活更从容。</p>
          <p>你的时间价值远超会员费，使用一次，即刻回本。</p>
        </section>
        <div class="disclaimer-box">
          <h3>免责声明</h3>
          <ul>
            <li>本平台提供的所有信息、数据及策略仅供参考，不构成任何投资建议、要约或承诺。</li>
            <li>证券市场存在风险，投资需谨慎。用户应基于自身判断做出投资决策，自行承担投资风险。</li>
            <li>过往业绩及回测数据不代表未来收益，本平台不对任何投资损失承担责任。</li>
          </ul>
        </div>
        ${currentBar()}
        <div class="membership-grid">${priceCard("basic", basic)}${priceCard("pro", pro)}</div>
        <p class="price-footnote">当前选择：<b>${esc((cycles[cycle] || {}).label || cycle)}</b> · 点击价格表中的「时长」行切换周期。<br>本页面为本地演示计费，不接入真实支付，不会产生任何扣款。会员权益仅在本机工作区生效，可在管理后台由管理员调整或续期。</p>
        <section class="card card-pad" style="margin-top:16px">
          <h3 style="margin:0 0 12px;font-size:15px">方案权益对照</h3>
          <div class="table-scroll"><table class="data-table plan-compare">
            <thead><tr><th>权益</th><th>免费体验</th><th>普通会员</th><th>高级会员</th></tr></thead>
            <tbody>
              ${[
                ["每日行情与市场快照", true, true, true],
                ["基础投研文章", true, true, true],
                ["自选股管理", true, true, true],
                ["本地生成股票研报 / AI 简报", false, true, true],
                ["投研助手问答 / 财务打分数值", false, true, true],
                ["热门概念筛选", false, false, true],
                ["策略核心指标详情", false, false, true],
                ["深度研究优选内容", false, false, true],
              ].map(([label, a, b, c]) => `<tr><td>${esc(label)}</td><td>${icon(a ? "check" : "x", 15)}</td><td>${icon(b ? "check" : "x", 15)}</td><td>${icon(c ? "check" : "x", 15)}</td></tr>`).join("")}
            </tbody>
          </table></div>
        </section>
      </div></div>`;
      bind();
    }

    function openSubscribe(planKey) {
      if (!TZ.requireLogin("/membership")) return;
      const plan = plans[planKey];
      if (!plan) return;
      const cyc = cycles[cycle] || { label: cycle, months: 1, discount: 1 };
      const c = calc(plan, cycle);
      const same = currentPlan === planKey;
      TZ.openModal({
        title: "确认本地开通会员",
        body: `<div class="premium-gate"><div class="premium-gate-icon">${icon(planKey === "pro" ? "crown" : "star", 28)}</div><h3>${esc(plan.name)} · ${esc(cyc.label)}</h3><p>${same ? "本次将为当前套餐续期。" : `本地权限将从「${esc(planName(currentPlan))}」切换为「${esc(plan.name)}」。`}</p></div>
          <div class="detail-stat-grid">
            <div class="detail-kv"><span>订单原价</span><b>${money(Number(plan.price_per_month) * 100 * Number(cyc.months || 1))}</b></div>
            <div class="detail-kv"><span>周期折扣</span><b>${Number(cyc.discount || 1) < 1 ? `${(Number(cyc.discount) * 10).toFixed(1)} 折` : "无折扣"}</b></div>
            <div class="detail-kv"><span>应付金额</span><b>${money(c.cents)}</b></div>
            <div class="detail-kv"><span>会员时长</span><b>${Number(cyc.months || 1) * 30} 天</b></div>
          </div>
          <p class="muted" style="margin:14px 0 0;font-size:12px;line-height:1.8">${icon("info", 14)} 这是本地演示计费：点击确认后立即获得对应权益，不会调用支付机构，也不会产生任何真实扣款。</p>`,
        footer: `<button type="button" class="btn" data-sub-cancel="1">再想想</button><button type="button" class="btn ${planKey === "pro" ? "btn-amber" : "btn-primary"}" data-sub-ok="1">${icon("circleCheck", 15)} 确认开通 · ${money(c.cents)}</button>`,
        onMount(el, close) {
          $("[data-sub-cancel]", el).onclick = close;
          const ok = $("[data-sub-ok]", el);
          let busy = false;
          ok.onclick = async () => {
            if (busy) return;
            busy = true;
            setBusy(ok, true, "正在开通本地权益…");
            try {
              const res = await TZ.api("/membership/subscribe", { method: "POST", body: { plan: planKey, billing_cycle: cycle } });
              close();
              TZ.toast(res.message || "本地会员已开通", "success");
              await TZ.refreshSession();
              try { memberData = await TZ.api("/membership/me", { noAuthRefresh: true }); } catch (_) {}
              paint();
            } catch (err) {
              TZ.toast(TZ.errMessage(err), "error");
              busy = false;
              setBusy(ok, false);
            }
          };
        },
      });
    }

    function bind() {
      $$("[data-cycle]", root).forEach((tr) => tr.addEventListener("click", () => paint(tr.dataset.cycle)));
      $$("[data-subscribe]", root).forEach((btn) => btn.addEventListener("click", () => openSubscribe(btn.dataset.subscribe)));
    }
    paint();
  }

  /* ------------------------------------------------------------------ */
  /*  Account profile / orders / password                                */
  /* ------------------------------------------------------------------ */
  function accountNav(active) {
    const user = TZ.state.user;
    const items = [
      ["/account", "账户概览", "user"],
      ["/watchlist", "我的自选", "star"],
      ["/membership", "会员中心", "crown"],
    ];
    if (user && user.role === "admin") items.push(["/admin", "管理后台", "shield"]);
    return `<nav class="account-nav" aria-label="个人中心导航">
      ${items.map(([href, label, ic]) => `<a class="account-nav-item ${active === href ? "active" : ""}" href="#${href}">${icon(ic, 16)}<span>${label}</span>${icon("chevronRight", 14)}</a>`).join("")}
      <a class="account-nav-item" href="#/about">${icon("info", 16)}<span>关于本站</span>${icon("chevronRight", 14)}</a>
    </nav>`;
  }

  async function renderAccount(ctx) {
    if (!TZ.requireLogin("/account")) return;
    TZ.setTitle("个人中心");
    const root = ctx.root;
    let me, mem;
    try {
      [me, mem] = await Promise.all([TZ.api("/auth/me"), TZ.api("/membership/me")]);
      TZ.state.user = { ...me.user, entitlements: me.entitlements || me.user.entitlements || [], membership: me.membership || me.user.membership };
    } catch (err) {
      root.innerHTML = `<div class="page"><div class="page-inner">${simpleError(err)}</div></div>`;
      bindReload(root);
      return;
    }
    const u = TZ.state.user;
    const m = mem.membership || u.membership || {};
    const orders = mem.orders || [];
    const initial = (u.display_name || u.name || u.email || "U").trim().slice(0, 1).toUpperCase();
    const ent = u.entitlements || [];
    root.innerHTML = `<div class="page"><div class="page-inner account-layout">
      <aside class="card account-side">
        <div class="avatar">${esc(initial)}</div>
        <h2>${esc(u.display_name || u.name || "本地用户")}</h2>
        <div class="email">${esc(u.email || "")}</div>
        <div class="account-plan-box">
          <div class="muted" style="font-size:11px">当前会员</div>
          <div style="font-weight:800;margin-top:3px;color:${m.plan === "pro" ? "#c98611" : m.plan === "basic" ? "var(--blue)" : "rgb(var(--muted))"}">${esc(planName(m.plan || "free"))}</div>
          <div class="muted" style="font-size:10.5px;margin-top:3px">${m.expires_at ? `到期：${esc(fmtDate(m.expires_at))}` : "长期有效"}</div>
        </div>
        ${accountNav("/account")}
        <div class="account-role-note muted">${icon(u.role === "admin" ? "shield" : "user", 13)} ${u.role === "admin" ? "管理员账号" : "本地注册用户"}</div>
      </aside>
      <div class="account-main">
        <section class="card card-pad">
          <h3>${icon("user", 16)} 个人资料</h3>
          <form id="profile-form" class="form-grid-2" novalidate>
            <label class="field"><span class="label">昵称</span><input class="input" id="profile-name" maxlength="24" value="${esc(u.display_name || u.name || "")}" placeholder="2–24 个字符"></label>
            <label class="field"><span class="label">登录邮箱</span><input class="input" value="${esc(u.email || "")}" readonly disabled></label>
            <div class="field field-full" style="grid-column:1/-1"><span class="label">账号身份</span><div class="row gap-8 wrap"><span class="badge">${esc(ROLE_NAMES[u.role] || u.role)}</span><span class="badge badge-blue">${esc(planName(m.plan || "free"))}</span>${u.created_at ? `<span class="muted" style="font-size:11.5px">注册于 ${esc(fmtDateTime(u.created_at))}</span>` : ""}</div></div>
            <div class="field field-full" style="grid-column:1/-1"><button class="btn btn-primary" type="submit" id="profile-save">${icon("save", 15)} 保存资料</button></div>
          </form>
        </section>
        <section class="card card-pad">
          <div class="row between wrap gap-8" style="margin-bottom:12px"><h3 style="margin:0">${icon("crown", 16)} 会员与本地订单</h3><a class="btn btn-sm ${m.plan === "pro" ? "" : "btn-blue"}" href="#/membership">${m.plan === "free" ? "开通会员" : "续费 / 更换方案"} ${icon("arrowRight", 13)}</a></div>
          <div class="detail-stat-grid" style="margin-bottom:14px">
            <div class="detail-kv"><span>当前套餐</span><b>${esc(planName(m.plan || "free"))}</b></div>
            <div class="detail-kv"><span>会员状态</span><b>${esc(m.status === "active" ? "生效中" : m.status === "expired" ? "已到期" : (m.plan === "free" ? "免费使用" : (m.status || "—")))}</b></div>
            <div class="detail-kv"><span>到期时间</span><b>${m.expires_at ? esc(fmtDateTime(m.expires_at)) : "长期有效"}</b></div>
            <div class="detail-kv"><span>可用权益</span><b>${u.role === "admin" ? "全部（管理员）" : `${ent.includes("*") ? "全部" : ent.length} 项`}</b></div>
          </div>
          <div class="muted" style="font-size:11.5px;margin-bottom:5px">本地订单记录（演示计费，无真实扣款）</div>
          <div class="order-list">${orders.length ? orders.map((o) => `<div class="order-row">
            <div><div style="font-weight:650">${esc(o.plan_name || planName(o.plan))} · ${esc(o.billing_label || o.billing_cycle)}</div><div class="muted" style="font-size:10.5px;margin-top:3px">${esc(o.order_no || `#${o.id}`)} · ${esc(fmtDateTime(o.created_at))}</div></div>
            <div class="row gap-8 wrap"><span class="badge badge-green">${o.demo || o.status === "demo_paid" ? "演示已开通" : esc(o.status || "已支付")}</span><b>${money(o.amount_cents)}</b></div>
          </div>`).join("") : `<div class="muted" style="font-size:12px;padding:12px 0">暂无订单，前往会员中心可本地开通或续费。</div>`}</div>
        </section>
        <section class="card card-pad">
          <h3>${icon("key", 16)} 修改密码</h3>
          <form id="password-form" class="form-grid-2" novalidate>
            <label class="field" style="grid-column:1/-1"><span class="label">当前密码</span><div class="input-icon">${icon("lock", 16)}<input class="input" id="pw-current" type="password" autocomplete="current-password" placeholder="请输入当前登录密码" required><button class="password-toggle" type="button" aria-label="显示密码" data-toggle-password="pw-current">${icon("eye", 16)}</button></div></label>
            <label class="field"><span class="label">新密码</span><div class="input-icon">${icon("key", 16)}<input class="input" id="pw-new" type="password" autocomplete="new-password" placeholder="至少 8 位，含字母和数字" required><button class="password-toggle" type="button" aria-label="显示密码" data-toggle-password="pw-new">${icon("eye", 16)}</button></div></label>
            <label class="field"><span class="label">确认新密码</span><div class="input-icon">${icon("key", 16)}<input class="input" id="pw-new2" type="password" autocomplete="new-password" placeholder="再次输入新密码" required></div></label>
            <div class="muted" style="grid-column:1/-1;font-size:11.5px;line-height:1.7">${icon("info", 13)} 修改成功后，其他设备上的登录会话将自动失效，当前设备仍保持登录。</div>
            <div style="grid-column:1/-1"><button class="btn" type="submit" id="pw-save">${icon("shield", 15)} 更新密码</button></div>
          </form>
        </section>
        <p class="muted" style="font-size:11px;line-height:1.8;text-align:center;margin:6px 0 0">本地工作区账号 · 数据仅用于功能演示 · 若遇到权限问题，请使用管理员账号在管理后台调整。</p>
      </div>
    </div></div>`;

    const profileForm = $("#profile-form", root);
    const pwForm = $("#password-form", root);
    root.addEventListener("click", (e) => {
      const t = e.target.closest("[data-toggle-password]");
      if (!t) return;
      const input = document.getElementById(t.dataset.togglePassword);
      if (!input) return;
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      t.innerHTML = icon(reveal ? "eyeOff" : "eye", 16);
    });
    profileForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#profile-save", root);
      const display_name = $("#profile-name", root).value.trim();
      if (display_name.length < 2 || display_name.length > 24) return TZ.toast("昵称长度需要在 2–24 个字符之间", "error");
      setBusy(btn, true, "正在保存…");
      try {
        const res = await TZ.api("/auth/profile", { method: "PATCH", body: { display_name } });
        await TZ.refreshSession();
        TZ.toast(res.message || "个人资料已保存", "success");
        renderAccount(ctx);
      } catch (err) {
        TZ.toast(TZ.errMessage(err), "error");
        setBusy(btn, false);
      }
    });
    pwForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#pw-save", root);
      const current_password = $("#pw-current", root).value;
      const new_password = $("#pw-new", root).value;
      if (!current_password) return TZ.toast("请输入当前密码", "error");
      if (new_password.length < 8 || new_password.length > 128) return TZ.toast("新密码长度需要在 8–128 位之间", "error");
      if (!/[A-Za-z]/.test(new_password) || !/\d/.test(new_password)) return TZ.toast("新密码需同时包含字母和数字", "error");
      if (new_password !== $("#pw-new2", root).value) return TZ.toast("两次输入的新密码不一致", "error");
      setBusy(btn, true, "正在更新…");
      try {
        const res = await TZ.api("/auth/change-password", { method: "POST", body: { current_password, new_password } });
        TZ.toast(res.message || "密码已更新，其他设备上的登录已失效", "success");
        pwForm.reset();
      } catch (err) {
        TZ.toast(TZ.errMessage(err), "error");
      } finally {
        setBusy(btn, false);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Watchlist                                                          */
  /* ------------------------------------------------------------------ */
  const SUGGESTIONS = [
    ["600519", "贵州茅台"], ["300750", "宁德时代"], ["688256", "寒武纪"],
    ["600036", "招商银行"], ["601088", "中国神华"], ["002594", "比亚迪"],
  ];

  function attachWatchCombo(root, ctx, onAdd) {
    const wrap = $(".stock-combo", root);
    if (!wrap) return;
    const input = $("input", wrap);
    const results = $(".combo-results", wrap);
    let timer = null, seq = 0;
    const hide = () => { results.hidden = true; results.innerHTML = ""; };
    const show = (items) => {
      if (!items.length) results.innerHTML = `<div class="combo-result"><span class="muted">未找到匹配标的</span></div>`;
      else results.innerHTML = items.slice(0, 10).map((it) => `<button type="button" class="combo-result" data-combo-symbol="${esc(it.symbol)}"><span><b>${esc(it.name || it.symbol)}</b> <small>${esc(it.symbol)}</small></span><small>${esc(it.market || "")}</small></button>`).join("");
      results.hidden = false;
    };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (!q) return hide();
      timer = setTimeout(async () => {
        const my = ++seq;
        try {
          const data = await TZ.api(`/instruments/search?q=${encodeURIComponent(q)}`);
          if (my !== seq) return;
          show(data.items || data || []);
        } catch (_) { if (my === seq) hide(); }
      }, 220);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); const first = $("[data-combo-symbol]", results); if (first) first.click(); }
      if (e.key === "Escape") hide();
    });
    results.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-combo-symbol]");
      if (!btn) return;
      hide();
      input.value = "";
      onAdd(btn.dataset.comboSymbol);
    });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) hide(); }, { signal: ctx.signal });
    ctx._cleanup = () => clearTimeout(timer);
  }

  // Context from the core router has no AbortSignal by default; keep the
  // watcher local and clean it when the route changes.
  function watchRouteCleanup(ctx, fn) {
    if (ctx && ctx.signal) ctx.signal.addEventListener("abort", fn, { once: true });
    else TZ.addCleanup(fn);
  }
  TZ.addCleanup = TZ.addCleanup || function (fn) { if (typeof fn === "function") TZ._cleanups.push(fn); };
  function addOutsideClick(wrap, ctx) {
    const handler = (e) => { if (!wrap.contains(e.target)) { const r = $(".combo-results", wrap); if (r) r.hidden = true; } };
    document.addEventListener("click", handler);
    watchRouteCleanup(ctx, () => document.removeEventListener("click", handler));
  }

  async function renderWatchlist(ctx) {
    if (!TZ.requireLogin("/watchlist")) return;
    TZ.setTitle("我的自选");
    const root = ctx.root;
    let busy = false;
    async function load() {
      let data;
      try { data = await TZ.api("/watchlist"); }
      catch (err) {
        root.innerHTML = `<div class="page"><div class="page-inner">${simpleError(err)}</div></div>`;
        bindReload(root);
        return;
      }
      const items = data.items || [];
      TZ.setTitle("我的自选");
      root.innerHTML = `<div class="page"><div class="page-inner">
        <div class="page-heading"><h1>我的自选</h1><p>关注值得持续跟踪的公司，行情快照会随本地数据一起更新。${items.length ? `共 ${items.length} 只标的` : ""}</p></div>
        <div class="card watchlist-toolbar">
          <div class="stock-combo">${icon("search", 15)}<input type="search" autocomplete="off" placeholder="输入代码或名称，添加到自选…" aria-label="搜索股票并添加自选"><div class="combo-results" hidden></div></div>
          <span class="muted" style="font-size:11.5px">${icon("info", 13)} 最多可添加 50 只股票</span>
          <a class="btn btn-sm" href="#/screener/strategy-renko">${icon("filter", 14)} 去策略选股</a>
        </div>
        ${items.length ? `<div class="card watchlist-card table-scroll"><table class="data-table watchlist-table">
          <thead><tr><th>股票</th><th>最新价</th><th>涨跌幅</th><th>所属行业</th><th>近 21 日走势</th><th>加入日期</th><th style="text-align:right">操作</th></tr></thead>
          <tbody>${items.map((it) => `<tr>
            <td><div class="watch-stock-cell"><span class="watch-star">${icon("star", 16)}</span><div><a class="stock-link" href="#/kline/${esc(it.symbol)}">${esc(it.name || it.symbol)}</a><div class="muted" style="font-size:10.5px;margin-top:2px">${esc(it.symbol)}</div></div></div></td>
            <td>${it.has_data && it.close != null ? `<b>${Number(it.close).toFixed(2)}</b>` : "—"}</td>
            <td class="${pctClass(it.change_pct)}">${it.has_data ? signedPct(it.change_pct) : "—"}</td>
            <td>${esc(it.industry || "—")}</td>
            <td>${it.spark && it.spark.length > 1 ? `<canvas class="watch-spark" data-watch-spark="${esc(it.symbol)}"></canvas>` : `<span class="muted" style="font-size:11px">暂无走势</span>`}</td>
            <td>${esc(fmtDate(it.added_at))}</td>
            <td><div class="watch-actions"><a class="btn btn-sm" href="#/kline/${esc(it.symbol)}">K 线</a><a class="btn btn-sm" href="#/ai/stock-research/${esc(it.symbol)}">研报</a><button type="button" class="btn btn-sm btn-ghost" data-watch-remove="${esc(it.symbol)}" title="移出自选">${icon("trash", 14)} 移除</button></div></td>
          </tr>`).join("")}</tbody>
        </table></div>` : `<div class="card">${TZ.emptyBlock("还没有自选股", "从下方热门标的开始，或在上方搜索框中输入股票代码 / 名称。", "star", "", "large")}</div>`}
        <div class="watch-suggestions">
          <span class="muted" style="font-size:11.5px">快速添加：</span>
          ${SUGGESTIONS.filter(([s]) => !items.some((it) => it.symbol === s)).map(([s, n]) => `<button type="button" class="suggest-stock" data-watch-add="${s}">${icon("plus", 13)} ${esc(n)} <span class="muted">${s}</span></button>`).join("") || `<span class="muted" style="font-size:11.5px">推荐标的均已在自选中</span>`}
        </div>
        <p class="muted" style="font-size:11px;line-height:1.8;text-align:center;margin-top:16px">自选股只属于当前本地账号。行情来自本地公开快照，仅用于界面演示，不构成任何投资建议。</p>
      </div></div>`;
      $$("[data-watch-spark]", root).forEach((cv) => {
        const it = items.find((x) => x.symbol === cv.dataset.watchSpark);
        if (it && window.TZCharts && it.spark && it.spark.length > 1) window.TZCharts.drawSparkline(cv, it.spark, { height: 34, color: "#2563eb", baseline: false, padTop: 3, padBottom: 3, padX: 2, fill: false, lineWidth: 1.45 });
      });
      bindCombo(items);
    }
    async function addSymbol(symbol) {
      if (busy) return;
      busy = true;
      try {
        const res = await TZ.api("/watchlist", { method: "POST", body: { symbol } });
        TZ.toast(res.exists ? `${res.name || symbol} 已在自选中` : `已添加 ${res.name || symbol} 到自选`, res.exists ? "info" : "success");
        await load();
      } catch (err) { TZ.toast(TZ.errMessage(err), "error"); }
      finally { busy = false; }
    }
    async function removeSymbol(symbol) {
      if (busy) return;
      const ok = await TZ.confirm({ title: "移出自选", message: `确定要将 ${symbol} 从自选中移除吗？`, confirmText: "移出自选", danger: true });
      if (!ok) return;
      busy = true;
      try {
        await TZ.api(`/watchlist/${encodeURIComponent(symbol)}`, { method: "DELETE" });
        TZ.toast(`已移除 ${symbol}`, "success");
        await load();
      } catch (err) { TZ.toast(TZ.errMessage(err), "error"); }
      finally { busy = false; }
    }
    function bindCombo(items) {
      const wrap = $(".stock-combo", root);
      if (!wrap) return;
      const input = $("input", wrap), results = $(".combo-results", wrap);
      let timer = null, seq = 0;
      const hide = () => { results.hidden = true; results.innerHTML = ""; };
      input.addEventListener("input", () => {
        clearTimeout(timer); const q = input.value.trim();
        if (!q) return hide();
        timer = setTimeout(async () => {
          const my = ++seq;
          try {
            const data = await TZ.api(`/instruments/search?q=${encodeURIComponent(q)}`);
            if (my !== seq) return;
            const list = data.items || data || [];
            results.innerHTML = list.length ? list.slice(0, 10).map((it) => `<button type="button" class="combo-result" data-watch-combo="${esc(it.symbol)}"><span><b>${esc(it.name || it.symbol)}</b> <small>${esc(it.symbol)}</small></span><small>${esc(it.market || "")}</small></button>`).join("") : `<div class="combo-result"><span class="muted">未找到匹配标的</span></div>`;
            results.hidden = false;
          } catch (_) { if (my === seq) hide(); }
        }, 220);
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Escape") hide();
        if (e.key === "Enter") { e.preventDefault(); const first = $("[data-watch-combo]", results); if (first) first.click(); }
      });
      results.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-watch-combo]");
        if (!btn) return;
        hide(); input.value = ""; addSymbol(btn.dataset.watchCombo);
      });
      addOutsideClick(wrap, ctx);
      watchRouteCleanup(ctx, () => clearTimeout(timer));
    }
    root.addEventListener("click", (e) => {
      const add = e.target.closest("[data-watch-add]");
      if (add) { addSymbol(add.dataset.watchAdd); return; }
      const rem = e.target.closest("[data-watch-remove]");
      if (rem) { removeSymbol(rem.dataset.watchRemove); return; }
    });
    await load();
  }

  /* ------------------------------------------------------------------ */
  /*  Admin                                                              */
  /* ------------------------------------------------------------------ */
  async function renderAdmin(ctx) {
    if (!TZ.requireLogin("/admin")) return;
    TZ.setTitle("管理后台");
    const root = ctx.root;
    if (!TZ.state.user || TZ.state.user.role !== "admin") {
      root.innerHTML = `<div class="page"><div class="page-inner"><div class="card">${TZ.emptyBlock("需要管理员权限", "当前账号不是管理员。请切换到管理员演示账号，或由其他管理员为你开启权限。", "shield", `<a class="btn btn-primary" href="#/login?next=${encodeURIComponent("/admin")}">切换管理员账号</a>`, "large")}</div></div></div>`;
      return;
    }
    const state = { tab: "users", q: "", data: null, audit: null, loading: false };
    root.innerHTML = `<div class="page"><div class="page-inner admin-wrap">
      <div class="page-heading"><h1>管理后台</h1><p>本地权限管理中心：调整用户角色、会员套餐与有效期，并查看关键操作审计。</p></div>
      <div class="admin-stats" id="admin-stats"></div>
      <div class="card">
        <div class="card-pad" style="padding-bottom:10px">
          <div class="admin-toolbar">
            <div class="tabs" role="tablist">
              <button type="button" class="tab-btn active" data-admin-tab="users">${icon("users", 14)} 用户与权限</button>
              <button type="button" class="tab-btn" data-admin-tab="audit">${icon("history", 14)} 操作审计</button>
            </div>
            <div class="row gap-8 wrap admin-controls" style="flex:1;justify-content:flex-end">
              <div class="input-icon admin-search" id="admin-search-wrap" style="flex:1 1 220px;max-width:360px">${icon("search", 15)}<input class="input" id="admin-search" type="search" placeholder="搜索邮箱、昵称或用户 ID…" autocomplete="off"></div>
              <button type="button" class="btn" data-admin-refresh="1">${icon("refresh", 14)} 刷新</button>
            </div>
          </div>
          <div class="muted" id="admin-hint" style="font-size:11.5px;line-height:1.7;margin-top:8px">${icon("info", 13)} 修改立即生效。调整会员套餐时，新套餐默认开通 30 天；原有套餐续期请使用「续期」按钮。管理员不能移除自己的管理员身份或停用自己的账号。</div>
        </div>
        <div id="admin-body"></div>
      </div>
      <p class="muted" style="font-size:11px;text-align:center;margin-top:14px">所有操作都会写入本地 SQLite 审计日志。演示环境，请勿用于真实生产账号。</p>
    </div></div>`;
    const statsEl = $("#admin-stats", root), body = $("#admin-body", root), hint = $("#admin-hint", root), searchWrap = $("#admin-search-wrap", root), search = $("#admin-search", root);
    const loadingRow = () => { body.innerHTML = `<div class="loading-block"><span class="spinner"></span><span>正在读取本地数据…</span></div>`; };
    function paintStats() {
      const s = (state.data && state.data.summary) || {};
      statsEl.innerHTML = [
        ["注册用户", s.total ?? "—", "users", "var(--blue)"],
        ["启用中的账号", s.active ?? "—", "circleCheck", "rgb(var(--down-rgb))"],
        ["付费会员", s.paid ?? "—", "crown", "#d18d17"],
        ["管理员", s.admins ?? "—", "shield", "#7c3aed"],
      ].map(([label, val, ic, color]) => `<div class="card admin-stat"><div class="row between"><div><div class="label">${label}</div><div class="value">${val}</div></div><span style="color:${color};opacity:.85">${icon(ic, 25)}</span></div></div>`).join("");
    }
    function auditDetail(a) {
      let detail = "";
      if (a.detail) {
        try { detail = typeof a.detail === "string" ? a.detail : JSON.stringify(a.detail); } catch (_) { detail = String(a.detail); }
      }
      return detail;
    }
    function paintUsers() {
      const users = (state.data && state.data.users) || [];
      if (!users.length) { body.innerHTML = `<div class="empty-state" style="padding:44px 20px"><div class="empty-icon">${icon("search", 30)}</div><h3>${state.q ? "没有匹配的用户" : "暂无用户"}</h3><p>${state.q ? "换一个关键词再试试。" : "注册新账号后会显示在这里。"}</p></div>`; return; }
      const plans = ["free", "basic", "pro"];
      const rows = users.map((u) => {
        const self = TZ.state.user && u.id === TZ.state.user.id;
        const m = u.membership || {};
        const exp = m.expires_at || u.membership_expires_at || "";
        const plan = u.membership_plan || m.plan || "free";
        return `<tr data-user-row="${u.id}">
          <td><div class="admin-user-cell"><input class="input" name="display_name" value="${esc(u.display_name || u.name || "")}" maxlength="24" aria-label="昵称" style="width:112px;height:29px;min-height:29px;padding:3px 7px;font-size:11.5px;margin-bottom:4px"><div class="admin-user-email">${esc(u.email || "")} · ID ${u.id}${self ? ' <span class="badge badge-blue">当前账号</span>' : ""}</div></div></td>
          <td><div class="admin-user-form"><select class="select" name="role" aria-label="角色">${Object.entries(ROLE_NAMES).map(([k, v]) => `<option value="${k}" ${k === u.role ? "selected" : ""}>${v}</option>`).join("")}</select></div><div class="muted" style="font-size:10.5px;margin-top:4px">最近登录：${u.last_login_at ? esc(fmtDateTime(u.last_login_at)) : "从未"}</div></td>
          <td><div class="admin-user-form"><select class="select" name="plan" aria-label="会员套餐">${plans.map((k) => `<option value="${k}" ${k === plan ? "selected" : ""}>${esc(planName(k))}</option>`).join("")}</select><input class="input" name="days" type="number" min="1" max="3650" value="30" aria-label="开通天数（1-3650）" title="新套餐有效天数，1–3650 天"><span class="muted" style="font-size:10.5px">天</span></div><div class="muted" style="font-size:10.5px;margin-top:4px">当前：${esc(planName(plan))}${exp ? ` · 到期 ${esc(fmtDate(exp))}` : plan === "free" ? "" : " · 长期"}</div></td>
          <td><div class="admin-user-form"><select class="select" name="active" aria-label="账号状态"><option value="1" ${u.is_active ? "selected" : ""}>启用</option><option value="0" ${!u.is_active ? "selected" : ""}>停用</option></select><button type="button" class="btn btn-primary" data-save-user="${u.id}">${icon("save", 13)} 保存</button>${plan !== "free" ? `<button type="button" class="btn" data-renew-user="${u.id}" title="按上方天数延长当前套餐">${icon("clock", 13)} 续期</button>` : ""}</div>${!u.is_active ? `<div class="muted" style="font-size:10.5px;margin-top:4px;color:#c98611">账号已停用，现有登录会话已失效</div>` : ""}</td>
        </tr>`;
      }).join("");
      body.innerHTML = `<div class="table-scroll"><table class="data-table admin-table"><thead><tr><th>用户</th><th>角色</th><th>会员套餐与有效期</th><th>账号状态与操作</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="card-pad muted" style="font-size:11.5px;padding-top:10px;padding-bottom:12px">共 ${users.length} 位用户${state.q ? `（搜索：${esc(state.q)}）` : ""} · 付费会员 ${state.data.summary ? state.data.summary.paid : "—"} 位 · 免费用户 ${state.data.summary ? state.data.summary.free : "—"} 位</div>`;
    }
    function paintAudit() {
      const items = (state.audit && state.audit.items) || [];
      if (!items.length) { body.innerHTML = `<div class="empty-state" style="padding:44px 20px"><div class="empty-icon">${icon("history", 30)}</div><h3>暂无审计记录</h3><p>登录、会员开通和管理操作会记录在这里。</p></div>`; return; }
      const labelMap = { "auth.register": "注册账号", "auth.login": "登录", "auth.logout": "退出登录", "auth.profile.update": "更新资料", "auth.password.change": "修改密码", "membership.subscribe": "开通会员", "research.generate": "生成研报", "admin.user.update": "调整用户权限" };
      body.innerHTML = `<div class="audit-list"><div class="audit-item" style="background:rgb(var(--surface-muted));font-weight:650;color:rgb(var(--text-soft))"><span>时间</span><span>操作人</span><span>动作</span><span>对象与详情</span></div>${items.map((a) => `<div class="audit-item"><span class="audit-time">${esc(fmtDateTime(a.created_at))}</span><span>${esc(a.actor_email || "系统 / 匿名")}</span><span><span class="badge">${esc(labelMap[a.action] || a.action)}</span><div class="muted" style="font-size:10px;margin-top:2px">${esc(a.action)}</div></span><span class="audit-detail">${a.target ? `<b>${esc(a.target)}</b>` : ""}${a.detail ? `<div style="margin-top:3px">${esc(auditDetail(a))}</div>` : ""}</span></div>`).join("")}</div>`;
    }
    async function load() {
      if (state.loading) return;
      state.loading = true;
      loadingRow();
      try {
        if (state.tab === "users") {
          const q = state.q.trim();
          state.data = await TZ.api(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`);
          paintStats();
          if (state.tab === "users") paintUsers();
        } else {
          state.audit = await TZ.api("/admin/audit?limit=100");
          paintStats();
          if (state.tab === "audit") paintAudit();
        }
      } catch (err) {
        body.innerHTML = simpleError(err);
        bindReload(body);
        if (err && err.status === 403) TZ.toast("需要管理员权限", "error");
      } finally { state.loading = false; }
    }
    function setTab(tab) {
      state.tab = tab;
      $$("[data-admin-tab]", root).forEach((b) => b.classList.toggle("active", b.dataset.adminTab === tab));
      searchWrap.style.visibility = tab === "users" ? "visible" : "hidden";
      hint.innerHTML = tab === "users"
        ? `${icon("info", 13)} 修改立即生效。调整会员套餐时，新套餐默认开通 30 天；原有套餐续期请使用「续期」按钮。管理员不能移除自己的管理员身份或停用自己的账号。`
        : `${icon("info", 13)} 以下展示最近 100 条本地操作审计，包含登录、自研报生成、会员开通与权限调整。`;
      load();
    }
    function openRenew(u) {
      if (!u || !u.membership_plan || u.membership_plan === "free") return;
      TZ.openModal({
        title: `为 ${u.display_name || u.email} 续期`,
        body: `<div class="premium-gate"><div class="premium-gate-icon">${icon("clock", 28)}</div><h3>${esc(planName(u.membership_plan))}</h3><p>${esc(u.email)} · 当前到期时间：${u.membership && u.membership.expires_at ? esc(fmtDateTime(u.membership.expires_at)) : "长期有效"}</p></div>
          <label class="field"><span class="label">延长天数（1–3650）</span><input class="input" id="renew-days" type="number" min="1" max="3650" value="30"></label>
          <p class="muted" style="font-size:12px;margin:12px 0 0;line-height:1.8">${icon("info", 14)} 若原套餐已过期，将从当前时间重新起算；若仍生效，则在原到期时间基础上顺延。</p>`,
        footer: `<button type="button" class="btn" data-renew-cancel="1">取消</button><button type="button" class="btn btn-primary" data-renew-ok="1">${icon("circleCheck", 15)} 确认续期</button>`,
        onMount(el, close) {
          $("[data-renew-cancel]", el).onclick = close;
          const ok = $("[data-renew-ok]", el);
          let busy = false;
          ok.onclick = async () => {
            if (busy) return;
            const days = Number($("#renew-days", el).value);
            if (!Number.isInteger(days) || days < 1 || days > 3650) return TZ.toast("请输入 1–3650 之间的整数天数", "error");
            busy = true; setBusy(ok, true, "正在续期…");
            try {
              const res = await TZ.api(`/admin/users/${u.id}`, { method: "PATCH", body: { membership_plan: u.membership_plan, membership_days: days } });
              close();
              TZ.toast(res.message || "会员期限已更新", "success");
              if (u.id === TZ.state.user.id) await TZ.refreshSession();
              await load();
            } catch (err) { TZ.toast(TZ.errMessage(err), "error"); busy = false; setBusy(ok, false); }
          };
        },
      });
    }
    async function saveUser(uid, btn) {
      const row = $(`[data-user-row="${uid}"]`, body);
      const u = state.data.users.find((x) => String(x.id) === String(uid));
      if (!row || !u) return;
      const role = $('[name="role"]', row).value;
      const plan = $('[name="plan"]', row).value;
      const active = $('[name="active"]', row).value === "1";
      const days = Number($('[name="days"]', row).value);
      const display_name = $('[name="display_name"]', row).value.trim();
      const payload = {};
      if (role !== u.role) payload.role = role;
      if (active !== Boolean(u.is_active)) payload.is_active = active;
      if (display_name !== (u.display_name || u.name || "")) {
        if (display_name.length < 2 || display_name.length > 24) return TZ.toast("昵称长度需要在 2–24 个字符之间", "error");
        payload.display_name = display_name;
      }
      if (plan !== (u.membership_plan || "free")) {
        payload.membership_plan = plan;
        if (plan !== "free") {
          if (!Number.isInteger(days) || days < 1 || days > 3650) return TZ.toast("请输入 1–3650 之间的整数天数", "error");
          payload.membership_days = days;
        }
      }
      if (!Object.keys(payload).length) return TZ.toast("没有检测到需要保存的改动", "info");
      setBusy(btn, true, "保存中…");
      try {
        const res = await TZ.api(`/admin/users/${uid}`, { method: "PATCH", body: payload });
        TZ.toast(res.message || "用户权限已更新", "success");
        if (Number(uid) === TZ.state.user.id) await TZ.refreshSession();
        await load();
      } catch (err) {
        TZ.toast(TZ.errMessage(err), "error");
        setBusy(btn, false);
      }
    }
    root.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-admin-tab]");
      if (tab) { setTab(tab.dataset.adminTab); return; }
      if (e.target.closest("[data-admin-refresh]")) { load(); return; }
      const save = e.target.closest("[data-save-user]");
      if (save) { saveUser(save.dataset.saveUser, save); return; }
      const renew = e.target.closest("[data-renew-user]");
      if (renew) {
        const u = (state.data && state.data.users || []).find((x) => String(x.id) === renew.dataset.renewUser);
        openRenew(u); return;
      }
    });
    let searchTimer = null;
    search.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { state.q = search.value.trim(); if (state.tab === "users") load(); }, 320);
    });
    search.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); state.q = search.value.trim(); if (state.tab === "users") load(); }
    });
    watchRouteCleanup(ctx, () => clearTimeout(searchTimer));
    await load();
  }

  /* ------------------------------------------------------------------ */
  /*  About                                                              */
  /* ------------------------------------------------------------------ */
  function renderAbout(ctx) {
    TZ.setTitle("关于我们");
    const snap = (TZ.state.meta && TZ.state.meta.data_as_of) || "2026-12-22";
    ctx.root.innerHTML = `<div class="page"><div class="page-inner" style="max-width:1100px;margin:0 auto">
      <section class="about-hero">
        <div class="brand">${TZ.brandSvg()}<span>投资科学</span></div>
        <h1>用更清晰的数据，做更从容的投资研究。</h1>
        <p>这里是「投资科学」公开页面的本地独立复刻实现。我们从公开可访问的页面与接口出发，还原了配色、导航、信息密度和主要工作流，同时把登录、会员、订单、权限、自选与研究生成全部搬到本地，方便在任何机器上离线演示和二次开发。</p>
      </section>
      <div class="about-feature-grid">
        <section class="card about-feature"><div class="feature-icon">${icon("activity", 19)}</div><h3>每日看盘</h3><p>市场温度、核心指数、分时走势、涨跌分布与板块热力，一屏掌握当日市场结构。</p></section>
        <section class="card about-feature"><div class="feature-icon">${icon("sparkles", 19)}</div><h3>AI 投研</h3><p>每日午盘分析、股票研究报告、投研助手、重磅事件与产业链线索，让研究更有条理。</p></section>
        <section class="card about-feature"><div class="feature-icon">${icon("sliders", 19)}</div><h3>策略与选股</h3><p>九大策略选股、ETF 策略卡片、回测摘要、K 线工作台与 11 个市场指标，支持交互探索。</p></section>
      </div>
      <div class="about-info-grid">
        <section class="card about-info"><h3>${icon("database", 16)} 数据与接口</h3>
          <div class="kv-row"><span class="kv-key">数据快照</span><span class="kv-val">${esc(snap)} · 全部来自公开页面快照，缓存在本机</span></div>
          <div class="kv-row"><span class="kv-key">行情内容</span><span class="kv-val">指数、板块、个股 K 线、涨停与涨跌分布</span></div>
          <div class="kv-row"><span class="kv-key">本地数据</span><span class="kv-val">SQLite：用户、会话、自选、订单、研报、审计</span></div>
          <div class="kv-row"><span class="kv-key">外部依赖</span><span class="kv-val">无 · Python 标准库 + 原生 JavaScript / Canvas</span></div>
          <p class="muted" style="margin-top:12px;font-size:11.5px">提供的接口只是本地复刻服务，不代表原站接口或数据的实时性、准确性与完整性。</p>
        </section>
        <section class="card about-info"><h3>${icon("shield", 16)} 本地权限与演示边界</h3>
          <ul>
            <li><b>账号隔离：</b>注册、登录、HttpOnly 会话 Cookie、CSRF 同源与输入校验均在本地实现。</li>
            <li><b>会员体系：</b>免费 / 普通会员 / 高级会员三档，按周期计费仅用于本地演示，不接入真实支付，不产生扣款。</li>
            <li><b>管理员：</b>可调整套餐、有效期、角色和账号状态；所有敏感操作写入审计日志。</li>
            <li><b>研究内容：</b>股票研报与本地 AI 回复是演示数据生成器，不代表真实 AI 模型观点。</li>
          </ul>
        </section>
        <section class="card about-info"><h3>${icon("info", 16)} 风险与版权声明</h3>
          <p>本站为技术学习用途的独立复刻演示，与原网站不存在隶属、代理或合作关系。原网站的名称、页面设计及相关素材的权利归其权利人所有；如用于公开或商业用途，请先取得相应授权。</p>
          <p>站内所有行情、指标、策略、研报与 AI 回复仅供参考与界面演示，不构成任何投资建议或收益承诺。市场有风险，投资需谨慎，据此操作风险自担。</p>
        </section>
        <section class="card about-info"><h3>${icon("zap", 16)} 快速入口</h3>
          <div class="row gap-8 wrap" style="margin:2px 0 12px">
            <a class="btn btn-sm btn-primary" href="#/ai">${icon("sparkles", 14)} AI 投研</a>
            <a class="btn btn-sm" href="#/daily-watch">${icon("book", 14)} 每日看盘</a>
            <a class="btn btn-sm" href="#/sector-heatmap">${icon("grid", 14)} 板块热度</a>
            <a class="btn btn-sm" href="#/kline/600519">${icon("chart", 14)} K 线</a>
            <a class="btn btn-sm" href="#/membership">${icon("crown", 14)} 会员中心</a>
          </div>
          <div class="kv-row"><span class="kv-key">本地服务</span><span class="kv-val">http://127.0.0.1:8765</span></div>
          <div class="kv-row"><span class="kv-key">管理员演示</span><span class="kv-val">admin@touzikexue.local / Admin@123456</span></div>
          <div class="kv-row"><span class="kv-key">其他演示账号</span><span class="kv-val">登录页可一键填入管理员、普通会员、高级会员与免费用户</span></div>
        </section>
      </div>
    </div></div>`;
  }

  TZ.register("/login", renderAuth, { loading: false });
  TZ.register("/register", renderAuth, { loading: false });
  TZ.register("/membership", renderMembership);
  TZ.register("/account", renderAccount);
  TZ.register("/watchlist", renderWatchlist);
  TZ.register("/admin", renderAdmin);
  TZ.register("/about", renderAbout, { loading: false });
})();
