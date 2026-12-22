# 策略跟踪与策略回测：公开前端 JS 逆向证据报告

> 范围：只读 `_research/` 下的公开 minified JS；未运行或改动被分析站点，未访问用户私有数据。格式化副本位于 `_research/tmp/formatted/`，下文行号均指该副本（仅插入换行/缩进），并保留原始字符串/短变量名便于检索。hash chunk 文件名是稳定身份，minified 短变量名仅用于定位。
>
> **证据边界**：API“返回字段”是前端实际消费的契约，不是服务端实现证明；前端没有校验/计算的地方明确归为“服务端提供”。客户端能重算的指标给出公式；无法还原的数据/算法在 §9 标明。

## 0. Chunk 清单

| Chunk | 格式化行数 | 作用与关键定位 |
|---|---:|---|
| `index-FLtMS7gM.js` | 917 | 公共 fetch、策略 API 包装、初始预取 cache；`de` 773–797、`He/Fe/Ge/ue/Qe` |
| `main-Bxc8lpVn.js` | 6076 | 路由 manifest/runtime、策略 Provider、通用行情 API；1858、5301–5379、5558–5563、2719–2824 |
| `StrategiesPage-CG1gqzwH.js` | 502 | 策略列表/卡片/分组；`K` 332–344、`O` 219–331、`B` 430–463 |
| `StrategyDetails-BYJaCu7Y.js` | 2395 | 策略详情图表/指标/交易/年度表现/规则；`os` 1705、`Ca` 1918、`ra` 2095 |
| `StrategyBacktestListPage-VYOLBuho.js` | 316 | 共用列表 `B` 95、公共包装 `L` 305 |
| `StrategyBacktestDetailPage-C60EbVpZ.js` | 1711 | 净值图 `it` 135、盈亏图 `xt` 671、桌面表 `dt` 521、主组件 `pt` 1197、公共包装 `Ft` 1697 |
| `StrategyBacktestKLinePage-KJw9fdiJ.js` | 577 | 回测 K 线页 `_t` 182、交易条目 `pt` 91、公共包装 `Jt` 567 |
| `strategyBacktest-BobZ0Cn8.js` | 40 | 私有 `/api/backtest` 与公共 `/api/strategy-backtest` 接口；导出 38–39 |
| `backtest-Cc-l_Otq.js` | 33 | `export { n as f }`：卖出原因中文化 |
| `KLineChartPane-altM9cv9.js` / `KLineFrequencySelector-CAPbdi9S.js` | 7084 / 113172 | 回测 K 线页复用的通用行情 pane/频率控件；只追到 props 边界 |

## 1. React 路由、参数与页面装配

### 1.1 公开路由（manifest 为准）

`main-Bxc8lpVn.js:1858` 的 JSON manifest（解析为 `yt`）包含：

| path | page | access | title | indexable |
|---|---|---|---|---|
| `/strategies/:strategyId` | `StrategyTrackingDetailPage` | `public` | `策略详情` | `false` |
| `/strategies/:strategyId/trades` | `StrategyTrackingTradesPage` | `public` | `交易记录` | `false` |
| `/strategy-backtest` | `StrategyBacktestListPage` | `public` | `策略回测` | `true` |
| `/strategy-backtest/:runId` | `StrategyBacktestDetailPage` | `public` | `策略回测` | `true` |
| `/strategy-backtest/:runId/kline/:symbol` | `StrategyBacktestKLinePage` | `public` | `策略回测` | `true` |
| `/kline`、`/kline/:symbol` | `KLinePage` | `public` | `K线` / `股票行情与AI简报` | `false` |

manifest **没有**公开 `/backtest...` 路由；`/api/backtest/...` 是组件默认私有模式，公开页使用的是 `/api/strategy-backtest/...`。`/screener/:strategy`、`/screener/kline` 等选股路由不在本文范围。

`main:5301–5305` 懒加载：
```js
uo = lazy(impl StrategiesPage then .g);   // 实际默认列表壳
ho = lazy(import StrategyDetails);        // default DetailView
po = lazy(import StrategyDetails then .StrategyTradesPage);
```
`main:5355–5379` 外层组装：`mo=<Wt><uo/></Wt>`；`fo/xo` 用 `useParams().strategyId`，分别 `<Wt strategyId><ho/></Wt>` / `<Wt><po/></Wt>`；`main:5558–5563` 将页面名映射到 `mo/fo/xo/Oo/$o/Do`。策略路由参数不在叶子组件中再取，而由 Provider 传入；交易独立页同用这个 Provider。
回测详情用 `Ue()`（useParams）取 `runId`（`pt` 1206）；K 线用 `Ye()` 同时取 `runId,symbol`（188–191）。

### 1.2 移动/桌面布局

`main:4621` `Gi`：普通页取 `(max-width:767px)`；但 `const c=/^\/strategies\/[^/]+\/?$/.test(pathname)` 命中时用其 `a`（外层 phone 值），即仅**策略详情单页**被强制该布局；策略交易独立页、策略列表、回测详情不命中。页面内部亦有 `md:`/`bt(Jt)` 响应式分支。回测列表是移动卡片/`md:`以上表格；回测详情同路由分别渲染移动/桌面 DOM。

## 2. 请求层、凭据与缓存

`index:773–797` `de`：GET 经 `ce` 做一次 `TypeError` 重试，其他方法直接发；默认 `credentials` 为 `"same-origin"`，headers `Accept:"application/json"` + 默认 headers + 调用方 headers；`!ok` 时解析错误并 throw；成功 `j(response)`（直接 JSON）。策略专用配置（`index` 内 `ue`）：
```js
{ signal: e, credentials: "omit", headers: { Authorization: "" } }
```
- `He(signal)` → `de("/api/strategies/cards", ue(signal))`。
- `Fe(id,signal,quote_symbol?)`：
  ```js
  const o = new URLSearchParams({ view: "page" });
  if (quote_symbol) o.set("quote_symbol", quote_symbol);
  return de(`/api/strategies/cards/${encodeURIComponent(id)}?${o}`, ue(signal));
  ```
- `Ge(id,signal)` → `id ? Fe(id,signal).then(r=>({detail:r})) : He(signal)`。列表原始对象含 `cards`；详情原始对象再包一层 `{detail}`，供 Provider/列表共用（`StrategiesPage:456–461`）。
- main 初始对 `/^\/strategies(?:\/([^/]+)(?:\/trades)?)?\/?$/i` 预取详情并缓存；Provider 同 id 优先 cache，否则请求。缓存取用/失效细节只在初始化阶段，不影响接口契约。

回测请求复用 `de`（`strategyBacktest:1–3 import {g as n}`），未传策略 `ue` → 默认 `same-origin`，Authorization 不清空。`strategyBacktest` 全量：

| 导出别名→函数 | 私有（默认） | 公共（页面） |
|---|---|---|
| `g`→`s` / `a`→`k` | `GET /api/backtest/runs` | `GET /api/strategy-backtest/runs` |
| `c` / `k`→`y` | `GET /api/backtest/runs/{id}` | `GET /api/strategy-backtest/runs/{id}` |
| `d`→`r` / `j`→`g` | `.../runs/{id}/trades` | 公共 base 下同路径 |
| `e`→`o` / `i`→`p` | `.../runs/{id}/daily` | 公共 base 下同路径 |
| `f`→`u` / `h`→`d` | `.../runs/{id}/benchmark` | 公共 base 下同路径 |
| `b`→`i` | `GET /api/backtest/b1-factor-labels` | 公共模式不调用 |

`const e="/api/strategy-backtest"`（第 22 行）；所有 id 经 `encodeURIComponent`。

## 3. 策略列表 `/strategies`

### 3.1 状态、分类、滚动

- 页面没有自己的 API effect；`B` 消费 Provider `{result,error,retry,strategyId}`（430–438）。
- 文案：`正在加载策略…`；`策略加载失败。` + `重试`（调 `retry`）；`未找到该策略。`；`暂无可展示的策略。`；`"detail" in result && DetailView` 才渲染详情；`"cards" in result` 才渲染列表（456–461）。
- 外层 `y`（466–487）：列表 `max-w-6xl`、详情 `max-w-[1680px]`；`bg-[#F5F5F7] dark:bg-[#131722]`；滚动容器 `data-strategy-scroll`；列表 `h1=策略`。**无搜索/筛选/排序/分页/tab**；唯一列表交互是分类切换和恢复滚动位置。
- 固定分类（`K` 332–344）：`active-cap`=活跃市值、`temperature`=温度计、`weekly-kdj`=红利低波、`portfolio`=活跃市值 增强。分组由卡片特性派生（373）：
  ```js
  rotation ? portfolio : weekly_kdj ? weekly-kdj
  : temperature_signal || id.startsWith("cold-temperature-") ? temperature : active-cap
  ```
  只显示有卡片的组；初始 `history.state.strategyList?.group ?? "active-cap"`，组无效 fallback 第一可用组。移动 `<nav aria-label="策略分类">` 按钮 `aria-pressed`/`aria-controls="strategy-panel-"+id`；非选中组 `hidden md:block`；桌面各 section 有可见 `h2` 和网格 `grid gap-3 min-[500px]:grid-cols-2 md:grid-cols-3`。
- 滚动恢复：链接 `/strategies/{id}` 带 `state:{fromStrategyList:true}`；点击时把 `{group,top}` 写入 `history.replaceState` 的 `strategyList`；回列表用 `useLayoutEffect` 恢复 `[data-strategy-scroll].scrollTop`。详情返回箭头 `aria-label/title="返回策略"`；遇 `fromStrategyList` 的无修饰左键 `navigate(-1)`。

### 3.2 卡片契约与显示

`O({card,rememberList})` 在 219–331；`card` 读取 `id,name,instrument_name,execution,status,pending_from,expected_trade_date,start_date,latest,capital,performance,history`。标题实际是 `instrument_name`；aria-label 为 `name · instrument_name`；`execution!=="same_close"` 时小字 `指数模拟`。

| 区域 | 字段 | 渲染/计算 |
|---|---|---|
| 状态点 | `latest.state` | cash空仓(灰)、pending待入场(蓝)、holding持仓中(绿) |
| 收益 | `latest.total_return,daily_return` | 小数×100，带 `+`/负号、两位 `%`，红涨绿跌 |
| 净值图 | `latest.nav,history` | 有 history → SVG sparkline，`近 N 个交易日净值` + nav 四位；无 → `当前净值` + 四位 |
| 风险 | `performance.annualized_return,max_drawdown,sharpe,calmar`；`capital.occupied_ratio` | 年化用收益符号格式；回撤×100 两位加 `%` 不带涨跌色；占用率×100（整数不小数/否则1位）+`%`；Sharpe/Calmar 两位无单位 |
| 提示条 | `latest.position.exit_date/latest.state/latest.signal.{status,date,entry_date}` | `计划退出 {exit_date} 收盘`；pending+signal → `计划入场 {entry_date} 开盘`；否则有 signal → `最近信号 {date} · {status文}` |

信号状态 `L`：pending=`待入场`、entered=`已入场`、missed=`信号确认过晚，已错过入场`。提示条仅当 `position.exit_date || state==="pending" || signal.status==="missed"` 显示。

非 ready/restricted 的告警（`R` 65–83）：`waiting`→`待更新 {pending_from ?? expected_trade_date}`；其他→`等待策略首次更新。`；ready/restricted 不显示。无 latest 的 footer 显示 `跟踪起点 {start_date}`；所有卡片 footer 有 `查看详情`。

SVG sparkline（147–217）：viewBox `300×60`；nav 取 min/max，x 均布 3→297，y 映射 8..52（相等 y=30）；≥2 点画虚线基准+渐变面积+折线，画末点圆；aria-label 为起止日期与 nav 四位。只画 `history[].nav`。

```ts
GET /api/strategies/cards → { cards: Array<{
  id:string; name:string; instrument_name:string; execution?:string;
  status?:"ready"|"restricted"|"waiting"|string;
  pending_from?:string; expected_trade_date?:string; start_date?:string;
  rotation?:unknown; weekly_kdj?:unknown; temperature_signal?:unknown;
  latest?:{date:string;state:"cash"|"pending"|"holding";nav:number;
    total_return:number;daily_return:number;
    position?:{exit_date?:string;symbol?:string;legs?:Array<unknown>};
    signal?:{status:"pending"|"entered"|"missed";date:string;entry_date?:string};
    published_at?:string};
  capital?:{occupied_ratio:number};
  performance?:{annualized_return:number|null;max_drawdown:number;
    sharpe:number|null;calmar:number|null};
  history?:Array<{date:string;nav:number}>;
}>}
```
以上为前端引用到的最小集合，未出现字段不推断。

## 4. 策略详情 `/strategies/:strategyId` 与 `/trades`

### 4.1 Provider 生命周期

`main:5306–5353`：`jr=60000`。`useEffect([retry,strategyId])` 内 `p()` 立即取数并 `setInterval(p,60000)` 轮询；`document.visibilityState==="hidden"` 或距上次请求不足 60s 时跳过；AbortController 防旧请求回写；404 → `result=undefined,error="not_found"`，其他错误 `error="failed"`；成功写 result 并清 error。cleanup：clearInterval、remove visibilitychange、abort。`value={strategyId,result,error,retry:()=>setRetry(x=>x+1)}`；Suspense fallback `正在加载策略…`（role=status）。

`Qt=index.Ge`，即详情请求 `Fe(id,signal).then(r=>({detail:r}))`；`Xs` 消费初始预取 cache。轮询意味着切换路由/隐私可见后自动刷新。

### 4.2 页面分区（垂直堆叠，无 tab）

`Ra`（2095–2318）是 `StrategyDetails`；`Ya` 采用 `DetailView:Ra`，`Ga`（`StrategyTradesPage`）采用 `DetailView:Ea`（2320–2390）。**策略详情没有 tab 状态**，内容为纵向 section；只有回测详情有 nav/trades tab。

普通详情：
1. **头 `Ma`**（2052–2093）：返回 `策略` 的箭头/文字；`h1 {name} · {instrument_name}`；非 same_close 加 `指数模拟`；收益截至 `latest.date`（title 带 `更新于 {published_at}`）；信号提示同卡片；若 `etf.index_strategy_id ?? etf_strategy_id` 有值显示 `指数回放`（有 etf）或 `ETF 回放` 链接到 `/strategies/{id}`；桌面且有 latest 时头下渲染指标条 `ls`。
2. **主图**：`config=rs(detail)` 有值且 latest → `Na` 多 pane 图；否则简化头 `Ye title="净值走势"` + 日期范围 + `ma({history})`（轻量面积图）或 `暂无净值记录。`。
3. **收益与交易统计 `ls`**：`section aria-label="收益与交易统计"`，含指标解释 `ns`。
4. **交易规则 `Ta`**：`交易规则`；按配置分支渲染，见 §4.5。
5. **交易记录 `os`**：`交易记录` / `暂无已结束交易。`；移动主详情若 `trades.length>3` 只显示前 3 笔 + `查看全部 {N} 笔` 链至 `/strategies/{id}/trades`（state fromStrategyDetail）；桌面主详情全量。
6. **年度表现 `Ca`**：`年度表现` / `暂无年度净值记录。`。

独立交易页 `Ea`（2326–2385）：header 返回链接 `aria-label/title="返回策略详情"`（若 `history.state.fromStrategyDetail` 的无修饰左键 `navigate(-1)`）；`h1 {name} · {instrument_name}`；完整 `os`：`fullPage:true`，未传 `more`，不截断。`useLayoutEffect` 从 `history.state.strategyTradesScroll` 恢复 `[data-strategy-scroll].scrollTop`；点击可定位交易前先 `replaceState` 存 `strategyTradesScroll`，再 `navigate(/strategies/{id},{state:{strategyTradeEntry:is(...)}})`。

### 4.3 关键状态与定位

`Ra` 2095 起：从 `history.state.strategyTradeEntry` 取定位项 `u`、`strategyTimeframe` 取 `c`；`bt(Jt)`、`bt(zs)` 分别判定 mobile/landscape。`rs(detail)`（1638）：
```js
const n = t.market_charts;
return t.history.length && n && (n.index || n.temperature || n.active_market_cap) ? n : undefined;
```
- effective symbol：`selectedSymbol`（定位项 symbol 或 `strategyChartSymbol`）→ latest 持仓/腿/最近交易/rotation candidates 首项依次 fallback。rotation 且无指数行情时 fallback `ks(id,signal,symbol)`==`GET /api/strategies/cards/{id}?view=page&quote_symbol={symbol}`，成功取 `rotation_quotes[symbol]`（若已有 detail 值优先，备用 `fetched?.quotes`）并过滤 `date<=latest.date`；失败静默。`quoteStatus` 传主图。
- timeframe state 初始：`history.state.strategyTimeframe?.id===id` 且 value∈`day|week|month` 才用；否则 `config.weekly_kdj ? "week" : "day"`。切换 frame 写 `history.replaceState({...state,strategyTimeframe:{id,value}})`。
- indicators 初始 `{shortTrend:true,longTrend:true,tradeMarkers:true}`，面板可分别关。`Ae(w)`（回最新）：置 `range="recent"`、navigate 同 URL replace（保留 state，设置 `strategyChartSymbol:w`，清 `strategyTradeEntry`）。`et(w,I,A)` 设选中定位后 setRange 并 `Ot` `scrollIntoView`。定位对象 `is`：`{entryDate,price,priceLabel,instrumentName,symbol}`；无 bar 显示 `暂无对应 K 线`。
- 坐标：autoScale 默认 true、logarithmic 默认 true；`Gt` A/L（移动 `自动`/`对数`）按钮 aria-label `净值自动缩放`/`净值对数坐标`，`es` 应用 `priceScale().applyOptions({autoScale,mode:Logarithmic|Normal})`，主图/简化 `ma` 都可切换。

### 4.4 策略主图 `Na`（451–1188）

使用 `lightweight-charts`（`chart-pane` hook `Hs(timeframe,{persistVisibleRange:false,showVerticalGridLines:false,mobileTouch:true})`）。Props：`config,history,range,timeframe,onTimeframeChange,indicators,onIndicatorsChange,mobile,landscape,onReturnToLatest,quoteStatus,tradeMarkers,temperature_reconstructions,active_market_cap_history,weekly_kdj_history,weekly_etf_bars,etf_history,rotationQuotes,instrumentPicker`。

**工具栏/图例**
- `role=toolbar aria-label="策略图表快捷操作"`：有 index 时 `主图工具` 组显示 rotation 的 `<select aria-label="K 线标的">` 或 `config.index.name`；有 `weekly_etf_bars` 才加 `前复权`；频率控件（日/周/月）+ `指标` 菜单；`最新` 撤定位。`mobile && index.symbol && !landscape` 且 bar 存在用 `Ys`（MobileKLineQuote）展示行情，否则普通 header close/日期/开高低。
- 指标菜单 checkboxes：`短趋势`、`长趋势`、`买卖点`。`ds` 依开关剥离趋势字段；markers 传空当关闭。价格/趋势 header 的 `trend_short/long.toFixed(...)` 相应显示。无数据 `暂无对应行情`。
- 图 `role=img` 的 aria-label 拼接当前 timeframe + K线、市场温度计、活跃市值、周线KDJ、净值。
- 图例文案：`市场温度计 原始温度 {raw.toFixed(1)} EMA3 {ema3.toFixed(1)}`；`活跃市值 {value.toFixed(0)} 亿` 与 `MA{ma_days} {ma10.toFixed(0)}`；`周线KDJ J {j.toFixed(2)}`；`净值 {date} {nav.toFixed(4)}`。ETF 的 `etf_history` 可选买入持有线；桌面 legend 有 ETF 买入持有，移动有 `策略净值`/`ETF 买入持有` 切换按钮。
- 当前 bar header：`{indexName} · {周/日/月 K}`（周 ETF 特殊 `前复权周 K`）；`{date} 收盘 {close}`，开/高/低；趋势值；`停牌`；`买入/卖出` 或价格（三位+`元` ETF/rotation，否则两位+`点`）。
- `G(price,isETF)`（1634）：null→`—`；ETF/rotation→`price.toFixed(3)+" 元"`；其他→`price.toFixed(2)+" 点"`。

**数据链**
1. `T=config.index.symbol`；无足够 ETF/rotation 行情时 `Ds(T,min(limit,5000),signal,latest.date)` 取指数 bars；`limit=min(5000,max(60,history.length))`；响应 `bars` 过滤 `startDate<=date<=latest.date`；失败 `indexFailed`。
2. ETF/rotation 的 `history` 可包含 `{date,bar?}`；`U=history.flatMap(({bar:s})=>s?[{...s,change_pct:null,trend_short:null,trend_long:null}]:[])`；否则用指数 bars。
3. `Dt` 整理 bars；有 `weekly_etf_bars` 且 week → 该周 K；日线 ETF 直接；否则 `qs(U,frame)` 聚合周/月。`timeframe!=="day"` 对历史 nav 做 `Yt` 日期分桶；`Ee` 对齐到实际聚合 K 的 bucket（map bucket→anchor）避免周/月错位；净值点始终 `{time,value:nav}`。
4. `market_charts.temperature` → `Us` 温度 pane：`temperature_reconstructions` 映射 `temperature_raw,temperature`，`low_threshold`；`rawTemperature`、`ema3Temperature` 两条 series（EMA3 需按源渲染；具体 EMA3 公式在别 chunk，本报告不推导）。stretch `.65`。
5. `market_charts.active_market_cap` → 活跃市值 pane：`value` 紫 `#7C3AED`，`ma10` 绿 `xt`；`active_market_cap_history` 提供 `{date,value,ma10}`；`ma_days` 用于 MA 标签；stretch `.65`。
6. `weekly_kdj` entry/exit 都有值时 `Me` 画周 KDJ J 线与两条虚线阈值（`weekly_kdj_history` 的 `j`）；stretch `.65`。
7. 净值 pane `fe`（`Zt` 面积线，蓝色/深色变体、lineWidth 2、priceFormat precision4 minMove 1e-4）；ETF 可加买入持有；stretch `.75`。主 K pane `be=T?1:0`，stretch 手机1.8/桌面1.3（有 index 时）；无 index 时不占主 pane。各附加 pane 仅在配置存在时创建且 index 顺延；各 pane 的 y 轴 autoScale/log 由 `Gt` 应用。
8. nav/ETF 精度以源 `toFixed(4)` 为准；主 K 轴精度随 ETF/rotation/周 ETF 分支（有 `q`/`J` 条件，不以普通指数两位为绝对）。

**Markers 与 focus**
- trade markers：`[...trades,position?]` 每项优先 `legs` 否则自身；仅 symbol 匹配当前选中/无 symbol 的腿。`entry_date && entry_price!=null` → buy；`exit_date && exitPrice!=null` → sell。日线原日期；周/月且未开 weekly_kdj 则禁用。周/月同 bucket+type 合并计数，label `买 ×N`/`卖 ×N`。由 `$s` 转换；受 `indicators.tradeMarkers` 控制。
- `range` 初始定位项或 `"recent"`；focus/hover 日期用 `Fe/Ee` 映射到当前 bars；`ve`、`E`、`ct`、`ot` 决定高亮日期/索引。hover 非 focus 时展示 hover；有定位且仍选中则定位；否则最新 nav date。定位 banner `定位买点 {instrumentName} {date} 成交价 {priceLabel}`。移动端拖拽调 `Ft` 保存新 range。
- `ra({totalBars,persistedVisibleBars,mobileViewport,latestRightOffset})` 计算可见范围并应用到 timeScale；手机右留 1 bar；同视图状态 persisting。`Ot` 滚动到图；`onReturnToLatest` 清除定位。

### 4.5 交易规则 `Ta`（1377–1510）

`Ta` 仅依据 `strategy_spec` 生成规则说明；分支优先级 weekly_kdj → active_market_cap → temperature：
1. **weekly_kdj**：总述 `用周线找超卖机会，等周线指标升到高位再卖出。`；`KDJ 买入`：空仓时 `J≤{entry}`，按当周最后交易日收盘价买入；`KDJ 卖出`：`J≥{exit}`，按信号日收盘价卖出。
2. **active_market_cap / rotation**：rotation 总述 `活跃市值进入多头区间，买入…`；threshold 触发条件是 `活跃市值单日或两日累计涨幅≥{threshold}%`（具体 `Ta` 行内拼接）；same_close 显示“买入/卖出”，否则“入场/退出”，触发后按当日收盘。rotation 候选显示 `candidates.join("、")`；`(position_limit??1)>1` → 当日可交易涨幅前两的 ETF 各 50%，不足两只空仓；否则买涨幅第一；持仓期间不换；退出：活跃市值低于自身 `{ma_days}` 日均线，按当日收盘。AMC 普通标的按 threshold 入场/退出（源内以 `same_close` 决定当日收盘 vs 默认退出文案）。
3. **temperature**：总述 `市场温度进入低温区才入场，等温度回升再退出。`；`temperature_signal==="raw"` 用原始温度，否则综合温度；低于 `threshold` 度入场：same_close 当日收盘买入，否则次日开盘入场；退出：same_close 高于 threshold 当日收盘卖，等于维持；非 same_close 盘后回到 threshold 或以上，次日收盘退出。文案以源为准；字段映射：`config.weekly_kdj.{entry,exit}`、`config.active_market_cap.{threshold,ma_days,...}`、`strategy_spec.position_control`、`config.temperature.threshold`。
4. **fee**：`const fee=etf?.fee_rate ?? rotation?.fee_rate`；未定义 → `指数模拟收益未扣除交易成本。`；有 → `每笔成交按成交额的 {fee.toFixed(2)}% 扣费`。
5. `unavailable_signal_dates.length>0` → 橙色 `{N} 个交易日信号缺失，沿用原仓位。`
same_close 用“买入/卖出”，否则“入场/退出”。

### 4.6 统计 `ls`、指标说明 `ns`、年度表现 `Ca`

**服务端字段**：`latest.{date,nav,total_return,daily_return}`, `performance.{annualized_return,max_drawdown,sharpe,calmar,sortino,annualized_volatility,drawdown_ongoing,drawdown_duration_sessions}`, `capital.occupied_ratio`, `win_rate`, `trades`, `start_date`, `annual_risk[year]`, `etf.benchmark`, `etf_history`。前端没有发现其它指标请求。

`ls` 1511 起：
- `年均交易` = `trades.length*365*24*3600*1000/(Date.parse(latest.date)-Date.parse(start_date))`（差值>0否则 null），`toFixed(1)+" 笔"`。
- `平均持有` = `holding_sessions` 非 null 均值 `toFixed(1)+" 日"`；`最长持有` = max + `" 日"`；`已结束交易` = `trades.length+" 笔"`；`累计收益`=`X(latest.total_return)`；`当日收益`=`X(latest.daily_return)`；`当前净值`=`latest.nav.toFixed(4)`。
- `X(v)`：小数×100，带正负号、两位小数、`%`，正红负绿，null→—；`pt(v)`=DD×100 两位+%无符号；`Le(v)`=两位小数无单位；`Ie(v)`=占用率/胜率小数×100，整数不小数否则1位+%；`qt(v)`=null—否则两位+` 倍`。
- `年化收益率`：`annualized_return===null ? "—" : X(...)`；`最大回撤`=pt(max_drawdown)；`夏普/卡玛/索提诺`=Le(...)；`年化波动率`=pt(...)；`回撤持续` label=`drawdown_ongoing ? "回撤持续中":"回撤持续"`，天数 null—否则 `N 日`；`资金占用率`=Ie(occupied_ratio)，title `区间资金占用率`；`胜率`=Ie(win_rate)；`盈亏比`=qt(as(trades).profitLossRatio)；`平均盈利`=X(avgWin)，`平均亏损`=X(avgLoss)。`as(t)` 只取 `return>0` 算 avgWin、`<0` 算 avgLoss，`profitLossRatio=avgWin/abs(avgLoss)`，胜率=盈利笔数/总笔数；无定义→null（非服务端胜率，而是 trades return）。
- 文案与颜色：收益/回撤/胜率等组件按上述格式；所有数字 `tabular-nums`。

**年度表现客户端算法 `_a`（1209–1256）**：
- history 按 `date.slice(0,4)` 分组；trades 按 `exit_date.slice(0,4)` 分组（按平仓年归属）。
- 基期 `yearBase`=上一年最后一条 nav；否则 `first.date===start_date ? 1 : first.nav`；遍历当年 nav：peak 先初始 yearBase，`dd=max((y-peak)/y)`（y>0）；基准 `etf_history` 映射取上一年末日期或当年首日的 nav，返回 `benchmarkReturn`（仅首末有效）。
- 年度 `strategyReturn=last.nav/yearBase-1`、`maxDrawdown=dd`、`closedTrades`、`profitLossRatio/winRate` 来自 `as(当年 trades)`；Map 插入后 reverse（最新年在上）。
- `Ca` 列：桌面 `年份/策略收益率/年内最大回撤/夏普比率/卡玛比率/平仓笔数/盈亏比/胜率`；手机合并显示为 `年份/收益率(下附夏普)/最大回撤(下附卡玛)/平仓`。有 `etf.benchmark` 时再加 `基准收益率`（桌面 only，below title 显示基准 name）和 `超额收益（百分点）`。`Sharpe/Calmar` 取 `annual_risk[year]` 的 **服务端字段**；超额 = `(strategyReturn-benchmarkReturn)*100` 两位，带正号，null→—；该列文本未加红绿涨跌色类（见 1997–2001），`基准收益率` 使用 X。表格 `title="年度表现明细"`。
- `ns`（1270–1341）：按钮 title/aria `查看指标计算方式`；dialog aria `指标说明`，关闭 `关闭指标说明`。正文：跟踪首日至最新净值含空仓；日收益=当日nav/前交易日-1，初始1；年化波动率/Sharpe/Sortino×√252；Sharpe=日收益均值/样本标准差×√252（rf=0）；Calmar=年化收益率/最大回撤(正)；Sortino=日收益均值/下行波动率×√252（目标0，正收益记0，负收益保留，平方平均后开方）；年化波动率=样本标准差×√252（n-1）；最大回撤逐日 `1-nav/截至当日最高nav` 取最大；回撤持续=`最高点次日到首次回到/超过高点（不含高点当天，按交易日；未恢复算到最新日，标回撤持续中；无回撤—）`；累计=末/初-1，年化=`(1+累计)^(365/自然日)-1`；年度独立、首年1、缺上年末用当年首条、不足一年Calmar仍年化；胜率=盈利笔数/平仓；盈亏比=平均盈利收益率/abs平均亏损收益率；持有交易日；资金占用率=开盘前已有持仓交易日/跟踪总交易日（收盘买当天不计、收盘卖当天计入）。底部：日收益不足2条→Sharpe/Sortino/年化波动率 `—`；分母0/缺数据也 `—`。这些是 UI 对服务端指标含义说明，不能证明服务端完全一致。

### 4.7 交易记录 `os`（1705–1916）

- 表头 `h = sameClose ? ["买入品种","买入日期","卖出日期","持有天数","收益"] : ["买入品种","信号日期","入场日期","退出日期","持有天数","收益"]`。桌面 table（`aria-label="交易记录明细"`，可 focus，主详情 `max-h-96 overflow-auto`，全页 `overflow-x-auto`，sticky thead）；移动端 `role=region` 的 `<ul>` 卡片。空态 `暂无已结束交易。`；row key `exit_date`；无 data 显示 `—`。
- trade 字段：`signal_date, entry_date, entry_price, exit_date, exit_price, holding_sessions, return, symbol, legs[]`；leg 字段 `symbol, entry_price, exit_price, entry_weight, exit_date`。`return` 用 X（带符号两位%，红涨绿跌）；`holding_sessions` 交易日数；`entry_weight` 用 Ie（×100%）。价格用 `G(price,isETF)`（普通两位点，ETF/rotation 三位元）。`legs` 优先：名称取 `candidates.find(symbol).name ?? symbol`；每 leg `entry_price · entry_weight`，exit price/date；无 legs 且 rotation 用 symbol 映射 candidates，普通用 `instrumentName`。`same_close` 的移动 label 为“买入/卖出”，否则“入场/退出”；无 same_close 显示 `信号 {signal_date}`；有 `holding_sessions` 显示 `持有 {n} 日`。
- 交互：有 `onLocateEntry` 时 legend/普通日期/名称变按钮（`aria-label="定位买点 {name} {entry_date}"`），传 `(entry_date, entry_price, symbol)`；内层按钮 `stopPropagation`。桌面 row 点击仅无 legs 时定位；未提供回调仍展示。主详情 mobile 最多 3 条由 `Ra` 控制；独立页全量。名称颜色 `blue-700`，收益右对齐。

### 4.8 策略详情响应契约（最小前端消费集合）

```ts
GET /api/strategies/cards/{id}?view=page[&quote_symbol=SYMBOL] → detail
{
  id,name,instrument_name,execution?,start_date,status?,
  latest?:{date,nav,total_return,daily_return,state,published_at?,
    position?:{symbol,exit_date?,legs?}, signal?:{status,date,entry_date?}},
  performance?:{annualized_return,max_drawdown,sharpe,calmar,sortino?,
    annualized_volatility?,drawdown_ongoing?,drawdown_duration_sessions?},
  capital?:{occupied_ratio}, win_rate?:number|null,
  history:Array<{date,nav}>,
  trades:Array<{signal_date?,entry_date,entry_price?,exit_date,exit_price?,
    holding_sessions?,return,symbol?,legs?:Array<{symbol,entry_price,exit_price?,exit_weight?,exit_date?}>}>,
  annual_risk?:Record<string,{sharpe?,calmar?}>,
  market_charts?:{index?:object,temperature?:{low_threshold:number,...},
    active_market_cap?:{ma_days:number,threshold?:number,...},weekly_kdj?:{entry:number,exit:number,...},...},
  temperature_reconstructions?:Array<{date,temperature_raw,temperature}>,
  active_market_cap_history?:Array<{date,value,ma10}>,
  weekly_kdj_history?:Array<{date,j}>, weekly_etf_bars?:Array<unknown>,
  etf_history?:Array<{date,buy_hold_nav,bar?}>,
  rotation?:{candidates:Array<{symbol,name,index_name?}>,fee_rate?,position_limit?,...},
  rotation_quotes?:Record<string,Array<unknown>>,
  etf?:{fee_rate?,benchmark?:{name,...},index_strategy_id?,...},
  strategy_spec?:Spec, ...
}
```
`Spec`：`version,repro_steps:string[],overview_notes:string[],buy_strategy,{...position_control,...sell_strategy,factor_weights,factor_notes}` 等；字段见回测复现细节 §6.2。`history[].nav` 与 `etf_history[].buy_hold_nav` 的算法在服务端。

## 5. 回测列表 `/strategy-backtest`

`L`（305–312）→ `<B fetchRuns:v routeBase:"/strategy-backtest" title:"策略回测" publicMode:true>`。默认 `B` 私有模式 `fetchRuns:E=s`（`GET /api/backtest/runs`）、base `/backtest`、title `回测记录`。`publicMode` 只改 UI 列/风险声明，不改请求实现。

State `[runs,setRuns]`, `loading`, `error`（101–106）；effect：`queueMicrotask(()=>loading=true)` → `fetchRuns().then(setRuns).catch(error.message||"加载失败").finally(loading=false)`。状态：`加载回测记录中…`；错误红字；空态 `暂无回测记录`。外层 `bg-[#F5F5F7] dark:bg-[#131722]`；header `h1 title`、`共 N 条记录，按运行时间倒序`（移动隐藏后半句）。无客户端二次排序（按接口返回数组）、无搜索/筛选/分页/重试/轮询。

**移动卡片**：button `aria-label="查看{strategy_name||未命名策略}回测详情"`；标题 `strategy_name||未命名策略`，副时间 `j(run_timestamp)`；标签 `回测区间` + `params.start_date||— — params.end_date||—`；四格 `总收益`（`l`，`stats.total_return_pct`）、`年化收益`、`最大回撤`（`d(...,2,"%")`）、`胜率`（`d(...,1,"%")`）；footer `交易 {stats?.trade_count??—} 笔` + `查看详情`；无 stats 的收益显示—。点击 `navigate(/strategy-backtest/{encodeURIComponent(run_id)})`。

**桌面表**（`hidden md:block`, `overflow-auto`, table `min-w-[900px]`）：公共列（实际 DOM 顺序）：
`运行时间 | 策略 | 区间 | [私有 TopN] | [私有 活跃市值波段内/外分] | [私有 个股最大仓位] | 总收益 | 年化 | 最大回撤 | 胜率 | 交易笔数 | [私有 最终资金]`
- 私有 top_n=`params.top_n??—`；分数=`min_buy_score_in_wave??— / min_buy_score_out_wave??—`（两者均无才—）；max_single_position_pct=`params.max_single_position_pct+"%"`；final_capital 用 `w`：≥1e8→两位`亿`；≥1e4→零位`万`；否则零位。
- `l(s)` 收益：`s>=0` 红，`+`，两位 `%`；负绿；缺值—。回撤/胜率用 `d` 无±。`j(run_timestamp)`：按 `slice(0,4)-slice(4,6)-slice(6,8) slice(9,11):slice(11,13):slice(13,15)`（YYYYMMDDHHmmss 形态）否则 run_id。
- 公共模式顶部提示：移动 `<details>` summary `风险与局限说明`；桌面标题 `量化回测数据重要提示与局限性声明`；四段完整中文在 list 的 `u`（第 40 行）：模拟性质、过拟合/历史局限、无摩擦假设、请勿盲目跟投。

```ts
GET /api/strategy-backtest/runs → Array<{
  run_id:string; run_timestamp:string; strategy_name:string;
  params?:{start_date?:string;end_date?:string;top_n?:number;
    min_buy_score_in_wave?:number;min_buy_score_out_wave?:number;max_single_position_pct?:number};
  stats?:{total_return_pct?:number;annualized_return_pct?:number;max_drawdown_pct?:number;
    win_rate_pct?:number;trade_count?:number;final_capital?:number}
}>
```
（私有接口 params 另被读，但公共模式不读它们；其余 stats key 列表由详情页补充。）

## 6. 回测详情 `/strategy-backtest/:runId`

### 6.1 取数与状态

`Ft`（1697–1706）传 `fetchMeta:Pe(公共 k), fetchTrades:Me(公共 j), fetchDaily:Te(公共 i), fetchBenchmark:Le(公共 h), routeBase:"/strategy-backtest", listTitle:"策略回测", publicMode:true`。`pt` 默认私有 `Ae(c),Re(r),De(o),Be(u), /backtest, 回测记录, false`。页面请求四个并行（公共 base）：
`runs/{id}`、`runs/{id}/trades`、`runs/{id}/daily`、`runs/{id}/benchmark`；仅私有还 `GET /api/backtest/b1-factor-labels`。

```js
// 1228–1240
queueMicrotask(()=>setLoading(true));
Promise.all([fetchMeta(id), fetchTrades(id), fetchDaily(id),
  fetchBenchmark(id).catch(()=>({symbol:"sh000001",name:"上证指数",rows:[],series:[]}))])
.then(([s,t,c,p])=>{ setMeta(s); setTrades(t); setDaily(c);
  setBenchmark(p.series?.length ? p.series : [{symbol:p.symbol,name:p.name,rows:p.rows}]);
}).catch(e=>setError(e.message||"加载失败")).finally(()=>setLoading(false));
```
加载时整页 `加载中…`；错误红字 Error.message；meta 不存在返回 null。benchmark 单独失败被吞并空，其他失败整体错误。无重试/取消/分页。

State：`meta=null,trades=[],daily=[],benchmark=[],factorLabels={},loading=true,error=null,activeTab="nav",sortKey=null,sortDir="desc",yScale=G("backtest.nav.yScale")==="log"?"log":"linear"`, `showSH/showCSI1000/showThsAll` 读 `G("backtest.nav.showX")` 默认 true，`showBull` 默认 false，`showWave` 默认 true。`G` 读、`J` 写偏好；每次 toggle `J(key, s?"1":"0")`，yScale 用 effect 持久化。私有 `!publicMode` 时 `$e().then(setFactorLabels).catch(()=>{})`（失败静默）。

### 6.2 布局、头部、风险提示、复现细节

- 外层 `flex h-full min-h-0 flex-col overflow-hidden bg-[#F5F5F7]`；header 面包屑按钮 `{listTitle}` 点击 `navigate(routeBase)`，`/`，`meta.strategy_name`；右上 `run_timestamp` 格式化同上否则 `run_id`。主体 `flex-1 space-y-3 overflow-y-auto px-3 py-3 md:space-y-5 md:px-6 md:py-5`。
- 仅公共（`publicMode`）顶部风险声明：移动 details `风险与局限说明`；桌面标题 `量化回测数据重要提示与局限性声明`；四段同列表 `ve`（927）：模拟性质、过拟合/历史局限、无摩擦假设、请勿盲目跟投。私有模式无此区。
- 主卡片 `h2 {meta.strategy_name}`。公共且 `strategy_spec.overview_notes?.length>0` 时显示 ul 列表；公共且 `strategy_spec.sell_strategy?.length>0` 时 `卖出策略`，过滤 `code!=="period_end"` 后逐条 `title：detail`。
- 私有/公共都渲染复现细节 `mt({meta,factorLabels})`（950–1195），无 `strategy_spec` 返回 null：标题 `策略复现细节`，右上 `version`；`repro_steps` → 小标 `执行流程` + `<ol>` 每步；`buy_strategy` → `买入策略`：`选股：selection`、`目标持仓：Top-{top_n}`、`波段内阈值`、`波段外阈值`、`KDJ字段`、`KDJ阈值`、`波段外交易：开启/关闭/未记录`；其余 key（排除 set `selection,top_n,threshold_in_wave,threshold_out_wave,kdj_field,kdj_threshold,allow_outside_active_wave`）映射 label `{selection_method:"选股方法",score_mode:"分数模式",score_on_buy_display:"买入分数字段",score_on_buy_scale:"分数缩放",model_id:"模型ID",buy_execution:"买入执行",market_gate:"市场门控"}` 或原 key，值用 `ht`：null/""→`未记录`，boolean→开启/关闭，否则 String。
- `position_control` → `仓位控制`：`wave_gate`、`daily_buy_cap_pct`=`{n}%`、`max_single_position_pct`=`{n}%`、`strict_slot_sizing`（严格槽位资金分配：开启/关闭 + 说明；strict=每个可买标的固定资金份额=预算/槽位数，不足槽位剩余资金留现金；非严格=预算平均分给实际买入标的全部用完）、`min_single_position_pct`、`min_residual_buy_pct`、`allocation`。
- `sell_strategy[]` → `卖出策略`，每张 `{title} ({code})` + `detail`。
- `factor_weights`（w）按 key `localeCompare` 排序；分两组：**打分项**（key 不含 `threshold`/`_ratio`，非 `_max/_min/_upper/_lower/_cap` 后缀），表头 `打分项（直接贡献分值）`，列 `因子/值`；**条件阈值项（触发/分段参数）** 为其余，列 `参数/值`。值 `Number(d).toFixed(4)` 去掉尾随0；因子名 `factorLabels[key] ?? key`；max-h-56 scroll；折叠按钮 `因子与权重` 初始收起；`factor_notes` → 项目符号列表。`factorLabels` 是私有接口直接 JSON 对象（所以按 `factorLabels[key]` 读）。
- `je(n)` 901：`null/undefined ? "未记录" : n ? "开启":"关闭"`；`ht` 见上。

### 6.3 指标条（DOM 顺序）

- 移动（`md:hidden`）主 6 格 `grid-cols-2`：`总收益率`(highlight 红边/淡红底，`le(value)`)、`年化收益率`(`le`)、`最大回撤`(`D(value,2,"%")`)、`胜率`(`D(value,1,"%")`)、`交易笔数`(原值)、`最终资金`(`K`)。
- 移动 `<details><summary>更多回测指标</summary>` 8 项：`初始资金 K(initial_capital)`、`已实现盈亏 K(realized_pnl)`、`平均收益 D(avg_return_pct,2,"%")`、`交易天数 buy_days`、`平均盈利 avg_win_pct`（红 `text-red-500`，两位%）、`平均亏损 avg_loss_pct`（绿 `text-green-600`，两位%）、`最佳交易 best_trade || "—"`、`最差交易 worst_trade || "—"`。
- 桌面 `hidden md:grid md:grid-cols-3 lg:grid-cols-5` 14 项顺序：`总收益率,年化收益率,最大回撤,胜率,交易笔数,初始资金,最终资金,已实现盈亏,平均收益,交易天数,平均盈利,平均亏损,最佳交易,最差交易`。总收益仍 highlight，其余白卡 `border-[#E8E8E8]`；收益/亏损文字色同上。
- `D(n,i=2,r="")` 891：null→—，否则 `n.toFixed(i)+r`；`K(n)`：null→—，否则 `n.toLocaleString("zh-CN",{maximumFractionDigits:0})`；`le({value,digits=2})` 905：`n>=0` 红否则绿，`(n>=0?"+":"")+n.toFixed(digits)+"%"`。`total_return_pct,annualized_return_pct,max_drawdown_pct,win_rate_pct,final_capital,initial_capital,realized_pnl,avg_return_pct,buy_days,avg_win_pct,avg_loss_pct,best_trade,worst_trade,trade_count` 全由服务端 stats 提供。

### 6.4 Tabs 与净值曲线 `it`

tabs 数组 `["nav","trades"]`（1496–1500），label `净值曲线` / `买卖明细（{l.length} 笔）`；`setTab`；sticky `top-0 z-10 flex`，激活 `border-b-2 border-red-500 text-red-500`，非激活 `text-[#888]`。没有 URL/router 状态，刷新回 nav。`nav` 无 daily→`暂无日度数据`。

**控件**（1504–1567）：`背景`：`活跃市值`(U/showWave，orange active)、`大盘多头`(X/showBull，green active)；`比较`：`上证指数`(L/showSH，blue)、`中证1000`(Q/showCSI1000，green)、`同花顺全A`(Y/showThsAll，orange)；`Y轴`：`线性`(m==="linear"，red) / `等比(Log)`(m==="log")。每次点击更新 state 并写偏好。图 props：`daily,initialCapital:meta.params.initial_capital,benchmarkSeries:E,yScale:m,showSH:L,showCSI1000:Q,showThsAll:Y,showBull:X,showWave:U,wavePeriods:meta.strategy_spec?.position_control?.wave_periods`。包 `<me level="feature" scope="backtest-nav-curve" resetKeys={[id,m]}>`；直方图 scope `backtest-trade-histograms` resetKeys `[id]`。容器 `h-[260px] md:h-[300px]` 轻量（TradingView）charts。

**颜色/坐标**：`Ye="#E53935"` nav 红，top `rgba(229,57,53,0.15)` bottom `.01`；`et="#1E88E5"` 上证；`tt="#43A047"` 中证1000；`st="#FB8C00"` 同花顺全A（虚线）；`be="rgba(229,57,53,0.45)"` 仓位柱；wave `rt="rgba(255,160,0,0.08)"`；bull `ge="rgba(22,163,74,0.10)"`。主题从 `Ne(theme)`；右轴 `scaleMargins .08`、mode 线性/对数；timeScale barSpacing 6/minBarSpacing 2；crosshair Normal；网格虚线；tooltip 自绘 absolute。

**计算（264–365）**：
```js
dates = daily.map(t=>t.date);
navPct = daily.map(t => t.capital_after_close == null ? null
          : +(t.capital_after_close / initialCapital).toFixed(4));
stockPct = daily.map(t => t.positions_market_value == null ||
          t.capital_after_close == null || t.capital_after_close === 0 ? null
          : +(t.positions_market_value / t.capital_after_close * 100).toFixed(1));
// benchmark 精确映射 symbol → rows:
sh000001→上证指数；sh000852→中证1000；ths883957→同花顺全A
// 每个 benchmark 用 rows 的 date→nav Map 对齐 dates，值 +(nav.toFixed(4))
// nav setData: 只 push navPct 非 null 且 finite 的 {time:date,value}
```
- nav 面积线 red width2；仓位 `Ke`（Volume-like series）在 pane1，pane1 stretch `.2`、pane0 `.8`；pane1 独立 priceScale autoScale=false Normal、scaleMargins top .1/bottom .05；push `{time,value:stockPct,color:be}`；show 切换重建或移除 series。
- 基准 `xe` 折线，仅按 showSH/showCSI1000/showThsAll 建立对应 series/setData；数据不对齐处 null 不设点（只 push finite）。所有 setData 后 `timeScale().fitContent()`；ResizeObserver resize；cleanup remove chart/observer/tooltip。
- **wave shading**（showWave && `wavePeriods`）：每 `{start,end}` 裁剪到 daily 首尾 `[z,H]`：start<z→z，start>H 跳过；end==null||end>H→H，end<z 跳过；`start && end && start<=end` push `{startTime:start,endTime:end,color:rt}`。即 sourced wave intervals 的橙色竖条。
- **bull shading**（showBull）：顺序 daily，`daily[c].is_market_bull===1` 开始 t；遇 `!p` 且 t!==null → push `{start:t,end:daily[c-1].date,color:ge}` 并清 t；末段到最后一日期。严格 `===1`。
- `B.update(q,N)` 更新 primitive；两 pane 的覆盖矩形用 timeScale 像素坐标画。
- **Crosshair tooltip**（366–464）：只在 time 且 point；dates.indexOf(time)<0→null。读取 `{date,nav,sh?,csi1000?,thsAll?,capital:daily[p].capital_after_close,stockPct,openPos:daily[p].open_positions??0,inActiveWave:daily[p].in_active_wave===1,x,y,containerWidth}`。Tooltip left `min(x+12,width-200)` top `max(y-10,4)`；date 粗体；`净值：{nav ?? —} ({sign}{((nav-1)*100).toFixed(2)}%)`（sign 为 nav>=1 ? "+" : ""）；benchmark 各自 `名称：{v.toFixed(4)} ({sign}{((v-1)*100).toFixed(2)}%)`；`资金：{capital? capital.toLocaleString("zh-CN",{maximumFractionDigits:0}):"—"}`；`股票仓位：{stockPct ?? "—"}%`；`持仓：{openPos} 只` + `inActiveWave ? " ▲活跃" : ""`。

### 6.5 盈亏分布 `xt`（671–889）

ECharts（canvas）两幅并排 `grid-cols-1 sm:grid-cols-2`，各高 200，卡片 px3；无 trades→`暂无交易数据以生成直方图`。
1. **每笔交易盈亏金额分布（元）**：取 `trade.total_pnl` 非 null finite，升序排序；x category `1..N`（隐藏 axisLabel），y `Math.abs(pnl)`，data `{value:abs,raw:pnl,itemStyle.color:pnl>=0?"#EF4444":"#10B981"}`；tooltip `序号：{dataIndex+1}<br/>盈亏：<b>{sign}{raw.toLocaleString("zh-CN")}</b>`（序号是排序后的序号，非原 trade idx）。空/无数据时图示可能空。
2. **每笔交易盈亏比例分布（%）**：取 `total_return_pct` finite；空 → ECharts title `无百分比数据`。否则 min/max，`W=floor(min),$=ceil(max)`，桶 `k∈[W,$)` 表示 `[k,k+1)`；count 用 `floor(value)-W` 并 clamp 到首/末桶；x labels `${a}% ~ ${b}%`（rotate45 fontSize10）；bar value=count，颜色按桶中点 `(a+b)/2>=0 ? 红 : 绿`；tooltip `区间：{bin}`、`数量：{value}`。`min===max` 的整数时不生成桶（for k<upper），仅记录代码行为。
- Effect deps `[trades,palette,theme]`；ResizeObserver resize；cleanup dispose。全部 value 服务端提供，无指标回算。

### 6.6 买卖明细 tab：桌面表 `dt` 与移动卡片

**排序**：父 state `S(sortKey)=null, A(dir)="desc"`；`ct(n,key,dir)`（509–519）：key null 原数组；空值 both null→0、左 null→1、右 null→-1（**无论升降序 null 总在最后**，因为 return 早于方向取反）；其余 `< >` 比较后 dir asc ? h : -h。桌面 `dt` 自己本地 `b=null,u="desc"`；点击表头：同列翻转 `u`，否则 key=a、dir desc，调用父 `onSortChange(v,l)`（父 S/A 供移动端/URL引用）；表格数据用本地 `ct(n,b,u)`。移动端 pills 用父 S/A 和 `ut(l,S,A)`（916，空值规则同上，支持 key 列表）。

**桌面 table**（521–668）：外层 `overflow-x-auto`；table `w-full min-w-[900px] border-collapse text-xs`；表头 hover `#555`；列（带排序列与渲染）：
| 列 | 排序 key | 渲染 |
|---|---|---|
| 股票 | — | `{name} {symbol}`，name 蓝 `text-blue-600`，symbol 灰 `#888` |
| 评分 | `score_on_buy` | `fe(score_on_buy,1)`（null—） |
| 选股日期 | `signal_date` | `signal_date ?? buy_date ?? "—"` |
| 仓位 | `buy_pct` | 非 null `${buy_pct.toFixed(1)}%` else— |
| 买入日期 | `buy_date` | `buy_date ?? "—"` |
| 买入价 | — | `fe(buy_price,2)` 右对齐 |
| 卖出 | `last_sell_date` | `last_sell_date ?? "—"` |
| 笔数 | `sell_count` | 仅 `sell_count>1` 显示橙色 `{sell_count}笔` |
| 持仓天 | `holding_days` | `holding_days ?? "—"` |
| 卖出原因 | — | `(sell_count??0)>1 ? sells.map(s=>ue(s.sell_reason)) : ue(last_sell_reason)`，每个一行 |
| 盈亏(元) | `total_pnl` | non-null `${>=0?"+":""}${ot(total_pnl)}`，正红 `text-red-500`/负绿 `text-green-600`；null— |
| 收益率 | `total_return_pct` | non-null `${>=0?"+":""}${toFixed(2)}%`，正红/负绿 |

可排序表头带 `⇅`（未选）/`↑`/`↓`；`fe(n,i=2,r="")` 479 同 D；`ot(n)` 483 = `toLocaleString("zh-CN",{maximumFractionDigits:0})`。`tr` hover `#F7F7FA`，cursor pointer，`onClick` 行回调；有 `onRowClick` 时 `data-no-touch-selection`。空值/缺字段灰色；数字 tabular via classes.

**移动**（1597–1680）：排序 pills 映射 `[["total_return_pct","收益率"],["total_pnl","盈亏"],["holding_days","持仓天"],["buy_date","买入日期"]]`，`aria-label="按{中文}排序"`，同 key 翻转，新 key 默认 desc，显示当前 `↓/↑`。卡片 `<button aria-label="查看{name||symbol||该股票}交易K线">`：
- 头 `name||"—"` 蓝 + `symbol||"—"` 灰；副 `buy_date??"—" 买入 · 持仓 holding_days??"—" 天`；右上 total_return_pct≥0 红+绿负，两位+%，null—。
- 三格：`买入评分`=`D(score_on_buy,1)`；`买入仓位`=buy_pct?`toFixed(1)%`:"—"；`盈亏`=total_pnl? 正+ / K(total_pnl) : —，正红负绿。
- footer `ue(last_sell_reason)` + `查看K线 ›`；点击 `Z(s)`：`URLSearchParams({signal:s.signal_date ?? s.buy_date ?? "",buy:s.buy_date??"",buyPrice:s.buy_price!=null?String(s.buy_price):""})`，若有父 S 加 `sortKey`/`sortDir`，`navigate(routeBase/{runId}/kline/{symbol}?query)`。移动滚动手势由父容器样式。

**trade 前端引用字段**：`name,symbol,score_on_buy,signal_date,buy_date,buy_price,last_sell_date,sell_count,sells[{sell_reason,sell_price,sell_date,cumulative_return_pct,return_pct?}],holding_days,buy_pct,last_sell_reason,total_pnl,total_return_pct`。`total_*`、`holding_days`、`sell_count` 都由接口提供，前端只格式化/排序/直方图，不回算。

**daily 契约**：`{date,capital_after_close,positions_market_value,open_positions,in_active_wave,is_market_bull}`（`in_active_wave,is_market_bull` 按 `===1` 判断）。benchmark 响应 `{series:[{symbol,name,rows:[{date,nav}]}]}`，或退化单 `{symbol,name,rows}` 前端包装为 series；`sh000001/sh000852/ths883957` 是硬编码三标的。

### 6.7 回测 meta / benchmark 契约

```ts
GET /api/strategy-backtest/runs/{runId} → {
  run_id,run_timestamp,strategy_name,
  params:{initial_capital:number,start_date?:string,end_date?:string,...},
  stats:{total_return_pct,annualized_return_pct,max_drawdown_pct,win_rate_pct,trade_count,
    initial_capital,final_capital,realized_pnl,avg_return_pct,buy_days,
    avg_win_pct,avg_loss_pct,best_trade,worst_trade, ...},
  strategy_spec?:Spec
}
GET /api/strategy-backtest/runs/{runId}/benchmark → {series:[{symbol,name,rows:[{date,nav}]}]}
```

## 7. 回测交易 K 线 `/strategy-backtest/:runId/kline/:symbol`

### 7.1 装配与 API

`Jt`（567）→ `<_t fetchTrades:ct(=strategyBacktest.j 公共),routeBase:"/strategy-backtest",listTitle:"策略回测">`；`_t` 默认私有 `fetchTrades:ot(=d 私有),routeBase:"/backtest",listTitle:"回测记录",code?`。公共 `fetchTrades(runId)` 是 `GET /api/strategy-backtest/runs/{runId}/trades`（全量数组，无 symbol 过滤端点）。`useParams()` 取 `runId,symbol`。

Query：`buy=""`、`signal=signal??buy`、`buyPrice=parseFloat|null`、`idx=parseInt base10 or -1`、`sortKey=null`、`sortDir="desc"`。State：`trades=[]`,`listLoading=true`,`listError=null`,`activeIdx=idx>=0?idx:-1`,`symbol=d??""`,`chartData={symbol:d??"",freq:"daily",bars:[],hasMore:false,trade:null,signalDate:W,buyDate:B,buyPrice:ee}`,`signalDate,buyDate,buyPrice`、`tradeName`、`industry/concepts/hotConcepts/totalShares/circShares`、`barsLoading`、`chartError`、`freq="daily"`、limit、`kline_zigzag` 状态、pivots、移动抽屉开合。`N=code??runId`。

**全量 trades 首次加载**（221–228）：`N && fetchTrades(N).then(e=>{const s=We(e,sortKey,sortDir); setTrades(s); if(symbol) activeIdx=Ce(...)})`，catch Error.message||`加载失败`，finally loading=false。`We`（210–220）白名单：`score_on_buy, signal_date(signal_date??buy_date), buy_date, buy_pct, last_sell_date, holding_days, total_pnl, total_return_pct`；空值总排后；非白名单原序；只用于左栏显示顺序，不影响 fetch。

**同步 URL**（229–240）：重读 buy/signal/buyPrice/idx，`ne(symbol),le(signal),re(buy),oe(price)`；`Ce(trades,symbol,buy,signal,idx)`（75–80）：`idx>=0 && idx对应三者匹配`优先；否则 findIndex 精确 symbol+buy_date+signal_date（signal 缺省用 buy_date）；无精确则首个 symbol 匹配；无则 -1。priority idx→exact→symbol。activeIdx 用 exact 或 fallback idx 取 -1；limit 用 `we(signal)` 保底。

**选中 `M(e,s)`**（241–262）：从 `(s??trades)[e]` 取 trade；setActiveIdx=e、symbol、tradeName；signalDate=`r.signal_date??r.buy_date??""`、buyDate=`r.buy_date??""`、buyPrice=`r.buy_price??null`；按 signal date 距今天数调大 limit `ceil((daysSince+90)*5/7)+30`；构造 query `{signal,buy,buyPrice:String(r.buy_price)||"",idx:String(e)}` + 当前 sortKey/sortDir；`navigate(`${routeBase}/${encodeURIComponent(runId)}/kline/${encodeURIComponent(symbol)}?${query}`,{replace:true})`；`A(false)` 关抽屉。它不重新拉 trades，只切 bars。

**bars effect**（275–306）：依赖 `[symbol,limit,chartFreq,activeIdx,trades,buyDate,buyPrice,signalDate]`；AbortController。匹配 trade：`activeIdx>=0 && trades[activeIdx].symbol===symbol` → it；否则 find(symbol匹配 + (buyDate匹配 buy_date) + (signalDate匹配 signal_date??buy_date)) ?? null；`r=trade?.signal_date??trade?.buy_date??signalDate`, `u=trade?.buy_date??buyDate`, `l=trade?.buy_price??buyPrice`。`D=Ne(limit, freq==="daily" ? r||u : undefined, chartFreq, undefined, $())`（`Ne` 来自 KLineChartPane，负责计算实际请求的 limit/bars 窗口，这里不擅自推导内部公式）；`nt(symbol,D,chartFreq,signal,"qfq").then(b=>{chartData={symbol,freq:chartFreq,bars:b.bars,hasMore:b.bars.length>=D && D<5000,trade:i,signalDate:r,buyDate:u,buyPrice:l}; setTradeName(b.name); setIndustry(b.tdx_industry??null); setConcepts(b.tdx_concepts??null); setHotConcepts(b.hot_concepts??null); setTotalShares(b.total_shares??null); setCircShares(b.circ_shares??null);}).catch(setChartError{...})`；cleanup abort。

`nt`=main `ul`（2797–2810）：
```js
if (freq==="weekly") return ri(symbol,limit,signal,adjust);   // /weekly-bars?limit=...
if ("monthly") return si(...);                                 // /monthly-bars?limit=...
if ("30m") return pr(...);                                     // /thirty-minute-bars?limit=...
if ("60m") { const c=await pr(symbol,min(limit*2+2,cap),signal,adjust); return {...c,bars:ai(c.bars).slice(-limit)}; }
return Ht(symbol,limit,undefined,signal,adjust);                // /api/instruments/{symbol}/daily-bars
```
`qfq` 默认不写 `adjust`；非 qfq 各 bars URL 带 `adjust`；`daily-bars` 还可以 `end_date`/`constituent_turnover`，但本页面调用未传 end_date/turnover。`chartFreq`：`J` 为所选频率，`me=dt(S)`；`g = me && (J==="30m"||J==="60m") ? "daily" : J`（`dt` 为 pane 传入的判断函数，未在本 chunk 展开；满足该条件时 30m/60m 实际以日线请求）。初始 `limit` 由 `mt(g, () => g==="daily" ? we(w||k) : 180)` 给定：日线根据 signal/buy 日期估算，非日线 180。`chartData.freq` 是实际已加载频率；显示判断 `z=chartData.freq===g`，若 symbol 相同但 freq 未匹配则 `Z` loading，继续用旧 bars；`_e=chartError && symbol/freq 都匹配 ? message : null`。

**Zigzag**（318–343）：仅 `R(zigzagOn) && g==="daily" && symbol` 时 AbortController → `at(symbol,Ne(limit,signalDate||buyDate,g,undefined,$()),signal).then(r=>{setPivots(r.pivots); setZigzagFor({symbol,freq:g})})`，catch清空/置 null；`at`=main `pl`（2823）：`GET /api/instruments/{symbol}/zigzag?limit={limit}`。`R` 初值从 `localStorage.getItem("kline_zigzag")==="true"`（try/catch 失败 false）；`He()` toggle 后写同 key String(s)，catch 忽略。

### 7.2 布局与交互

根 `div.kline-backtest flex h-full min-h-0 flex-col overflow-hidden bg-white md:flex-row`。

1. **桌面左侧栏**：来自 `KLineFrequencySelector` 的 `R as ht`（可调宽侧栏组件）。props `panelId:"stock-list",label:"买卖明细",defaultWidth:256,minWidth:180,maxWidth:520,handleSide:"right"`；class `hidden h-full min-h-0 flex-col border-r border-slate-200 md:flex`。内部标题 `买卖明细`；副 `loading?"加载中…":共 N 笔  ↑↓ 切换`；滚动容器 ref；同移动列表项 `yt`。
2. **移动抽屉**：backdrop `kline-list-backdrop fixed inset-0 z-40 md:hidden` + `<aside className="kline-list-drawer fixed inset-y-0 left-0 z-50 flex w-72 ... md:hidden" ...>`，显示时 `translate-x-0`；标题 `买卖明细`、副 loading/`共 N 笔`、关闭按钮 `aria-label="关闭"`；列表滚动。headerLeft 菜单按钮 `aria-label="交易列表"` 点击 `A(true)`。
3. **列表项 `pt`**（91–153，memo）：`<button type=button data-idx p>`；激活 `bg-blue-50`，hover `hover:bg-slate-50`，`onMouseDown preventDefault`，`onClick onSelect`。内容：序号 `{idx+1}.`，蓝色 `font-mono {symbol}`，`name`；`{buy_date??"—"} → {last_sell_date??"持仓中"}`；`持 {holding_days??"—"} 天`；`buy_pct!=null`→`仓 {toFixed(1)}%`；`(sell_count??0)>1`→橙 `{sell_count}笔卖出`；`last_sell_reason`→`/ {ft(reason)}`；右侧 `total_return_pct>=0?红:绿`、`+/-toFixed(2)%` 或—；`score_on_buy!=null`→`{toFixed(1)}分`。列表空：`暂无交易记录`；加载/错误态。组件 key idx，memo 比较 trade/idx/active。
4. **移动顶部** `role=group aria-label="回测交易切换"` class `... md:hidden`：grid 2 列；`上一个` 按钮 `onClick f-1` disabled `f<=0`，`下一个` `onClick f+1` disabled `f<0||f>=len-1`；各带 icon；下方为图表。`Ve/Ge` 用 `M(index)`。
5. **主图 `xt`**（KLineChartPane 的 `K`）props 见源 483–563：
```text
instrumentType:null, symbolCode:F, headerLeft:移动列表按钮 + 面包屑p/分隔/y(格式化)/, 
headerCenter: name/symbol + 选中 trade badges,
freq:g, chartFreq:Q, onFreqChange:ze, hideIntraday:me, limit:T, onLimitChange:q,
showZigzag:R&&O, onToggleZigzag:He, bars:z||Z ? v.bars : [], 
pivots:R&&O&&zigzagFor matches ? Oe:[], markers:O?Y:[], focusDate:O?signalDate||buyDate:undefined,
loading:Ke||Z, error:_e, sector/concepts/hotConcepts/totalShares/circShares,
aiBriefEnabled:false, financialAnalysisEnabled:true, showWatchlist:false,
mobileActionBarEnabled:false, onRequestMore:()=>q(e=>min(5000,max(e,v.bars.length)+250)),
hasMore:z&&F===S&&v.hasMore
```
回测页关闭自选/AI brief/移动操作条等通用 K 线能力，只复用图表。`headerLeft`：`p`（listTitle，公共页为 `策略回测`）可点击 `h(n)` 导航到 `routeBase` 列表页；后面若 `runId=y` 存在，显示格式化 `Xe`（`L=y??""`, `L.length>=15 ? `${slice(0,4)}-${slice(4,6)}-${slice(6,8)} ${slice(9,11)}:${slice(11,13)}` : L`），桌面可点击 `h(`${routeBase}/${encodeURIComponent(y)}`)` 回该次回测详情。`headerCenter` 第一行 `tradeName||symbol` + symbol；橙色 badge（有 buy_date & buy_price）：`选 {signalDate||buyDate} / 买 {buyDate} @ {buyPrice.toFixed(2)}`，`buy_pct` 则附 `{toFixed(1)}%仓`；蓝色 badge（每条 sells 有 sell_date & sell_price）：`卖{该 trade.sells.length>1 ? 卖出序号(从1起) : ""} {sell_date} @ {sell_price.toFixed(2)}`，若有 `return_pct` 追加 ±两位%、红涨绿跌；合计 `合计 {total_return_pct sign}{toFixed(2)}%`（红绿）。
6. **Markers `Y`**（358–380）：买入：条件 `buyDate && buyPrice`，label=`trade?.buy_pct!=null ? "买 "+buy_pct.toFixed(0)+"%" : "买"`，`{date:buyDate,type:"buy",price:buyPrice}`。卖出：`trade?.sells` 每条 `sell_date && sell_price`，label=`cum=sell.cumulative_return_pct`，若 nonnull `卖 ${cum>=0?"+":""}${cum.toFixed(1)}%` else `卖`；`{date:sell_date,type:"sell",price:sell_price}`。只当 `O = Q==="daily" && (z||Z)` 才传 markers 与 pivots；否则空数组。
7. **导航**：`bt({itemCount:trades.length,selectedIndex:activeIdx,onSelectIndex:M})` 是方向列表导航 hook（↑↓）；effect 在 `!loading && activeIdx>=0` 时找 `[data-idx]` `scrollIntoView({block:"center"})`。

### 7.3 K 线页契约与边界

```ts
GET /api/strategy-backtest/runs/{runId}/trades → BacktestTrade[] // §6.6
GET /api/instruments/{symbol}/daily-bars?limit=N → {name,bars,tdx_industry?,tdx_concepts?,
  hot_concepts?,total_shares?,circ_shares?,...}
// weekly-bars / monthly-bars / thirty-minute-bars 同 limit（非 qfq 加 adjust）
GET /api/instruments/{symbol}/zigzag?limit=N → {pivots:[...]}
```
K 线 `bars` 字段及具体绘制在通用 `KLineChartPane` 内，本文只追到此 chunk 的 props 消费，不臆测 candle 结构。回测 K 线页只依赖公共回测 trades 与通用行情 API，不使用私有 backtest 路径。`total_return_pct` 展示用，`return_pct` 用于每个 sell badge；`cumulative_return_pct` 用于卖出 marker——二者不混用。

## 8. API 汇总

| 页面/场景 | 公共请求 | 触发与说明 |
|---|---|---|
| `/strategies` | `GET /api/strategies/cards` | Provider 挂载/轮询；无筛选参数；返回 `{cards}`；策略凭据 omit、Authorization "" |
| `/strategies/:id`、`/trades` | `GET /api/strategies/cards/{id}?view=page` | Provider 首次/60s 可见轮询；原始 detail 再包 `{detail}` |
| rotation 补报价 | `GET /api/strategies/cards/{id}?view=page&quote_symbol={symbol}` | 缺行情；读 `rotation_quotes[symbol]`/`quotes` |
| `/strategy-backtest` | `GET /api/strategy-backtest/runs` | 列表挂载取全部 |
| `/strategy-backtest/:runId` | base `/runs/{id}`、`/trades`、`/daily`、`/benchmark` | 并行取；benchmark 可降级空，其他任一失败整页错误 |
| 回测 K 线 | `/api/strategy-backtest/runs/{id}/trades` + `/api/instruments/{symbol}/daily-bars`/周/月/30m/60m + `/zigzag` | 进入取全 trades；选 symbol/frequency/limit 重取 bars；zigzag 仅日线且用户开 |
| 私有默认模式 | `/api/backtest/runs...` + `/api/backtest/b1-factor-labels` | 无公开路由；仅默认 props/组件复用；公共页不用 |

## 9. 不能从公开前端证明的部分

1. 服务端指标真实公式/口径：回测 `stats.*`（回撤符号、年化 ACT/365 等）、胜率是否含未平仓、Sharpe 无风险假设；前端仅 `le/D/K` 显示。策略 `annual_risk` 明确由 API 提供，不是客户端从 trades 算。
2. `history.nav`、`etf_history.buy_hold_nav` 的基准/复权/交易日历/费用生成；`temperature_reconstructions` 的温度和 EMA3；AMC/KDJ 指标算法——服务端或其他 chunk，前端只消费结果。
3. `rotation_quotes` 每条对象除日期/报价及 `quotes` 外完整结构；`market_charts` 各对象除已读字段外完整 schema；`strategy_spec` 未渲染字段。
4. `/api/instruments/{symbol}/zigzag` 的 pivot 元素 schema、KLineChartPane 内部针对 bars/pivots/markers 的绘制实现；本报告只追到 props 边界，未把其它页面的 AI/财务/自选能力误归给回测页。
5. 前后端对 `null`/空串/缺字段的业务默认；前端有 `??`/`—` 防御，不代表服务端填值规则。`min===max` 的直方图边界等仅描述了代码行为，而非产品预期。

**关键可复用字符串索引**：`策略复现细节`、`因子与权重`、`打分项（直接贡献分值）`、`条件阈值项（触发/分段参数）`、`执行流程`、`买入策略`、`仓位控制`、`卖出策略`、`风险与局限说明`、`量化回测数据重要提示与局限性声明`、`更多回测指标`、`净值曲线`、`买卖明细（`、`每笔交易盈亏金额分布（元）`、`每笔交易盈亏比例分布（%）`、`暂无交易数据以生成直方图`、`无百分比数据`、`暂无日度数据`、`定位买点`、`查看全部 `、`交易记录`、`年度表现`、`查看指标计算方式`、`指标说明`、`回测交易切换`、`上一个`、`下一个`、`kline_zigzag`、`backtest.nav.*`。
