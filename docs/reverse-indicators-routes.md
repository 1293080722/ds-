# 原站公开 bundle 逆向：路由/子视图/权限 + 11 个市场指标

> 详细证据报告。第一部分：路由、导航、每日看盘/AI/选股/自定义选股/财务分析/深度研究等子视图与权限；第二部分：指标模块（11 个指标的路由 slug、端点、参数、返回字段、计算与显示逻辑、颜色、图表、表格、下钻）。

# 逆向分析：原站公开 minified JS 的路由、子视图与指标模块

> 范围：仅分析 `touzikexue-clone/_research/` 下已保存的原站**公开静态前端 bundle**（`*.js`，含 `main-Bxc8lpVn.js`、`IndicatorPage-Bus2YC57.js`、`marketTemperatureSeries-6QORSNkG.js`、`marketTemperature-VyuAgvlR.js` 及全部可发现的 lazy chunk）。未访问、未修改任何私人数据或需要凭据的 API；以下所有端点、字段、权限提示均为静态代码事实，而非运行时抓包。
> 证据文件：`_research/api-inventory.txt`（端点→chunk 自动清单）、`_research/_revwork/routes-config.json`（从 main 内嵌 JSON 提取的 65 条路由）、`_research/_revwork/*.pretty.js`（格式化源码）、`_research/_revwork/part_indicators.md`（指标细节，本文件第二部分即其全文）。
> 注意：minified chunk 均为单行，本文对 chunk 的行号引用通过**格式化后的 `_revwork/*.pretty.js`** 或符号/字符串名定位；下文的 `IndicatorPage.pretty.js:NNNN` 等均可在 `_research/_revwork/` 复核。

---

# 第一部分：页面路由、参数、子视图与权限

## A.0 路由来源与守卫（main-Bxc8lpVn.js）

- `main.pretty.js:1315` 附近 `const yt=JSON.parse('[...]')`：应用的全部路由表，共 **65 条**。字段：`path, page, props, access, metadata{title, description, indexable, noindexPaths?}`。其中 `access:"public"` 61 条、`access:"authenticated"` 4 条；**没有任何一条** `access:"internal"`（守卫代码存在，但当前路由表未使用）。
- 渲染循环 `main.pretty.js:4072-4089`：按 `yt` 逐条 `React.lazy` 加载页组件并展开 `props`。`page==="KLinePage" || page==="FinancialAnalysisPage"` 时外层包 `yo`（见下）；`access==="internal"` 包 `Ji`；`access==="authenticated"` 包 `Yi`；其余直接渲染；最后的 `path:"*"` 落 `NotFoundPage`。
- `Yi`（`main.pretty.js:3491-3508`）：`useAuth().me()` 返回 `{user, loading}`；`loading` 渲染 `null`；有 `user` 渲染 children；否则 `<Navigate to="/login" state={{from: location}} replace/>`。即 **authenticated 路由未登录会被重定向到 /login**，登录后从 `location.state.from` 回跳。
- `Ji`（`main.pretty.js:3509-3529`）：`user.role !== "internal"` → `<Navigate to="/screener" replace/>`；未登录 → `/login`。目前无路由触发。
- `yo`（`main.pretty.js:163121` 附近）：K 线/财务分析页的 symbol 校验包装：只接受 `000001.SH/SZ/BJ` 这类映射（`go={SH:/^6/, SZ:/^(?:00[0-3]|30)/, BJ:/^(?:4|8(?!10)|920)/}`），不匹配则按原路径渲染以展示错误。
- `KLinePage`：`/kline`（无 symbol）与 `/kline/:symbol`（`股票行情与 AI 简报`）同一组件；`FinancialAnalysisPage`：`/financial/:symbol`。
- **默认重定向 / 兼容路由**（都是 `public`）：
  - `/` → `HomeRedirect` → `/ai`（`main.pretty.js` `function ko`）。
  - `/indicators` → `IndicatorsRedirect` → `/indicators/market-temperature`（`Eo`）。
  - `/screener` → `ScreenerDefaultRedirect` → `/screener/<bo()>`（`vo`）。`bo()`：读 `localStorage["screener_last_strategy"]`，若符合 `/^strategy-[a-z0-9][a-z0-9-]*$/` 且不等于 `"strategy-low-value-reversal"` 则用它，否则用默认 **`"strategy-b1"`**（常量 `Nr="strategy-b1"`, `Cs="screener_last_strategy"`，`main.pretty.js:163121-163201`）。另有 `noindexPaths:["/screener/strategy-tail"]` 说明 `strategy-tail` 是曾用的策略 slug；`strategy-low-value-reversal` 为更早的默认策略（现已不沿用）。
  - `/daily-watch/sectors` → `LegacySectorListRedirect` → `/sector-heatmap?...&view=list`。
  - `/sector-heatmap/:sectorType` → `LegacySectorHeatmapRedirect` → `/sector-heatmap?...&view=blocks&type=:sectorType`。
  - `/quant-research`、`/quant-research/:id` → `LegacyQuantResearchRedirect` → `/research`、`/research/:id`（`To`? `wo`/`go`? 见 main）。
  - `/research`、`/research/:id` 的组件 `ArticleListPage`/`ArticleDetailPage` 也从 `QuantResearchPage-C-e8KctU.js` 懒加载（main 中 `import("./QuantResearchPage-C-e8KctU.js").then(e=>({default:e.ArticleListPage / e.ArticleDetailPage}))`）。

## A.1 65 条路由全表

| # | 路径 | 页面组件 (chunk) | 权限 | 标题 / 说明要点 |
|---|---|---|---|---|
| 1 | `/custom-screener/kline` | CustomScreenerKLinePage | **authenticated** | 自定义选股K线 · 查看自定义选股结果的K线列表 |
| 2 | `/custom-screener` | CustomScreenerPage | public（页面内要求登录才可设置/运行/保存） | 自定义选股 · 组合技术指标筛选标的 |
| 3 | `/login` | LoginPage | public | 登录 · 登录投资科学账户 |
| 4 | `/` | HomeRedirect → /ai | public | AI 日报 |
| 5 | `/ai` | DailyAnalysisPage | public | AI 日报 · 每日盘前、午盘与盘后 AI 市场分析 |
| 6 | `/ai/events` | MajorEventsPage | public | 市场大事 · 宏观政策、重要会议、财报与市场事件 |
| 7 | `/ai/industry` | IndustryAnalysisPage | public | 行业分析 |
| 8 | `/ai/industry/:industryKey` | IndustryAnalysisPage | public | 行业分析（某产业） |
| 9 | `/ai/stock-research` | StockResearchPage | public | 股票研报 |
| 10 | `/ai/stock-research/:symbol` | StockResearchPage | public | 股票研报（某股票） |
| 11 | `/ai/research-assistant` | ResearchAssistantPage | public（对话需登录） | 投研助手 |
| 12 | `/daily-watch` | DailyWatchPage | public | 每日看盘（默认 `tab:"watch"`） |
| 13 | `/daily-watch/sectors` | LegacySectorListRedirect | public | → `/sector-heatmap?...&view=list` |
| 14 | `/daily-watch/limit-wall` | LimitWallPage | public | 涨停 · 连板天梯、晋级率、涨停与炸板个股及题材分布 |
| 15 | `/daily-watch/limit-up` | LimitWallPage | public | 涨停（别名） |
| 16 | `/daily-watch/limit-down` | DailyWatchPage（`props:{defaultTab:"limit_down"}`） | public | 跌停股 |
| 17 | `/daily-watch/convertible-bonds` | ConvertibleBondWatchPage | public | 可转债看盘 |
| 18 | `/daily-watch/us` | OverseasDailyWatchPage（`props:{market:"US"}`） | public | 美股每日看盘 |
| 19 | `/daily-watch/hk` | OverseasDailyWatchPage（`props:{market:"HK"}`） | public | 港股每日看盘 |
| 20 | `/daily-watch/index` | MarketIndexKLinePage | public | 每日看盘（指数） |
| 21 | `/daily-watch/index/:symbol` | MarketIndexKLinePage | public | 每日看盘（某指数） |
| 22 | `/daily-watch/limit-up/kline` | LimitKLinePage（`props:{limitType:"limit_up"}`） | public | 涨停股 |
| 23 | `/daily-watch/limit-down/kline` | LimitKLinePage（`props:{limitType:"limit_down"}`） | public | 跌停股 |
| 24 | `/sector/:type` | SectorKLinePage | public | 板块行情（行业/概念/热门…） |
| 25 | `/sector/:type/:symbol` | SectorKLinePage | public | 板块行情（某板块） |
| 26 | `/sector/:type/:sectorSymbol/stock/:symbol` | SectorStockKLinePage | public | 板块行情（板块内个股） |
| 27 | `/hot-concept` | SectorKLinePage | public | 热门概念 |
| 28 | `/hot-concept/:symbol` | SectorKLinePage | public | 热门概念 |
| 29 | `/hot-concept/:sectorSymbol/stock/:symbol` | SectorStockKLinePage | public | 热门概念 |
| 30 | `/sector-heatmap` | SectorHeatmapPage | public | 板块热度（列表/块模式） |
| 31 | `/sector-heatmap/:sectorType` | LegacySectorHeatmapRedirect | public | → `/sector-heatmap?...&view=blocks&type=:sectorType` |
| 32 | `/screener` | ScreenerDefaultRedirect | public | → `/screener/<last_strategy｜strategy-b1>` |
| 33 | `/screener/kline` | ScreenerKLinePage | public | 选股（策略选股结果 K 线列表） |
| 34 | `/financial/:symbol` | FinancialAnalysisPage | public | 财务分析 · 财务质量、估值、分红与关键经营指标 |
| 35 | `/screener/:strategy` | ScreenerPage | public（页面内部分功能需登录/会员） | 选股（策略页，slug 动态） |
| 36 | `/kline` | KLinePage | public | K线 |
| 37 | `/kline/:symbol` | KLinePage | public | 股票行情与 AI 简报（游客可读简报范围内） |
| 38 | `/watchlist` | WatchlistPage | public（页面内要求登录后查看自选股） | 自选股 |
| 39 | `/strategies` | StrategiesPage | public | 策略 · 盘后信号、模拟持仓与每日净值 |
| 40 | `/strategies/:strategyId` | StrategyTrackingDetailPage（`StrategyDetails-BYJaCu7Y.js`） | public | 策略详情 |
| 41 | `/strategies/:strategyId/trades` | StrategyTrackingTradesPage（同 chunk） | public | 交易记录 |
| 42 | `/strategy-backtest` | StrategyBacktestListPage | public | 策略回测 |
| 43 | `/strategy-backtest/:runId` | StrategyBacktestDetailPage | public | 策略回测详情 |
| 44 | `/strategy-backtest/:runId/kline/:symbol` | StrategyBacktestKLinePage | public | 策略回测 K 线 |
| 45 | `/indicators` | IndicatorsRedirect | public | → `/indicators/market-temperature` |
| 46–56 | `/indicators/…` 十一条（见 B.0 路由顺序） | IndicatorPage | public | 市场指标 / 国家队持仓 / A股市值/GDP比（巴菲特指标）/ 融资余额 |
| 57 | `/profile` | ProfilePage | **authenticated** | 个人信息 |
| 58 | `/profile/change-password` | ChangePasswordPage | **authenticated** | 修改密码 |
| 59 | `/agent-credit` | AgentCreditPage | **authenticated** | AI额度 |
| 60 | `/membership` | MembershipPage | public | 会员中心 |
| 61 | `/research` | ArticleListPage（QuantResearchPage chunk） | public | 深度研究（公开目录：标题、摘要、发布日期） |
| 62 | `/research/:id` | ArticleDetailPage（同 chunk） | public 路由，内容高级会员 | 高级会员深度研究文章 |
| 63 | `/quant-research` | LegacyQuantResearchRedirect | public | → `/research` |
| 64 | `/quant-research/:id` | LegacyQuantResearchRedirect | public | → `/research/:id` |
| 65 | `/about` | AboutPage | public | 关于 |

**头图/顶部、底部、抽屉链接**
- 移动底部 Tab（`main.pretty.js:636-650`，`Xr`）：`/watchlist` 自选、`/daily-watch` 看盘、`/ai` 投研、`/screener` 选股、`/indicators` 指标。
- 更多/抽屉菜单（`main.pretty.js:651-686`，`Yr`）：`/ai` AI投研、`/daily-watch` 每日看盘、`/screener` 选股、`/sector-heatmap` 板块热度、`搜索`（`path:null` 仅触发搜索弹层，无路由）、`/watchlist` 自选股、`/indicators` 指标、`/research` 深度研究、`/strategies` 策略、`/strategy-backtest` 策略回测、`/membership` 会员中心、`/about` 关于我。
- `it(pathname)` 把路径映射到上述底部 Tab 高亮：watchlist→/watchlist；indicators→/indicators；daily-watch|sector-heatmap|sector|hot-concept→/daily-watch；screener|custom-screener→/screener；ai|research|strategies|strategy-backtest→/ai；否则不高亮。`/screener` 前缀也匹配 `/custom-screener` 的判定见 `Jr`。
- "关于我"入口 `main.pretty.js:2581` → `/about`。main 中未见独立 footer DOM（搜索 `免责声明/ICP/隐私` 无结果），免责声明只在 About/Membership/各 AI 页脚内。
- 返回行为 `Mt()`：历史栈含 `/`, `/ai`, `/daily-watch`, `/screener`, `/watchlist`；指标子页带 `state.indicatorTab` 时返回 `/daily-watch`，否则 `/indicators/market-temperature`；详情页返回对应一级栏目。

## A.2 每日看盘（/daily-watch）子视图与参数

**来源**：`DailyWatchNavigation-CMQ_7cyk.js`（导航）+ `DailyWatchPage--zxsiG1p.js`（看盘主页）+ 各独立页面 chunk + 路由 props。

- 顶部频道 Tab（`DailyWatchNavigation` 内 `b=[...]`，`aria-label="看盘日期选项"` 为日期条）：
  | page key | label | 路径 | 组件 |
  |---|---|---|---|
  | watch | 看盘 | `/daily-watch` | DailyWatchPage |
  | limit_up | 涨停 | `/daily-watch/limit-up`（别名 `/daily-watch/limit-wall`） | LimitWallPage |
  | limit_down | 跌停 | `/daily-watch/limit-down` | DailyWatchPage `defaultTab:"limit_down"`（只显示跌停视图） |
  | convertible_bonds | 可转债 | `/daily-watch/convertible-bonds` | ConvertibleBondWatchPage |
  | us | 美股 | `/daily-watch/us`（`props.market:"US"`） | OverseasDailyWatchPage |
  | hk | 港股 | `/daily-watch/hk`（`props.market:"HK"`） | OverseasDailyWatchPage |
  - 每个 Tab 下都有"最近交易日"日期选择：`<select id="daily-watch-date" aria-label="看盘日期">`（移动）/ 桌面 `role=tablist aria-label="看盘日期选项"` 的日期按钮；参数写入 URL query **`tradeDate=YYYY-MM-DD`**；`us/hk` 用 `us=… / hk=…` 拉交易日。`limit-wall` 页面读 `tradeDate`（`Me()` 组件 `e.get("tradeDate")`）。
- **看盘子页（`/daily-watch`，`market="CN"`）内部区块**（均在同一页，无独立路由）：
  1. 指数概览（`aria`/feature `指数概览`）：核心指数卡片 + "全部指数" 展开（URL 参数 **`indexes=all`** 切换；`useMemo` 过滤核心指数）；点击指数 → `/daily-watch/index/:symbol?tradeDate=…&market=…`（`MarketIndexKLinePage`）。
  2. 上证指数分时 + 涨跌分布（`盘中走势与涨跌分布`，feature scope `daily-watch-intraday`）：分时图、上涨/总数（`上涨/总数`）、涨停/跌停家数。
  3. 全市场成交额（`市场金额`、`全市场成交额`；`/api/daily-watch/market-amount`）。
  4. 市场温度卡片：显示 `市场温度` / "待解锁"（`解锁最新温度` → `/membership`）→ 链接 `/indicators/market-temperature`；带 `较前日` 与更新时间。
  5. 板块/行业概念涨跌榜（`行业/概念涨跌榜`、`板块涨跌榜`、移动端 `手机板块涨跌榜`）：Tab 为 **行业 / 概念 / 热门概念**（`label:"热门概念"|"行业"|"概念"`）；URL 参数：**`sectorType`** ∈ `hot|industry|concept`（不合法回退 hot）、**`sectorSide`** ∈ `gainers|losers`、**`sectorSort_<type>`**（排序列，如 `change_pct`/`amount` 等，注册于 `sectorRanking` chunk 的 `ae` 映射：`default/涨跌幅/成交额`）；榜单方向 `领涨/领跌`；参数由 `URLSearchParams` set 后 `navigate(..., {replace:true})`。点击榜单项进入 `/sector/:type[/:symbol]?tradeDate=…&sort=…&dir=…`；"查看全部行业和概念"→ `/sector-heatmap`（`查看全部`）；"查看全部热门概念" → `/hot-concept`。**资金流入（`资金流入 · 高级会员专享`）** 和 热门概念 为会员项。
  6. 热门概念榜（`热门概念榜`、`仅包含热门概念，不是全部概念`；`HotConceptTags`）；点击概念 → `/sector/hot/:symbol` 或 `/hot-concept/:symbol`。
  7. 涨停/跌停入口：`涨停` Tab、`跌停`；跌停股列表点击 → `/daily-watch/limit-down/kline?symbol=…&tradeDate=…&sortKey=…&sortDir=…`；涨停 → `/daily-watch/limit-up/kline`（参数同样 `symbol/tradeDate/sortKey/sortDir`）。查看涨停详情等链接 `/kline/:code?tradeDate=`。
  8. 热门概念/板块行内点击 → 具体 `/sector/...` 页面（SectorKLinePage）。
- **涨停页 `LimitWallPage`**（`/daily-watch/limit-up`、`/limit-wall`；props 无）：按交易日展示连板天梯、晋级率、涨停与炸板个股、题材分布；读 `tradeDate`；个股链接 `/kline/:code?tradeDate=`；数据端点 `/api/daily-watch/limit-wall`（api-inventory）。
- **跌停视图**：`DailyWatchPage` 带 `defaultTab:"limit_down"`，隐藏看盘 Tab 内容，仅涨跌停列表（`limit_down`）。
- **跌停/涨停 K 线页 `LimitKLinePage`**：`/daily-watch/limit-up/kline`（`limitType:"limit_up"`）、`/daily-watch/limit-down/kline`（`limitType:"limit_down"`）；读 `symbol/tradeDate/sortKey/sortDir`（由跌停页跳转时写入）；可选排序列表。
- **可转债看盘 `ConvertibleBondWatchPage`**：读 `tradeDate`；端点 `/api/convertible-bond-watch?…`（`convertibleBonds-DAuE3toN.js`）、`/api/convertible-bonds/…`；展示可转债涨跌、成交、溢价率、强赎公告等（说明文字）。
- **美股/港股 `OverseasDailyWatchPage`**：`props.market:"US"|"HK"`；读 `tradeDate`；板块链接 `/sector/:type/:symbol?market=us|hk&tradeDate=`；端点 `/api/daily-watch/overseas?…`。
- **指数 K 页 `MarketIndexKLinePage`**：`/daily-watch/index`（无 symbol 时可能默认首指数）与 `/daily-watch/index/:symbol`；读 `tradeDate`、`market`（由看盘指数卡跳转写入）。
- **相关板块路由**：
  - `/sector-heatmap`：`SectorHeatmapPage`；查看与导航 `/daily-watch/sectors` → 加 `view=list`；`/sector-heatmap/:sectorType` → `view=blocks&type=:sectorType`。页面说明：切换列表与块模式，查看热门概念、行业和概念的涨跌、资金流向与板块热度（`view=blocks|list`, `type=hot|industry|concept`，旧参数）。
  - `/sector/:type`、`/sector/:type/:symbol`（`SectorKLinePage`）与 `/sector/:type/:sectorSymbol/stock/:symbol`（`SectorStockKLinePage`）。`type` 为 `industry|concept|hot`（hot 亦可走 `/hot-concept`）。从每日看盘进入时带 `tradeDate`（us/hk 另加 `market`），从板块榜带 `sort/dir`，还可见 `view=members` 成员 Tab。
  - `/hot-concept`、`/hot-concept/:symbol`、`/hot-concept/:sectorSymbol/stock/:symbol` 同上组件（SectorKLinePage/SectorStockKLinePage）。
- 每日看盘的数据端点（`dailyWatch-WR330bQJ.js`、api-inventory）：`/api/daily-watch`（`?tradeDate` 等）、`/api/daily-watch/trade-dates?market=cn|us|hk`、`/api/daily-watch/index-snapshots`、`/api/daily-watch/limit-stocks`、`/api/daily-watch/market-amount`、`/api/daily-watch/overseas`、`/api/daily-watch/sector-list`、`/api/daily-watch/sector-rankings`、`/api/daily-watch/limit-wall`；`marketTemperature-VyuAgvlR.js` 的 `At(60, tradeDate, {anonymous:!user, includeIndexBars:false})` 提供市场温度卡。具体 query 由 `dailyWatch-WR330bQJ.js` 的 `jt/vt/wt/Nt` 拼装。

## A.3 AI 投研五个子栏（`/ai/*`）

**导航数组**：`DailyAnalysisNav-BcF9PmXN.js` 的 `m=[...]`，`nav aria-label="分析频道"`；桌面横排五项、移动端 `grid-cols-5`，页面顶部还有 `投研入口` 卡片（`DailyAnalysisPage` 内）链接其他栏目。

| 顺序 | 名称 | 路径 | 描述（导航副标题） | 组件 chunk |
|---|---|---|---|---|
| 1 | 每日分析 | `/ai`（`end:true`） | 盘前 · 午盘 · 盘后 | DailyAnalysisPage-C6s-w8Ck.js |
| 2 | 股票投研 | `/ai/stock-research` | 公司 · 估值 · 跟踪 | StockResearchPage-C14d_sad.js |
| 3 | 投研助手 | `/ai/research-assistant` | 提问 · 分析 · 对话 | ResearchAssistantPage-2umPKdNV.js |
| 4 | 重磅事件 | `/ai/events` | 议息 · 政策 · 财报 | MajorEventsPage-CyILb7DB.js |
| 5 | 产业分析 | `/ai/industry` | 趋势 · 链条 · 机会 | IndustryAnalysisPage-B4HlIgDf.js |

**① 每日分析 `/ai`（AI 日报）**
- Query 参数（`DailyAnalysisPage` `we()`/`xe({phone,requestedDate,requestedPeriod})`）：**`daily`** = 交易日 `YYYY-MM-DD`，特殊值 **`latest`** → 取最新（`requestedDate: l==="latest"?null:l`）；**`period`** = 报告时段 `analysis_type`。链接格式：`/ai?daily=<trade_date>&period=<analysis_type>`（`new URLSearchParams({daily:p.trade_date, period:o.analysis_type})`）。
- 报告时段 Tab：`盘前`、`午盘`、`盘后`（字符串列表）。日期选择 `分析日期`（`aria-label="分析日期选项"`）与显示"最近交易日"。
- 页面区块：`市场日报`/"最新日报"卡片（`查看日报` → 带 daily+period 的链接）、`投研动态`/`投研入口`（链接 `/ai/stock-research`、`/ai/industry`、`/ai/events`、`/ai/research-assistant`、`/research`、`/strategies`）、`分析内容`（Markdown 渲染，加 disclaimer "本页面内容由 AI 生成，仅供信息参考，不构成任何投资建议或收益承诺…"）。
- 会员/权限：存在 `高级会员专享` 字样（部分日报仅会员）；API 返回后由组件控制。空态："该交易日暂无分析内容"/"暂无已发布日报"。
- 端点：`/api/daily-market-analyses/${id}?_ts=`、`/api/daily-market-analyses/dates?limit=`（`dailyMarketAnalysis-CyE8qltq.js`）；另 `/api/major-market-events`（同文件，重磅事件用）。

**② 股票投研 `/ai/stock-research`、`/ai/stock-research/:symbol`**
- 列表/搜索页（无 symbol）：搜索股票代码或名称（"搜索股票，查看或生成深度研报"/"最近生成的研报"/"最近研报"列表、`选择最近研报`）；点击进入 `/ai/stock-research/:symbol`（`encodeURIComponent(symbol)`）。
- 详情页 `/ai/stock-research/:symbol`：读 query **`report_id`**（`Number.isInteger(z)&&z>0` 时取作指定历史版本；链接形如 `/ai/stock-research/${symbol}?report_id=${report.id}`，切换版本时 `URLSearchParams.set("report_id")`）。同页链接：`/kline/:symbol`（查看K线）、`/financial/:symbol`（财务数据）、"历史版本"、返回。
- 功能：AI 深度研究报告（Markdown、证据待核验、模型选择、生成进度、研报生成按钮）；**生成研报需登录**（"登录后可查看点数并生成研报"/"请先登录，再生成研报"）并消耗 **AI 点数/额度**（余额不足提示："AI 额度不足，请补充额度后再生成"、本次暂占/点数/成功后按实际用量结算）；"生成的研报将公开展示"。游客可阅读已公开研报（路由 `public`）。
- Chunk：`StockResearchPage-C14d_sad.js`；端点未含 `/api/` 字面量（经主包助手，api-inventory 未列；生成/研报接口位于 helper 调用内）。

**③ 投研助手 `/ai/research-assistant`**
- `ResearchAssistantPage-2umPKdNV.js`。需登录："登录后即可使用私人对话、历史记录与多种投研角色"。AI 额度不足提示 "Agent 额度不足，请补充额度后再发送。"
- 页面结构/子视图：左侧"投研角色列表"（内置角色只读，"投研角色"面板；可"创建自定义角色/编辑/启用停用/删除（确认删除）"），"最近对话/历史对话"侧栏，主区对话（Markdown、深度思考/思考过程、联网开关、对话模型列表、参考内容、停止生成、额度显示"剩余额度/刷新剩余额度"），`新对话`。非功能文案："有问题，尽管问，Shift + Enter 换行"。
- 端点（chunk 内字面量）：`/api/research-assistant/config`、`/api/research-assistant/roles`、`/api/research-assistant/roles/${id}/enabled`、`/api/research-assistant/conversations`、`/api/research-assistant/conversations/${id}`、`/api/research-assistant/conversations/${id}/messages`。

**④ 重磅事件 `/ai/events`**
- `MajorEventsPage-CyILb7DB.js`。事件时间表：`重磅事件时间表`；Tab **`已发生` / `未发生`**（`暂无已发生事件`/`暂无未发生事件`），另一视图 `未来` / `过去`；事件类型筛选（`事件类型筛选`）：`全部、央行、宏观、政策、产业、航天、财报`（另有 `预披露`）；事件时间范围筛选（`事件时间范围`）；说明："均为北京时间，未来含刚发生 24 小时内的事件，过去仅展示近 7 天"；时段标注 `美股盘前/美股盘后/交易时段待定`。外链在新窗口打开。端点 `/api/major-market-events?_ts=`（在 `dailyMarketAnalysis-CyE8qltq.js`）。

**⑤ 产业分析 `/ai/industry`、`/ai/industry/:industryKey`**
- `IndustryAnalysisPage-B4HlIgDf.js`。列表/详情同页：无 key 时"请选择产业查看最新研究报告"/"产业目录/选择产业/产业目录（关闭产业目录）"；带 `industryKey` 时 GET `/api/industry-analyses/${encodeURIComponent(key)}?history_limit=10&_ts=`；目录 GET `/api/industry-analyses?_ts=`；链接 `/ai/industry/${key}`（`encodeURIComponent`）。
- 展示：最新产业研究报告、研究观点（研究判断/景气方向/产业阶段/观察周期/置信度/生成时间）、产业分类、按产业链方向快速查找；免责声明"产业研究由 AI 生成，仅供信息参考，不构成投资建议…"。

## A.4 选股：策略、默认重定向、全部策略从何而来

- 路由：`/screener` → `ScreenerDefaultRedirect` → `/screener/<last_strategy>`；`/screener/:strategy` → `ScreenerPage-CEs8fv3F.js`；`/screener/kline` → `ScreenerKLinePage-Ckzq5lNj.js`（选股结果 K 线列表）。
- **"所有策略"不在 bundle 中硬编码**：策略目录是服务端数据。端点来自 `IndustryConceptFilter-BXZ0-30K.js` 的 api-inventory：`/api/screener/strategies`、`/api/screener/factor-dims`、`/api/screener/industry-concept-options`、`/api/screener/${encodeURIComponent(strategy)}`（页面切换策略时按 slug 拉详情）；另有 `main-Bxc8lpVn.js` 的 `/screener/strategy-tail`（noindex 路径，旧策略 slug）。策略卡片/追踪列表来自 `index-FLtMS7gM.js` 的 `/api/strategies/cards`、`/api/strategies/cards/${encodeURIComponent(id)}`。
- 静态可确认的 slug 规则与默认：`strategy-b1`（当前默认 `Nr`，即 B1 策略）、`strategy-tail`（历史默认/已下线，列在 noindexPaths）、`strategy-low-value-reversal`（更早默认，已被 `Ps(e)` 排除）。slug 正则 `/^strategy-[a-z0-9][a-z0-9-]*$/`。要列出全部 `strategy-*` 名称需请求运行时 `/api/screener/strategies`（不属静态分析范围）。
- **`ScreenerPage`（某策略）功能/子视图**（字符串来自 chunk）：
  - 头部"当前选股策略 / 切换策略（选择策略菜单） / 策略简介 / 策略参数 / 策略说明（展开/收起）/ 切换"；"执行记录: <某批次> / 选股批次"（`选股批次` 下拉/切换）；"运行时间：<…> / 完成 / 加载失败 / 数据更新中"。
  - 选股结果表：`代码`（名称）、`行业`、`选股后涨幅`（单日/区间？以 API 为准）、`多因子匹配度`（"当前预设的多因子匹配度名次"）、`财务评分/财务打分`、`估值评分/估值打分`、`量能/换手率` 等；表格支持排序（升序/降序、`切换排序方向`、`默认顺序/恢复默认评分排序`）、"下载股票列表"（CSV）、"股票排序/股票范围/股票池"、`筛选`（`调整筛选条件`/`已设置筛选条件`）、`股票`/`行业`/`说明` 子列。命中个股 → 可能跳 `/screener/kline` 或 `/kline/:symbol`（chunk 内`.
  - `选股批次`/"选股后表现"：统计"按当前筛选列表中有有效选股后涨幅的股票统计；涨幅大于 0 计为获胜，持平计入样本，缺失值不参与统计" + `胜率`、`平均涨跌幅`、`选股后` 等。
  - **策略参数（静态可见的筛选项/阈值文案，用于说明某策略的参数面板可配置）**：`短期均线≥长期均线×`（短期均线与长期均线比例下限）、`收盘价≥长期均线×`（收盘价与长期均线比例下限）、`KDJ均线过滤设置`（`短期≤`、`长期≥`、`KDJ均线过滤`）、`KDJ-J 上限`（"J值上限，越低越严格 (-20~20)"）、`年化波动率上限`、`最低流通市值`（"流通市值≥" 亿元）、`近一年日均成交额前 80%`（"历史结果 · 近一年日均成交额前 80%"）等；这些随策略 API 参数定义动态渲染。
  - **股票范围/股票池**（`screenerSortPreference-D7ad7UJF.js` 中选项）：`全部 / 主板（沪深主板 60/00）/ 创业板（30）/ 科创板（688）/ 北交所（4/8/920…）`、`包含ST`；筛选单选项 `必须同时选择板块`。`股票排序` 字段如 `多因子匹配度`、`选股后涨幅`、`财务评分`、`估值评分` 等。
  - **行业与概念筛选**（`IndustryConceptFilter-BXZ0-30K.js`）：`行业筛选`/`概念筛选`；模式 `仅看概念/排除概念`（"仅显示有热门概念的股票"、"仅显示无热门概念的股票（防守型/非题材股）"）；`批量选择`（粘贴多个名称，空格/逗号/换行分隔，追加选中已有项）；行业与概念为"与"关系；热门概念与其他筛选为"与"关系；仅看概念时再选具体概念；有 `无匹配项/暂无热门概念数据` 等状态。**会员/登录门槛**：`热门概念周一、周三仅高级会员可用`；`会员专享`；草稿登录门槛见下。
  - 空态："未筛选到符合条件的股票，请尝试放宽筛选条件"；"当前没有可筛选的选股结果"；"当前批次暂无选股结果"；风险提示块（`风险提示：…`）。
  - 端点：`/api/screener/${strategy}`、`/api/screener/strategies`、`/api/screener/industry-concept-options`、`/api/screener/factor-dims`（均 GET；query 形参在 chunk 内）。`screenerSortPreference` 模块另有 `/api/screener/…` 相关调用的排序偏好。
- **`ScreenerKLinePage`（`/screener/kline`）**：`vue`? 不是，React；chunk `ScreenerKLinePage-Ckzq5lNj.js`。选股结果 K 线列表：候选股票（由 `?symbols=`? 或本地存储结果进入）、每只股票 K 线 + 大量"选股日形态"特征列（字符串：`基准日`, `选股日形态`, `多因子匹配度`, `财务评分`, `MACD金叉`, `KDJ-J低位`, `砖形信号`, `均线离场`, `缩量`, `换手率`, `上涨段/下降段`, `选股后涨幅`, `行业` 等）；`刷新列表/刷新中…`、`简洁/详细` 切换、`列表加载失败`、方向键切换股票；`/api/custom-screener/query-list`?（非，见 api-inventory：ScreenerKLinePage 通过 query）；配合 `/screener/kline` 路由。
- **`CustomScreenerPage`（`/custom-screener`，public 路由；交互需登录）**：`CustomScreenerPage-fHSmveM8.js`。
  - 未登录 banner："登录后可设置筛选条件、运行选股并保存结果。" + 按钮"登录后使用"→ `/login`（`state.from = n`，即回跳）；"正在确认登录状态…"；登录后若 `user` 也无权限 → "暂无访问权限"。
  - 参数/结构：`自定义选股`；`选择选股策略 / 切换策略 / 策略列表`（自建策略，`/api/custom-screener/strategies`；可"策略命名 / 另存为 / 保存策略 / 删除策略 / 取消修改 / 确认保存"；`策略已保存 / 策略删除失败`）；`市场` 选择 `A股 | 港股 | 美股`（决定市场参数）；`基准交易日`（`/api/custom-screener/dates?market=${f}` 取交易日；前一个/后一个交易日切换；`结果日期`）；`筛选设置 / 筛选条件`：`条件组`（`＋添加条件组`、`删除条件组`、`条件组关系` `且/或`）、`添加条件`（`＋添加条件`、`搜索指标/搜索条件`、`指标公式`、`条件分类`、`筛选操作/比较关系`：`不低于/不高于/高于/低于/等于/上穿/下穿` 等；`比较对象`：`数值/另一指标`；`阈值`；`待填`；`收起/展开`）；`筛选对象`（A股/港股/美股股票、行业、概念、热门概念）、`筛选范围`、`结果分页`；`筛选结果 / 选股结果`（`结果统计`：`共 N 个 / 第 x–y 条 / 共 n 页`，代码/名称/价格/行业等列；`没有符合条件的标的`）；`输入 0–100 的均线容差百分比`、`左侧取值交易日/右侧均值交易日/右侧均线基准/右侧均线调整说明`、`窗口含所选交易日`、`统计窗口须为1至250个交易日…`、`周KDJ/周MACD/周均线/短均线/长均线` 等条件模板；`快照覆盖不完整：可用 …` 提示。
  - 端点（chunk 字面量）：`/api/custom-screener/factors`、`/api/custom-screener/strategies`、`/api/custom-screener/strategies/${id}`、`/api/custom-screener/dates?market=${f}`；结果读取在 `resultNavigation-RBt1O5d4.js`：`/api/custom-screener/query-list`、`/api/custom-screener/result-metadata`、`/api/custom-screener/strategies/${id}`。
  - 关联 K 线：`/custom-screener/kline` 是 **authenticated** 路由（`CustomScreenerKLinePage-Dxq0RnXQ.js`），未登录重定向 `/login`。
- **财务分析 `/financial/:symbol`**：`FinancialAnalysisPage-BR21OPfw.js`（public）。子视图/标签（字符串）：`财务概览`、`业绩指标`（`最新指标/查看指标说明`）、`估值位置`（"基于 <N> 个交易日的点时估值 / 近5年分位 / 历史较低/历史中部/历史较高 / 分位越低，表示当前估值越靠近自身近五年低位"）、`核心财务趋势`（"最近10年 · 透明柱为当年已披露季度累计…"；`搜索财务科目`、`财务科目/财务分析分类`：`收入/归母净利润/扣非归母净利润/经营现金流/净资产收益率/毛利率/资产负债率` 等）、`三大报表`（`利润表/资产负债表/现金流量表`；`年报摘要/半年报摘要`、`季度/年度` 切换，`营业总收入/归母净利润/每股净资产/负债率/商誉比`等）、`业绩预告 / 业绩快报`（`公司业绩预告/公司业绩快报/预告修正/快报修正/已被更正/已撤回/预计值/披露来源/公告原文/暂无`）、`分红回报`（`最近分红方案/每股派息/财年实施次数/股利支付率(静)`等）、`股东与现金回报`（`股东户数趋势图`）、`披露记录`（`公告日期/公告标题/类型/状态`，来源 `巨潮资讯/新浪财经/东方财富`，`最新公告/仅有历史披露`）、`财务分析分类`、`返回`。计算口径说明：PE 用 TTM 归母净利润；EPS=最新报告期归母净利润÷当前总股本；股息率用最新财年已实施现金分红；PE/PB/股息率由最新行情、每股财务指标及巨潮分红实施方案计算；数据来自上市公司正式披露。数据加载失败/无结构化报表等状态。无独立子路由（标签为页面内 state）。
- **"股票学院"**：全部 103 个已保存 JS 与 main/Indicator chunk 中**检索不到"学院"二字**，路由表也无对应路径；bundle 中不存在名为"股票学院"的页面。与之最接近的是 `深度研究 /research`（公开目录、会员正文）与 `投研助手`。如需确认是否原站另有该名目，只能看运行时站点或更多未下载的懒加载 chunk（本工作区仅有这些文件）。

## A.5 其他页面（路由表中其余公开页）

- `/strategies`（StrategiesPage-CG1gqzwH.js）：策略跟踪列表。字符串：`策略/策略分类/暂无策略/策略加载失败/未找到该策略/返回策略`；`活跃市值 增强`、`红利低波`、`指数模拟`、`活跃市值`、`温度计` 等分类/基准标签；卡片指标 `累计收益/年化收益率/最大回撤/夏普比率/卡玛比率/当日收益/当前净值/最近信号/计划入场/计划退出/资金占用率/跟踪起点/个交易日净值/等待盘后数据/信号确认过晚，已错过入场/已入场/待入场/持仓中/空仓/查看详情`；数据来自 `/api/strategies/cards`（index chunk）——也是 API 动态，不是固定列表。
- `/strategies/:strategyId` 与 `/strategies/:strategyId/trades`：`StrategyDetails-BYJaCu7Y.js` 导出两个组件；策略详情（净值、模拟交易、日更状态）、交易记录（"全部已结束交易"）。
- `/strategy-backtest` 等 3 条：`StrategyBacktestListPage-VYOLBuho.js`、`StrategyBacktestDetailPage-C60EbVpZ.js`、`StrategyBacktestKLinePage-KJw9fdiJ.js`；接口 `/api/backtest/runs`、`/api/backtest/runs/${id}`、`/api/backtest/b1-factor-labels`（`strategyBacktest-BobZ0Cn8.js`）。列表：`策略回测/回测记录/回测区间/运行时间/策略/年化收益/最大回撤/最终资金/交易笔数/胜率/暂无回测记录/查看详情`；含"模拟性质/请勿盲目跟投"免责声明。
- `/kline`、`/kline/:symbol`（KLinePage-uO37l2ey.js）：股票与指数 K 线、技术指标、估值信息、AI 个股简报（"游客权限范围内可读"）；可用 `?tradeDate=`（涨停页链接来）。
- `/watchlist`（WatchlistPage-D3Z7b_1Y.js）：路由 public，但页面内要求登录："请先登录后查看自选股"，`去登录`；自选分组、排序、增删改、股票报价、最新收盘等（数据属用户私有，未读取）。
- `/research`、`/research/:id`：`QuantResearchPage-C-e8KctU.js` 的 `ArticleListPage`/`ArticleDetailPage`；`深度研究/文章列表/策略研究/产业研究/暂无文章/文章导航/该文章仅对高级会员开放阅读`→ `/membership`；端点 `/api/quant-research/articles`、`/api/quant-research/articles/${id}`、`.../files/${name}`。公开目录提供标题、摘要、发布日期；正文为高级会员文章。
- `/about`：AboutPage（关于我、免责声明、B站主页、微信反馈），静态。
- `/membership`：MembershipPage（会员中心、时长 1/3/12 个月、月价/总价/折扣、微信二维码开通说明、免责声明）；`indexable:false`。
- `/login`：LoginPage（登录/注册、邮箱、密码、`return to state.from`）。
- authenticated 四页：`/profile`（ProfilePage）、`/profile/change-password`、`/agent-credit`（AI额度，`/api/agent-credit/me` 在 agentCredit chunk）、`/custom-screener/kline`。
- 未在已存文件中找到 `ArticleListPage` 独立 chunk（与 `QuantResearchPage-C-e8KctU.js` 同源导出）；`ScreenerDefaultRedirect` 等重定向均为 main 内函数。
- 404：未匹配路径 `*` → `NotFoundPage-B3hf_SAz.js`。

## A.6 从 bundle 能判断的"权限"一览（非路由级）

| 能力 | 证据（静态字符串/逻辑） | 判定 |
|---|---|---|
| 路由登录墙 | 路由表 `access:"authenticated"` + `Yi`：`/profile`、`/profile/change-password`、`/agent-credit`、`/custom-screener/kline` | 需登录 |
| 自选股 | `/watchlist` public 路由；页面："请先登录后查看自选股"/"去登录" | 需登录才能看个人数据 |
| 自定义选股 | `/custom-screener` public 路由；"登录后可设置筛选条件、运行选股并保存结果"；"正在确认登录状态…"；"暂无访问权限" | 需登录，可能另有权限 |
| 投研助手 | "登录后即可使用私人对话、历史记录与多种投研角色。" | 需登录；AI 额度限制 |
| 股票研报生成 | "登录后可查看点数并生成研报。"/"请先登录，再生成研报。"/"AI 额度不足" | 生成需登录+点数；阅读已公开研报不需 |
| 每日分析（AI 日报） | chunk 有"高级会员专享"字样 | 部分日报限高级会员 |
| 每日看盘 | "资金流入 · 高级会员专享"；市场温度"待解锁/解锁最新温度"→/membership | 部分高级会员 |
| 市场温度指标最新一天 | `access.latest_locked` + `En` 遮罩："高级会员专享，仅限制最新一天，历史数据免费"→/membership；匿名请求 `anonymous:true` | 最新一天需高级会员；历史公开 |
| 选股热门概念 | "热门概念周一、周三仅高级会员可用"、"会员专享" | 高级会员（周一/周三） |
| 深度研究 | `/research/:id` metadata "高级会员深度研究文章；公开目录提供标题、摘要与发布日期"；QuantResearchPage "仅对高级会员开放阅读"→/membership | 正文高级会员；目录公开 |
| 其他指标 | 无付费/登录提示；匿名请求可成功路径（仅温度组件特判） | 公开 |
| 内部角色 internal | `Ji` 守卫存在（role!=="internal"→/screener），路由表无 internal 项 | 未使用 |
| `/screener/:strategy` | public；slug 由 `localStorage["screener_last_strategy"]` 或默认 `strategy-b1` 决定；无静态策略清单 | 公开；策略数据服务端返回 |

---


---

# 第二部分：指标模块逆向

## B.0 模块结构、通用机制

源码：`touzikexue-clone/_research/IndicatorPage-Bus2YC57.js`（约 128 KB）。辅助格式化文件在 `_revwork/IndicatorPage.pretty.js`（4017 行，下文行号均指该文件）；另有 `_revwork/mt.pretty.js`（marketTemperature-VyuAgvlR.js 的格式化）、`_revwork/mts.pretty.js`（marketTemperatureSeries-6QORSNkG.js 的格式化）。

**页面注册**：`Pe` 数组（3690–3753）按下列顺序定义 11 个指标（左侧栏/移动快捷条的显示顺序）：
`market-temperature 市场温度` → `market-rise-count 上涨家数` → `active-market-cap 活跃市值` → `national-team 国家队持仓` → `margin-balance 融资余额` → `market-cap-gdp A股市值/GDP比` → `market-valuation 估值位置` → `dividend-bond-spread 红利股债利差` → `market-breadth 市场宽度` → `market-concentration 市场集中度` → `limit-up-height 连板高度`。
（路由表中的注册顺序略有不同：market-temperature, market-rise-count, market-valuation, dividend-bond-spread, market-breadth, market-concentration, limit-up-height, national-team, active-market-cap, market-cap-gdp, margin-balance。）

- **路由**：`/indicators/:indicatorId`，主路由表中的 `IndicatorPage` 带固定 prop `indicatorId`，每个 id 一条公开路由（见第一部分）。`/indicators` 是 `IndicatorsRedirect`。
- **切换指标**：`yo({indicatorId})`（3754–4013）。`x=Pe.find(id) ?? Pe[0]`。`Y(w)` 调 `navigate('/indicators/'+w, state.indicatorTab ? {replace:true,state:{indicatorTab:true}} : undefined)`；`indicatorTab` 来自 `location.state`（从每日看盘"指标"tab进入时保留）。未知 id 回退到市场温度，但 URL 不变。
- **时间维度**：`day | week | month`，localStorage 键 `indicator-timeframe`（3682）。`Kr`（3665–3680）桌面端用主包的 `ma` 分段控件（值映射 `day→daily, week→weekly, month→monthly`，`hideIntraday`），移动端用 `ua` 选择器。切换不写 URL。
- **布局**：
  - 桌面：左侧 `md:w-52` 边栏，`nav aria-label="选择指标"`，每项图标 + 名称，当前项 `aria-current="page"`、`bg-blue-50 text-blue-700 font-medium` + 右侧 chevron；右侧主区顶部标题栏（图标 + `h2` 名称 + "展开说明/收起说明" 按钮 + 时间维度控件 + 右侧 `M` 图例插槽），下方可选说明文本（`whitespace-pre-line`，`max-h` 可滚动）。`div` 容器桌面 `flex-row`。
  - 移动：主包 `ta` 顶部条内放指标名 + 隐藏的 `<select aria-label="当前指标">`（opacity-0 覆盖，点击弹原生选择）；`当前指标名称` + 若 `state.indicatorTab` 则显示右侧"全部指标"按钮（`aria-label="全部指标"`，弹 dialog "选择指标"，2/3 列网格）。下方 `nav aria-label="快捷切换指标"` 横向滚动全部 11 个 chip（当前项 `bg-red-50 text-ths-red`）+ 右侧"全部"按钮。再下为可折叠说明 section（`aria-label=name+"说明"`，默认收起）。主内容 `overflow-y-auto`。
  - 图表卡片：移动端各组件使用 `De`（移动报价面板）+ `je`（底部时间轴 overlay）+ `Xe`（移动端图例/工具插槽）；桌面端在图表上方叠 `de` 图例 div。
- **通用抓取助手**：
  - `ge(key, days, timeframe, defaultSymbol, {enabled, preloaded, indexes})`（371–416）：用 localStorage（key）恢复/保存所选主图指数；拉 `bs(symbol, days, signal)`（主包，指数 K 线）；返回 `{symbol, changeSymbol, periodBars, loading, error, retry, refresh}`。
  - `We(chart, timeframe, s=750)`（176–204）：滚屏加载更多，`requestedDays` 随可见范围向左扩展，上限 `Fe`（主包常量，5,000 天左右）。
  - `Ae(days, fetchFn, onSuccess, loadingRef, errorLabel)`（255–288）：请求 + 重试 hook。
  - `Re(...)`（289–315）：切换周期/标的后恢复可见区间。
  - `Ee`（417–464）：主图指数图例，`<select aria-label="切换主图指数">`，显示收盘价（2 位小数）与涨跌幅（≥0 红 `#E53935` / <0 绿 `#2E7D32`，`+x.xx%`），以及（若主包设置 `main.defaultTrend` 开启）"短"/"长"趋势值（默认色 `#7C4DFF`/`#F9A825`）。
  - `Se`：加载遮罩；`de`/`Xe`/`pt`/`Me` 等来自 mts。
  - `mts.pretty.js` 的 `bn(t)`（约 436 行起）返回指标图表上下文：`nativeTurnover, open/setOpen, timeframe, target, setTarget, waves, settings/setSettings, ma10, activeCap, chips, toggleChips, supplementalPeriods, waveError`。设置持久化键族：`indicator-kline-v1:<indicatorId>`、`indicator-bull-zones:<id>`、`indicator-ma10:<id>`（默认 true，回退 `indicator-active-ma10`）；`waves` 来自主包 `Wa=ye("waves", Ha)`；`Pr = da({sub:{kdj:false, brick:false, sectorMoneyFlow:false, sectorTemperature:false}}).sub`（3109–3113，活跃市值副图默认开关）。
  - 所有指标的时间序列在周/月周期下由 mts 的聚合函数（`we/Ne/rt/fs`，来自主包）重采样：按自然周（周一行）/月分组，取 `open=first.open, close=last.close, high=max, low=min, amount=sum` 等，短/长趋势由重采样后的收盘价重算。
  - 主图 K 线：`Me(symbol, chart, paneIndex, indexBars, wavePeriods)`，K 线涨红跌绿（主包色 `ke/_e`），叠加短/长趋势线；形态标注（waves）在适用处传入。
  - 通用报价样式：涨/正红、跌/负绿（A 股惯例）；所有数值右对齐 `tabular-nums`。

---

## B.1 市场温度 `market-temperature`

- 路由：`/indicators/market-temperature`（公开；metadata title "市场指标"）。说明："用0–100分综合反映全A市场的趋势、涨跌参与度、流动性和投机情绪……市场温度表示当前市场状态，不是上涨概率、预期收益率或自动买卖信号。"参考区间取自主包 `ba`。
- 主数据：`Pn` 组件（1159–1341）。调用 mts 里 `fa(days, undefined, {anonymous: !user, includeIndexBars:false})`（即 `/api/market-indicators/temperature`）。请求参数：
  - `days`（默认 750，加载更多时增长到上限约 5000；初值还受 `We(x, t, 750)` 影响）
  - `include_index_bars=false`（始终）
  - `target_date` 仅当显式传入时
  - `anonymous: true`（未登录时）→ 请求省略凭据（`credentials:'omit'`，不带 Authorization）。**未登录/免费用户也能取历史温度**，最新一天字段会被服务端置空并返回 `access.latest_locked`。
- 返回字段（组件读取）：
  - `temperature_series[]`：`date, temperature_raw, temperature`（EMA3 平滑）, `regime`, `direction`
  - `wave_periods[]`
  - `status`：`latest_is_complete, latest_component_count, latest_complete_date, latest_calculated_date`
  - `access`：`latest_date, latest_locked`
- **高级会员限制（付费墙）**：仅锁"最新一天"，历史免费。`access.latest_locked` 为真时，找 `temperature_series` 中 `temperature==null && temperature_raw==null` 的那一天 `w`（其 date），在温度副图上覆盖 `En` 遮罩（1065–1138）：`aside role="note" aria-label="最新一天温度解锁提示"`，`title="${date} · 高级会员专享，仅限制最新一天，历史数据免费"`；桌面主文案 `"${date} · 最新一天"`、`"高级会员专享"`、`"历史温度仍可免费查看"`、按钮 `<a href="/membership">开通高级会员</a>`；移动端窄条 `"高级会员专享"` + 链到 `/membership`。图表在锁定日插入 `{time: w.date}` 空点并保留右侧空白（`rightOffsetPixels = min(236, max(144, width*.32), width*.48)`）。这是全模块唯一从 bundle 可确证的付费墙。
- 不完整当日：`status && !status.latest_is_complete && !$n(status.latest_calculated_date)` → 顶部黄条 `"最新数据仅 ${latest_component_count}/4 项完整，图表展示至 ${latest_complete_date ?? '-'}"`。`$n(t,n=new Date)`（1153–1158）：在上海时区下，若 `t` 是今天且当前时刻 < 930 分钟（09:30），视为允许当日未完成。
- 图表：3 个 pane，stretch `[34,34,32]`：
  1. pane0：主指数 K 线 + 趋势，默认 `sh000001`（上证指数），符号 localStorage 键 `market-temperature-primary-index`，指数列表为主包 `It`/`Ee`。
  2. pane1：第二指数 K 线，默认 `ths883957`（同花顺全A 指数），键 `market-temperature-secondary-index`，亦由 `Ee` 选。
  3. pane2：温度曲线。`Dn()`（1142–1151）拆出两条：`temperature_raw` → 橙色面积线 `#F97316`（面积 `rgba(249,115,22,.22)`→`rgba(249,115,22,.02)`，custom 1 位小数，autoscale 0–100）；`temperature` → EMA3 线 `#2563EB`。两条水平参考线：30 `#38BDF8` 标题"冷"、70 `#EF4444` 标题"热"（`zt/Mn(...,30)` 在 mts 中）。
  - pane2 图例文本：`市场温度 <raw.toFixed(1)>`（色 `Ps`）`· EMA3 <temperature.toFixed(1)>`（色 `Os`）+ 中文 regime（mts 导出的 `ga` 映射由 `mt.pretty` 的状态映射：0–15 冰点、15–30 寒冷、30–45 偏冷、45–55 中性、55–70 回暖、70–85 炽热、85–100 过热；具体档位见 mt.pretty.js 的 `n`/`b` 函数）+ 方向：`direction` 经 `An` 映射 `{"fast cooling":"快速降温", cooling:"降温", stable:"平稳", warming:"升温", "fast warming":"快速升温"}`（1139–1141）。
  - 移动报价 `De`：label "市场温度"，value `temperature_raw.toFixed(1)`，detail `EMA3 ${temperature.toFixed(1)}`。
- 交互/刷新：用 `Xs()` 取用户；`ha()` = mts 的"今日"hook（上海日期，每 60 秒刷新 + 窗口重新聚焦时刷新）；日期变化或用户变化会触发重新拉取；下拉刷新/移动端下拉触发 `K(p,true,true)` 全量刷新并刷新两条指数。
- 无表格、无点击下钻（除 `/membership`）。

## B.2 上涨家数 `market-rise-count`

- 路由：`/indicators/market-rise-count`（公开，title "市场指标"）。说明："展示每日涨跌幅大于 0 的A股数量。上涨家数越多，代表当日上涨参与面越广。"
- 组件 `Bn`（1345–1444）。数据函数 `Vn(t)=>_s(t,{includeIndexBars:false})` → **与市场宽度同一端点**：`GET /api/market-breadth/right-side-ratio?days=${days}&include_index_bars=false`（默认 750 天起、加载更多）。
- 读取字段：`ratio_series[]` 里的 `date`、`rise_count`（以及整个对象用于合并）；`wave_periods[]`。`hasMore = ratio_series.length >= days && days < 5000`。
- 图表：2 pane，stretch `[40,38]`；pane0 指数 K 线（主图指数可切换，默认 `It`，键 `market-rise-count-primary-index`）；pane1 线图：颜色 `#E53935`（红），`lineWidth:2`，`pointMarkersVisible:true, pointMarkersRadius:2`，右轴 `priceFormat` 整数（`v.toFixed(0)`），边距 0.1/0.1，无 lastValue/priceLine。
- 图例：`上涨家数`（`#E53935` 加粗）+ `rise_count.toLocaleString()`。移动 `De`：label "上涨家数"，value `rise_count.toLocaleString("zh-CN")`。
- 无筛选/表格/下钻。

## B.3 活跃市值 `active-market-cap`

- 路由：`/indicators/active-market-cap`（公开，title "市场指标"；说明："代表市场活跃筹码的总市值，上涨意味着增量资金流入"）。
- 组件 `Vr`（3128–3385）。主数据不经过 `ge`；`Gs()` = mts 的 `Rt()`（mts.pretty.js:45–50）→ **`GET /api/market-indicators/active-market-cap?days=5000`**（默认 5000）。返回 `{series[], wave_periods[]}`；组件再用主包 `bs('ths883957', Fe)` 取同花顺全A 指数 bars 作为叠加/对照（失败时 `p` 置 'error' 字符串，仅影响叠加）。
- `series[]` 字段：`date, value, change_pct`（另含 open/close 等 OHLC 供 `Bs`/`Hs` 聚合转换）。周/月重采样见 B.0。
- 图表：主图 pane0 为**活跃市值 K 线**（Candlestick，涨 `ke`、跌 `_e`，自定义价格格式 `${v.toFixed(0)}亿`），并叠加 MA10 线 `#2563EB`、`#7C3AED` MA20 等（`Us(... "hysz_v1", $)` 挂载主包叠加层；可见区间 localStorage 键 `hysz_v1`；`ma10` 开关默认 true）。底部副图可选 amount（柱 `Be` + MA 线 `#2563EB/#7C3AED`，价格格式 `${v.toFixed(0)}亿`）与 macd（柱 hist 正 `ke`/负 `_e`；DIF `Ht`、DEA `Wt` 线，0 轴点线）等，设置见 B.0。
- 金额柱着色：仅取日期在指数 bars 中、`amount != null && finite && >=0`；`close >= open ? ke : _e`（红涨绿跌）。
- 报价/图例：**所有端都有** `role=group aria-label="活跃市值主图数据"` 面板：`活跃市值` + `is(value)`（`${v.toFixed(0)}亿元`）+ `change_pct`（`Or` = `${t>0?'+':''}${t.toFixed(2)}%`，≥0 `ke` 否则 `_e`）+ 日期。第二行（MA10 开启时）：`MA10 ${is(ma10.value)}`（蓝）+ `距MA10`：`le = (ma10.value/value - 1)*100`，null→"—"，0→"0.00%（持平）"，正→`需涨 x.xx%`，负→`需跌 x.xx%`（涨红跌绿，0 灰 `#64748B`）。
- 无表格/下钻。说明详情文本含 `ma10` 开关、波浪等由主包设置面板统一控制（不在本 chunk）。

## B.4 国家队持仓 `national-team`

- 路由：`/indicators/national-team`（公开，title "国家队持仓"）。说明："以跟踪范围内所有宽基及纯 A 股红利 ETF 的总份额为参考，估算国家队持仓总份额。ETF 总份额也包含其他投资者的持仓，国家队实际持仓以具名披露或公告为准。" 说明面板额外显示：`在池 N 只 ETF`（`estimate.latest.pool_codes.length`）；若 `estimate.universe_complete === false` 则黄字"ETF 跟踪范围仍在核验。当前可查看已纳入标的的观测小计。"
- 组件 `$r`（2984–3107）+ 摘要 `Ar`（2928–2982）+ 图表 `Er`（2562–2777）+ 包装 `Rr`（2778–2822）。所有请求经主包 `he(base+path)`。
- **API 端点（同一路径四种 view）**：
  1. `lr()`：`GET /api/market-indicators/national-team?view=chart` → 图表总览对象。字段：`etf_indices[]`（`{index_category:'broad'|'dividend', index_name, ...}`，另含 `symbol` 等），`index_bars`，`etf_ratios {"000300": 比值, "000688": 比值}`，`estimate {scope, available, latest, history, expected_date, stale, latest_complete_flow_date, universe_complete, ...}`。
  2. `or(signal)`：`GET ...?view=shares` → `response.series`（ETF 份额序列）：每项 `{index_category, index_name, points:[[date, shares(份), partialFlag?], ...]}`。分红口径只有"红利合计"。
  3. `ir(params, signal)`：`GET ...?view=index&index_category=<...>&index_name=<...>` → `{series:{history:[...]}}`（单个宽基的净申赎金额历史，供"ETF 统计范围"选择后显示）。
  4. `cr(signal)`：`GET ...?view=dividend` → 同 `view=index` 结构的红利合计历史。
- `estimate.latest` 字段（摘要用）：`date, pool_codes[], pool_size, net_flow_yuan, net_flow_5d_yuan, net_flow_20d_yuan, flow_leaders {"1d"|"5d"|"20d": {items:[{index_category,index_name,net_flow_yuan}], partial?}}, observed_net_flow_yuan, missing_flow_codes[], flow_coverage, flow_complete, market_value_yuan, observed_market_value_yuan, value_coverage, value_complete`。`estimate.scope === "legacy"` → 黄条"宽基与红利口径尚未生成，当前已有结果使用旧范围。"
- **顶部摘要区**（`Ar`）：
  - `section aria-label="国家队持仓"`；若 `c && estimate.stale && estimate.expected_date && c.date < expected_date` → `"按份额发布延迟，预计应覆盖至 ${expected_date}。"`
  - `h3 "ETF 净申赎金额"` + `time c.date`（加载中为"国家队 ETF 指标加载中…"等）。
  - 三格：`当日净申赎 = at(c.net_flow_yuan)`，`近5个交易日 = at(c.net_flow_5d_yuan)`，`近20个交易日 = at(c.net_flow_20d_yuan)`，`at = v==null?'—': `${(v/1e8).toFixed(2)}亿元``。每格下方显示排名（`Fr`）：`flow_leaders[k].items`，每项 `"指数名 ±N亿"`（正红 `red-700`、负绿 `green-700`；负数用 "−"）；若 `partial` 标注"已核验"；无 items 时"无净申赎变动"/"暂无排名"。`ol aria-label="${label}${partial?'已核验':''}指数排名（亿元）"`。
  - 右侧 `Lr`："ETF 资产占流通市值比例"：沪深300 → `etf_ratios?.["000300"]`；科创50 → `etf_ratios?.["000688"]`；`Cr(v)= (v*100).toFixed(2)+'%'`；说明"跟踪池内 ETF 总资产 ÷ 对应指数成分股总流通市值"（title）。
  - 若 `!c.flow_complete`：`Ir` 文案 `已观测 ${m - missing_flow_codes.length} / ${m} 只在池 ETF，小计 ${at(observed_net_flow_yuan)}。完整合计待补。`，并显示 `最近完整交易日 <latest_complete_flow_date>`。
- **ETF 统计范围选择**：`<label>ETF 统计范围 <select>`。默认值 `""` → 选项标签"宽基与红利合计"（不额外拉 index 历史）；`<optgroup label="宽基">` 列 `etf_indices.filter(broad)` 按固定顺序排序（`Ms`/`Ge` 顺序：沪深300、中证A500、科创50、创业板指、上证50、中证500、中证1000，见下），选项 value `${index_category}:${index_name}` → 调 `cr/ir` 取该指数金额历史；`option value="dividend"` → "红利合计"（`_t={index_category:'dividend',index_name:'红利合计'}`）。加载/失败状态写在工具栏（"<名> ETF 指标加载中…"、"…加载失败：<msg> 重试指数"）。
- **图表**（`Er`，桌面 native 布局）：`be(t,{persistVisibleRange:"user-zoom"})`。Pane 布局常量（2497–2511）：
  - 桌面 native：`Dt={amountHeader:2, amount:3, sharesHeader:4, shares:5, stretch:[2,1,1,2,1,2]}`（6 个 pane：0 主指数 K；1 同花顺全A 成交额柱；2 金额标题行；3 ETF 资产规模折线 + 净申赎柱；4 份额标题行；5 份额折线）
  - 桌面非 native：`wr={amount:2, shares:3}` + `Rs={amount:1, shares:2, stretch:[2,2,2]}`
  - 移动 native：`xt={amountHeader:1, amount:2, sharesHeader:3, shares:4, stretch:[2,1,2,1,2]}`；移动非 native：`Ms`? `Rs`
  - `nativeTurnover` 默认 true；`Nr` 建 pane；`kr=360` 最小高度。
  - pane0 主指数 K：`indexSource.bars`（`view=chart` 的 `index_bars`），可切换指数（`Ee`，`indexSymbol` 由组件 `Pt`? 见 mts 公共 `Ee`），叠加趋势线；`Me`。
  - 成交额柱（native pane1）：由 `view=chart` 的 `index_bars`/`n.turnovers` 计算（`close<open ? _e : ke` 着色）；非 native 时并入 amount pane。
  - **ETF 资产规模**（折线 `LineSeries`）颜色 `ws="#2563eb"` lineWidth2，左轴，价格格式 `ct={type:"price",precision:0,minMove:1}`，读数单位`亿元`（`Ie=v=>v/1e8`，`kt`=`${(v/1e8).toFixed(2)}亿元`）。值来自 `estimate.history`：`Es(t,n)`（2393–2425）按日把每只 ETF 的 `market_value_yuan` 求和得每期 `position.value`；`rs(row,'value')` 处理缺失/覆盖（`observed_market_value_yuan` + `coverage = "观测数/池数"`）。颜色：有覆盖口径时 `Ns="#0f766e"`（青绿），全量 `ws`（蓝），覆盖口径切换日之间透明。`flow`：每期所有 `net_flow_yuan` 求和；缺失时 `observed_net_flow_yuan`/`coverage`。net flow 柱（`Be`）：完整口径负 `_e`（绿）/正 `ke`（红）；覆盖口径负 `#6ee7b7` / 正 `#fca5a5`（浅）。
  - **净申赎标题/读数**（`w`）：`children` 控制（`amountControls`：范围下拉 + 状态），然后 `role=group aria-label="ETF 金额读数"`：`<time T>`，`ETF 资产规模 <kt(U.position.value)>`（青绿 `Ns`），`${L} <kt(U.flow.value)>`，L=`每日净申赎|每周净申赎|每月净申赎`（按 timeframe）。有 coverage 时额外显示 `观测 n只 ETF`。悬浮日期使用 `k`→`gr(k)`；当前 bar 用 `amountByDate.has(date)` 决定。
  - **份额折线**：`view=shares` 每项一条线，左轴，颜色按 `Ge` 映射（见下），lineWidth2；当前高亮 3、其余 muted（`vr.light="#a8b2c0"`, `vr.dark="#526076"`）。份额折线读数标题：`各指数 ETF 汇总份额（亿份）` + `time`（`latestShareDate`，即最后有份额数据的日期）+ 图例按钮组 `aria-label="ETF 汇总份额图例"`：每个按钮颜色线段 + 简称 + `(v/1e8).toFixed(2)` 亿份 + 若该点带"观测小计"标记则显示" 观测小计"。hover 高亮、点击锁定高亮；右侧 y 轴标签避让 `xr` 组件（2290–2357）。
    - `Ge`（2361）：`broad:沪深300→沪深300(#1d4ed8/#779dff)`, `broad:中证A500→A500(#b45309/#fbbf60)`, `broad:科创50→科创50(#7e22ce/#c4a0ff)`, `broad:创业板指→创业板(#c2410c/#ff9672)`, `dividend:红利合计→红利(#0f766e/#5ee2cc)`, `broad:上证50→上证50(#be185d/#ff8dbe)`, `broad:中证500→中证500(#03698b/#67ccf2)`, `broad:中证1000→中证1000(#756600/#d5d16c)`（浅色/深色）。未知指数用 HSL 哈希兜底。只画 `index_category==='broad'` 或 `红利合计` 的份额线（`U` 过滤）。
  - 份额/Position 数据只保留 `date >= "2013-01-01"`（`hr`，2358）；日期并集与指数 bars 对齐、周/月按 `rt` 聚合。
- 无表格；所有交互为图表内悬浮/选择（无跳转详情页）。

## B.5 融资余额 `margin-balance`

- 路由：`/indicators/margin-balance`（公开，title "融资余额"）。说明："沪深京三市收盘时尚未偿还的融资金额合计，不含融券余额。"
- `qr(signal)`（3562–3566）：**`GET /api/margin-balance`**（无参数）。组件 `Yr`（3571–3660）。返回 `{series:[{date, balance_yuan}], latest_source}`。
- 图表 2 pane，stretch `[60,40]`：pane0 指数 K 线（默认 `It`，键 `margin-balance-index`）；pane1 单线 `#2563EB`，lineWidth2，`priceFormat` 用 `Intl.NumberFormat("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2})`，`minMove:.01`；值为 `balance_yuan/1e8`（亿元）。
- 顶部读数（桌面）：`<strong>ps.format(balance_yuan/1e8)+' 亿元'</strong>` + `<time date>`；若 `latest_source === "ths"` 显示 `最新交易日使用同花顺汇总`。
- 状态文案：加载中"融资余额加载中…"；失败"融资余额数据暂不可用，请稍后重试"；无数据"暂无融资余额数据"。移动 `De` label "融资余额"。
- 无表格/筛选/下钻。

## B.6 A股市值/GDP比（巴菲特指标） `market-cap-gdp`

- 路由：`/indicators/market-cap-gdp`（公开，route metadata title "A股市值/GDP比（巴菲特指标）"，侧栏名"A股市值/GDP比"）。说明："巴菲特指标 = A 股总市值 ÷ 最近四个季度已公布的中国名义 GDP 总和 × 100%。虚线表示近十年的 20%、50% 和 80% 分位。"
- `Br(signal)`（3387–3392）：**`GET /api/market-cap-gdp`**（无参数），返回 `{series:[...]}`。组件 `Gr`（3427–3560），主图指数经 `ge("market-cap-gdp-index", Fe, timeframe)`（默认指数 `It`，可切）。
- `series[]` 字段：`date, ratio_pct, market_cap_yi, gdp_yi, gdp_year, gdp_quarter, gdp_release_date, gdp_stage, ...`；组件计算 `stats {rank, p20, p50, p80}`。
- **客户端计算 `Hr`（3402–3414）**：过滤 `ratio_pct` 有限的行、按 `date` 升序；对每一行构造 10 年前同日 `x = ${year-10}-${MM-DD}`（02-29 → 02-28），把排序数组中 `date < x` 的旧值移除（滑动窗口 = 近十年）；用二分插入 `ratio_pct` 到排序数组（`cs` 3400–3401 上界插入）；`fullWindow = 首个数据日期 <= x`；统计 `rank = 100*(h+1)/s.length`（升序插入位置 h，即 ≤ 当前值的占比），`p20/p50/p80` 为排序数组的线性插值分位 `St(s,q)` = `s[floor((n-1)q)] + (s[ceil((n-1)q)] - s[floor])*frac`。窗口不足 2 个则 `stats:null`。
- 参考线：`Mt = [{key:p80,label:"80%",color:"#DC4545"}, {p50,"50%","#8491A3"}, {p20,"20%","#059669"}]`（3424–3433 附近）。图表：pane1 主折线 `#2563EB` lineWidth2，`priceFormat` 自定义 `${v.toFixed(2)}%`、`minMove .01`；同 pane 三条虚线（`Le.Dashed`，lineWidth1，无 crosshair，无 lastValue）：80% 红 `#DC4545`、50% 灰蓝 `#8491A3`、20% 绿 `#059669`，数据来自每期 `stats.p80/p50/p20`。pane0 指数 K + 趋势（`pt(... showTrends:true, wavePeriods:[] )`）。
- 顶部（桌面）：`<strong>${ratio_pct.toFixed(2)}%</strong>` + 分位文字（蓝 `#2563EB`）：`stats ? (fullWindow ? "近十年" : "已有历史") + "分位 " + rank.toFixed(2)% : "历史分位 —"`；`<time date>`；`D = "总市值 ${(market_cap_yi/1e4).toFixed(2)} 万亿元 · ${gdp_quarter ? "GDP TTM" : `${gdp_year} 年 GDP`} ${(gdp_yi/1e4).toFixed(2)} 万亿元"`；下一行：`H = gdp_quarter && gdp_release_date ? ${S===4?gdp_year:gdp_year-1}Q${S%4+1}–${gdp_year}Q${S} + " · " + (Wr[gdp_stage] ?? "GDP") + " · " + gdp_release_date + " 发布"`。`Wr` 阶段标签（3424–3426）：`initial 初步核算, preliminary_check 初步核实, final 最终核实, census 经济普查修订, method 核算方法修订, revision 修订`。
- 虚线图例行 `滚动分位参考线`：`80%线 <v>`, `50%线 <v>`, `20%线 <v>`（`stats ? et(stats[key]) : "—"`）。pane1 图例：`A股市值/GDP比 <E>`。移动 `De`：label "A股市值/GDP比"，value `E`，detail `D`。
- 失败/空状态：`A股市值/GDP比数据暂不可用，请稍后重试` / `暂无A股市值/GDP比数据`；指数失败时可点"指数加载失败，重试"。
- 无表格/筛选/下钻。

## B.7 估值位置 `market-valuation`

- 路由：`/indicators/market-valuation`（公开，title "市场指标"）。长说明见下（3713–3721）：全A与所选指数同步切指标；中位PB=个股市净率中位数；整体PB=有效样本总市值/净资产合计，整体PE=÷近四季度归母净利润合计（含亏损）；两条曲线各按自身近5年（1250 交易日）历史百分位、再做 5 日 EMA；有效样本不足 90% 该项不显示数值；部分历史成分用周/月快照估算；低于 10% 低估、达到 90% 高估、其余中性；副图"较全A"=同日指数百分位−全A百分位；"指标分歧"=三项百分位极差；非上涨概率/收益/买卖信号。
- 主数据：`zn(t=1250,{includeIndexBars})`（1463–1470）→ **`GET /api/market-indicators/valuation?days=${t}${n ? "" : "&include_index_bars=false"}`**（初值 1250，`Qn` 用 `Un` 带 `include_index_bars:false`；加载更多上限 5000）。返回 `valuation_series[]`, `wave_periods[]`, `status{latest_is_complete, latest_complete_date, ...}`。组件 `Qn`（1751–1971），主图指数 `ge("market-valuation-primary-index", x, t, undefined, {indexes: tt})`（全部指数）。
- 指数级估值：`Xn(symbol, days)`（1740–1750）→ `Wn`（1457–1462）：**`GET /api/market-indicators/valuation/index/${encodeURIComponent(symbol)}?days=${days}`** → `{symbol, series:[...]}`；仅对 `qe` 中 11 个受支持指数请求：`sz399006, sh000688, sz399001, sh000300, sh000905, sh000016, sh000852, csi000922, csih30269, sh000918, sh000919`（1486）；`Tt = tt.filter(t=>qe.has(t.symbol))`。不支持的指数：空 series，提示"暂无成分估值"；当前指数不在 `qe` 时顶部出现 `group aria-label="切换到支持估值的指数"` 按钮组（Tt 名称），点击切到该指数并把对比模式置 both。
- 排行榜：`Hn(signal)`（1451–1456）→ **`GET /api/market-indicators/valuation/ranking`**（`he("/api/market-indicators/valuation/ranking",{signal:t})`，无显式 query）。返回 `{date, rows:[{symbol, valuation_score, pb_percentile, pe_percentile, median_pb, aggregate_pb, aggregate_pe, valid_stock_count, universe_stock_count, is_complete?, ...}]}`。
- 字段与显示映射：`st = {valuation_score:"中位PB", pb_percentile:"整体PB", pe_percentile:"整体PE"}`（1521–1523），`yt = {...st, spread:"指标分歧"}`。`as(t,n)`（1530–1534）把所选指标写成 `valuation_score = t[n]`，`multiple = n==="valuation_score" ? median_pb : n==="pb_percentile" ? aggregate_pb : aggregate_pe`。`Yn(t)` = 三个百分位中最大值−最小值（仅当三者都有限且 0–100）。阈值：`pe = {price:10, color:"#16A34A", title:"低估"}`，`xe = {price:90, color:"#DC2626", title:"高估"}`，`At="中性"`；`lt(t)`: <10 低估，≥90 高估，否则中性；`ks(t)`：先 `n=t.toFixed(1)`，若 `lt(t)!==lt(Number(n))` 则前缀 "<"，显示 `${n}%`（如 "<9.9%"）。
- 组件 `jt`（1535–1560）：百分位条形：宽 `score%`；<10 绿（`text-green-800 dark:text-green-300`，`bg-green-200/80`），≥90 红（`text-red-700`，`bg-red-200/80`），其余 slate（`text-slate-700`，`bg-slate-300/70`）；右侧倍数 `multiple.toFixed(2)+"倍"`（仅正数，否则"—"）；`primary` 时 sr-only "中位 PB {lt(score)}"。
- 主图：`Qn` 用两 pane 高度 stretch `[55,45]`。pane0：指数 K + 趋势（`pt`, `showTrends:false`, `periodBars: C` 经 `Ne` 对齐）。pane1（`addSeries(...,1)`，右轴，`scaleMargins{top:0,bottom:0}`，价格格式 1 位小数）：
  - 全A 线：`#7C3AED`（`Jt`，紫色）lineWidth2，右键比例尺，`lastValueVisible:false, priceLineVisible:false, crosshairMarkerVisible:false`，`autoscaleInfoProvider: ss`（`priceRange {minValue:0,maxValue:100}`, `margins{above:32,below:0}`）。
  - 指数线：`#0D9488`（`es`，青绿）lineWidth2，同 autoscale。
  - 水平虚线：10%（绿 `#16A34A`，title "低估"）与 90%（红 `#DC2626`，title "高估"）虚线带轴标签。
  - 背景着色 primitive `qn`（1497–1514）：0–10 填 `pe.color+"0D"`（淡绿），90–100 填 `xe.color+"0D"`（淡红）。
  - `Y` 模式状态：`both`（对比）/ `market`（全A）/ `index`（当前指数名），切换按钮组 `aria-label="估值曲线"`：`[["both","对比"],["market","全A"],["index",H]]`；禁用条件 `y!=="index"&&!W`（W=全A有数据）、`y!=="market"&&!F`；`both` 时要求 W 与 F 均有数据；默认 `both`。`g.current`（全A）`lineVisible = Y!=="index"`；`b.current`（指数）`visible = Y!=="market"`。
  - `O` 指标状态：默认 `"valuation_score"`，若所选指标两序列都无数据则回退到 `"valuation_score"`；按钮组 `aria-label="估值指标"` 列出 `st` 三项，禁用条件 `!G(y)`（两序列都无该字段）。
  - pane1 顶部图例：`估值百分位` + 指标按钮组 + 当 `both` 且同日 `B`(全A) 与 `re`(指数) 均有值：`${me>0?"+":""}${me.toFixed(1)} 点`，前缀 `${H} 较全A `（`<strong>`），其中 `me = (re.valuation_score - B.valuation_score).toFixed(1)`（"较全A +x.x 点"）。
- **顶部对比栏**（`Qn` 1841–1910，始终显示）：两格 `[全A, Jt, B, Y!=="index", "暂无估值"]` 与 `[H(当前指数名), es, re, Y!=="market", D.message ?? le]`。每格：色条 + 名称 + `ks(score)` 大字（着色）+ 评级文字（`lt(score)`：低估 green-700 / 高估 red-700）；第二行：`st[O] ${q.multiple?.toFixed(2) ?? "—"}` + `<time>`（有 hover 日期或该点为最新时）。缺数据提示 `le`（1834）：`!re || !re.universe_stock_count ? "暂无成分估值" : re.multiple == null ? "有效样本不足" : "历史不足"`。右按钮：青绿 `估值排行`（打开排行榜 dialog）；当前指数不受支持时显示"切换到支持估值的指数"按钮组；数据有值（`R`=全A有分）时显示"估值曲线"模式按钮组。警告条：`status && !status.latest_is_complete` → 黄条 `最新估值数据未通过质量门禁，图表展示至 ${latest_complete_date ?? "-"}`。移动端在顶部栏之后另有 `Xe` 移动图例插槽。
- **排行榜 dialog `Kn`**（1561–1739，portal 到 body，`<dialog aria-label="指数估值排行榜">`，`w-[min(97vw,55rem)]`）：
  - 打开时 `Hn(d.signal)` 拉排行榜（AbortController，重试按钮"排行榜加载失败 重试"）。
  - 列表 `g`：从 `rows` 过滤 `qe` 支持指数；若主曲线选中日期的点 `l`（`n.find(d=>d.date===i.date)`）`is_complete !== false` 且 `valuation_score` 有限、`median_pb > 0`，追加一条"全A"虚拟行 `{symbol:"all-a", valuation_score, median_pb, aggregate_pb, aggregate_pe, pb_percentile, pe_percentile, valid_stock_count, universe_stock_count}`；每行算 `spread=Yn(d)`；按列 `m` 排序，`null` 排最后，`c=false` 升序，`c=true` 降序；默认 `m="valuation_score"` 升序（中位PB从低到高）。
  - 表头：`#`、`指数` 按钮（恢复默认 `valuation_score` 升序并滚动到顶，aria-label "指数，恢复默认排序"，title "恢复中位PB从低到高"）、五列按钮 `Object.keys(yt)`：`中位PB/整体PB/整体PE/指标分歧`（aria-label `按<名>排序`；激活着色 teal；小字副标"百分位"或"分歧"；排序箭头 ↑/↓）；`md` 以上另有"有效 / 成分"列头。点击列：`m=d`，`c = m===d ? !c : d==="spread"`（即指标分歧默认高→低，其余默认低→高），`aria-pressed` 状态。
  - 行（button，整行可点，`aria-current`）：序号；指数名（全A 用紫色徽标 `bg-violet-100` 或深色 `bg-violet-900/60`，其他用 `Tt` 名称）；`jt(valuation_score, median_pb, primary)`；`jt(pb_percentile, aggregate_pb)`；`jt(pe_percentile, aggregate_pe)`；指标分歧 `spread.toFixed(1)` + 琥珀进度条宽 `spread%`（`bg-amber-500`）；`有效 / 成分` 列 `valid_stock_count / universe_stock_count`（md 以上显示）。网格列（移动 `grid-cols-[1rem_1.25fr_repeat(3,minmax(0,1fr))_0.8fr]`，md `md:grid-cols-[1.25rem_5rem_repeat(3,1fr)_5rem_5rem]`）。
  - 顶部右侧排序切换按钮显示 `c?"从高到低":"从低到高"`（`j=c?ka:Na` 箭头图标）；点击 `p(d=>!d)`。
  - 底部：`当日未上榜：${Tt.filter(不在 g).map(name).join('、')}`；图例：`● 低估 <10%` 绿、`● 中性 10%–<90%`、`● 高估 ≥90%` 红（≥90%）、`— 数据不足`、`指标分歧为同一标的三项百分位的极差（百分点）。`
  - 空态 `暂无可排名的指数估值`；加载 `正在加载排行榜…`。
  - 点击行：`onSelect(symbol, metric)` → 若 metric 传了则设 `O`；`Y = symbol==="all-a" ? "market" : "both"`；非 all-a 时 `changeSymbol(symbol)`；关闭 dialog。

## B.8 红利股债利差 `dividend-bond-spread`

- 路由：`/indicators/dividend-bond-spread`（公开，title "市场指标"）。说明：使用成分股已实施现金分红，计算红利指数相对中国 10 年期国债的超额收益；股票股息率=最近 365 天已实施现金分红(每股)÷当日未复权收盘价；指数股息率=按当日有效历史成分加权；股债利差=本地指数股息率−中债国债收益率曲线 10 年期收益率（百分点）；指数：中证红利 000922、红利低波 H30269。
- 数据 `Zn(t=1250)`（1973–1974）→ **`GET /api/market-indicators/dividend-bond-spread?days=${t}`**。组件 `rr`（1985–2258）实际固定 `S=sr=5000` 请求（不再随天数增长），一次拉全量，不通过 `ge`。响应：`series[]`, `benchmarks[{code,name,color}]`, `status {history_complete, estimated_history}`。主图指数 `ge("dividend-bond-spread-primary-index", S, t, er)`，`er="csih30269"`（红利低波）；主图指数可在 `Ee` 中切。
- `series[]` 字段：`date, index_code, dividend_yield, spread, estimated_net_spread, completed_fiscal_dividend_yield, completed_fiscal_spread, bond_yield, ttm_schedule_status, ttm_yield_premium`。
- 口径函数（1979–1981）：
  - `ar(t) = t.estimated_net_spread ?? t.spread`
  - `$e(t, n, s="completed-fiscal")`：若 `s==="paid-ttm"`：`n==="dividend-yield" ? t.dividend_yield : ar(t)`；否则 `o = t.completed_fiscal_dividend_yield ?? t.dividend_yield`，`r = t.completed_fiscal_spread ?? o - t.bond_yield`，返回 `n==="dividend-yield" ? o : r`。
  - 两口径：`completed-fiscal` 界面"稳定口径"、"稳定分红"（估值比较用，减少派息时点影响）；`paid-ttm` 界面"实派TTM"、"近365天实派"。显示指标 `u`：`spread`（"股债利差"）或 `dividend-yield`（"隐含股息率"）。默认 `u="spread"`, `b="completed-fiscal"`。
- 图表：2 pane stretch `[55,45]`。pane0：指数 K + 趋势（`pt`，子文本"市场参考"，wavePeriods 空）。pane1：每个 benchmark 一条线，颜色 `benchmark.color`，lineWidth2，价格格式 `${v.toFixed(2)}%`（两位小数），可 crosshair；另在第一条线上加 `createPriceLine({price:0, title:"0", lineStyle: dashed, axisLabelVisible:true})`（0 轴虚线）。
- **图例/控制（桌面叠在 pane1 顶部，移动在表下）**：
  - `prefix`：`(b==="completed-fiscal" ? "稳定分红" : "近365天实派") + (u==="spread" ? "股债利差" : "隐含股息率") + (u==="spread" ? " · 基准为10年期中国国债" : "")`（slate-500 加粗）。
  - 按钮组 `aria-label="分红口径"`：`稳定口径`（completed-fiscal）| `实派TTM`（paid-ttm）；`aria-pressed` 激活样式 `bg-slate-700 text-white`，否则 `text-slate-500`。
  - 按钮组 `aria-label="显示指标"`：`股债利差`（spread）| `隐含股息率`（dividend-yield）。
  - 说明文字（slate-400）：`稳定口径用于估值比较，减少派息时点影响；实派TTM为近365天实际派息。`
  - 每个 benchmark 的状态文本（着色 `benchmark.color` 加粗）：`${name} ${val.toFixed(2)}%（股息率 ${divYield.toFixed(2)}%，10年期中国国债 ${bond_yield.toFixed(2)}%）`（`val=$e(point,u,b)`，`divYield=$e(point,"dividend-yield",b)`）；若 `ttm_schedule_status==="elevated"` 追加黄色徽标 `近期派息集中，TTM偏高 ${ttm_yield_premium?.toFixed(2) ?? "-"}个百分点`；若 `"incomplete"` 追加 `稳定口径数据暂不完整`。
  - 悬浮日期：`F = nr(hoverTime)`（1982–1984：字符串原样；数字→`new Date(t*1e3).toISOString().slice(0,10)`；对象/Date→`${year}-${month padded}-${day padded}`）；每个 benchmark 取 `date===F` 的点，否则取最后一个点；`J = F ?? 各 benchmark 最新日期的最大值`。
- **移动端表格**（仅 `r` 移动）：`section aria-label="红利指标明细"`（min-h 86px，border-b）：`caption` 右对齐 `<time dateTime=J>` 文本 `${F?"选中 ":""}${J}`；`thead` 列：`红利指数`（w-31%）｜ `利差`（仅 `u==="spread"` 时渲染）｜ `股息率` ｜ `10年国债`；`tbody` 每 benchmark 一行：`th scope=row` 名称（color=bench.color，加粗）+ 黄色提示小字（elevated→`近期派息集中，TTM偏高${premium}个百分点`；incomplete→`稳定口径数据暂不完整`）；利差 `$e(point,"spread",b).toFixed(2)+"%"`（font-semibold，仅 spread 模式）；股息率 `$e(point,"dividend-yield",b).toFixed(2)+"%"`；10年国债 `point.bond_yield.toFixed(2)+"%"`；无数据行 `colSpan = u==="spread"?4:3` 文案 `暂无红利指数数据`（加载中为"—"）。**桌面端无表格**（仅图例）。
- 移动端其它：`Xe` 插槽；图表容器 `h-[65dvh] min-h-72`；chrom 下 `section aria-label="红利指标口径"` 放控制按钮组（两列网格）与 `<details><summary>口径说明</summary>`："稳定口径用于估值比较，减少派息时点影响。实派TTM为近365天实际派息。股债利差以10年期中国国债收益率为基准。"
- 警告/空态：`!H && !P && m===false` → 右上角"历史数据仍在补充"；`m!==false && k` → "早期历史含估算权重"；`h.length===0` → 居中"暂无数据，等待定时任务首次采集"；错误信息 `P ?? M.error`。
- 切换 `u`/`b`/周期时保留可见区间（`scope = ${t}:${u}:${b}`，用 `Ft` 算偏移重设）。

## B.9 市场宽度 `market-breadth`

- 路由：`/indicators/market-breadth`（公开，title "市场指标"）。说明："衡量A股市场整体健康程度。上方上证指数K线与趋势线，下方右侧占比曲线。右侧：收盘价 > 长期趋势线 且 短期趋势线 > 长期趋势线，即股价与短期趋势均位于长期趋势上方，处于上升趋势。"
- 数据 `_s(t=750,{includeIndexBars=true})`（348–355）→ **`GET /api/market-breadth/right-side-ratio?days=${t}${n ? "" : "&include_index_bars=false"}`**。组件 `Qa`（468–573）用 `Xa(t)=_s(t,{includeIndexBars:false})`（465–468），即始终带 `include_index_bars=false`。默认 750 天起，支持加载更多（`We`，上限 `Fe`），`hasMore = ratio_series.length >= days && days < 5000`。主图指数 `ge("market-breadth-primary-index", days, t)`（默认指数 `It`，可切；includeIndexBars 缺省 true）。
- 返回字段：`ratio_series[]`：`{date, ratio, right_count, total_count}`（另可能含 rise_count，见 B.2）。无 wave_periods 使用。
- 图表 2 pane，stretch `[40,38]`：pane0 指数 K + 趋势（`Me`＋`Ee` 图例）；pane1 面积线（AreaSeries）`lineColor:"#1976D2"`，`lineWidth:2`，`topColor:"rgba(25, 118, 210, 0.12)"`，`bottomColor:"rgba(255,255,255,0)"`，`crosshairMarkerVisible:false, lastValueVisible:false, priceLineVisible:false`，`priceFormat` custom `${W.toFixed(1)}%`，`priceScaleId:"left"`，左轴 `scaleMargins{top:.1,bottom:.1}`、`borderVisible:false, minimumWidth:0, alignLabels:true, entireTextOnly:true, ensureEdgeTickMarksVisible:false`。
- 图例（`de`，pane1 top）：`右侧占比`（`#1976D2` 加粗） + `ratio.toFixed(1)%` + 灰色 ` (${right_count}/${total_count})`。移动 `De`：label `右侧比例`，value `${ratio.toFixed(1)}%`，detail `${right_count}/${total_count} 家`。
- hover：用该日 `b`/`j` 组的值；无 hover 用最后值；`De` 的 date/value 取 `L = hover ? O : p.at(-1)`。
- 无表格/筛选/下钻。

## B.10 市场集中度 `market-concentration`

- 路由：`/indicators/market-concentration`（公开，title "市场指标"）。说明全文（3738–3747）：衡量资金集中程度。上方上证指数 K 与短/长趋势线，其下全A成交额柱状图，中间行业 CR3 曲线，下方个股 HHI 曲线，底部 CSD 曲线。行业 CR3=每日成交额最大的前 3 个行业占全市场行业总成交额的比例；个股 HHI=各股票成交额份额(%)的平方和（0–10000）；CSD=市值加权截面离散度 `√(Σwᵢ(Rᵢ−μ)²)`，`wᵢ` 个股流通市值权重，`μ=ΣwᵢRᵢ` 市值加权大盘收益率；全A成交额=同花顺全A等权指数每日成交额。主图紫色短线、金黄长线，黄色区域为"活跃市值多头区间（人工标注，可能存在更新延迟）"。阈值（基于 MA5 的 3 年分位数）：CR3 偏高≥23.3% / 过热≥29.0%；HHI 偏高≥15.2 / 过热≥17.3；CSD 偏高≥3.2% / 过热≥3.5%。
- 数据 `Za(t=750,{includeIndexBars=true})`（574–581）→ **`GET /api/market-concentration/industry-cr?days=${t}${n ? "" : "&include_index_bars=false"}`**。组件 `hn`（665–867）用 `xn(t)=Za(t,{includeIndexBars:false})`（662–665）。主图指数 `ge("market-concentration-primary-index", days, t)`（默认 `It`）；`include_index_bars=false`。
- 返回字段：`cr_series[]`、`wave_periods[]`、`alla_amounts[]`。`cr_series` 项：`date, industry_cr3, cr3_ma, stock_hhi, stock_hhi_ma, csd_weighted, csd_ma`。`alla_amounts` 项：`{date, amount}`（全A成交额，元）。
- 图表 5 pane，桌面 stretch `[22,9,15,15,15]`（`me=[22,9,15,15,15]`）：
  1. pane0：指数 K 线 + 趋势（`Me`）+ 多头顶区（主包）；`Ee` 图例（top），children 追加橙色"活跃市值"字样 `#F9A825`。
  2. pane1：全A成交额 **柱状图**（`addSeries(Be,...)`，右价格轴，`mode:Oe.Normal`，`scaleMargins{top:.15,bottom:.05}`），价格格式 `ze(Z)`：`v/1e12`，`v>=10` 保留 1 位否则 2 位，去尾零，加"万亿"；刻度同理（`tickmarksFormatter`）；`minMove:1`；颜色 `close>=open ? #E53935 : #2E7D32`（亮红涨/绿跌；`en="#E53935", tn="#2E7D32"`）；`lastValueVisible:false, priceLineVisible:false`；数据来自 `M` 组的 `amount`（与 `Ne(t, j, E, _)` 的 `_ = Ds(l, t, "amount")` 合并）。
  3. pane2：行业 CR3（`%`），面积线 `#1976D2`（top fill `rgba(25,118,210,0.12)`）+ MA5 折线（同色实线 lineWidth2）；`ft`（582–646）绘制：面积 `ys` 线宽 1 Simple、折线 `ce` 线宽 2；参考虚线 `warn` 橙 `#FF9800`、`danger` 红 `#D32F2F`（标题空、axisLabel 隐藏）并加左侧小标（`Yt`，fontSize 10，`color`，标签"偏高"橙色/`过热`红色）按 `priceToCoordinate` 定位；`priceFormat` `toFixed(1)+"%"`；警告值 23.3、危险 29。
  4. pane3：个股 HHI，颜色 `#00897B`，面积填充 `rgba(0,137,123,0.08)`，warn 15.2、danger 17.3，precision 1，无后缀；数据 `stock_hhi` / `stock_hhi_ma`。
  5. pane4：CSD，颜色 `#E65100`，面积填充 `rgba(230,81,0,0.08)`，warn 3.2、danger 3.5，precision 2，后缀 "%"；数据 `csd_weighted` / `csd_ma`。
  - 图例（`de` 叠层）：pane1 `全A成交额`（`#E91E63` 加粗）+ `ze(latest.amount)`；pane2 `行业CR3`（`#1976D2`）+ `industry_cr3.toFixed(1)%` + `MA5: cr3_ma.toFixed(1)%`（同色）；pane3 `个股HHI`（`#00897B`）+ `stock_hhi.toFixed(1)` + `MA5: stock_hhi_ma.toFixed(1)`；pane4 `CSD`（`#E65100`）+ `csd_weighted.toFixed(2)%` + `MA5: csd_ma.toFixed(2)%`。主图 `Ee` children 追加 `<span style:color:#F9A825>活跃市值</span>`。
  - 移动 `De`：label "行业成交额集中度 CR3"，value `${industry_cr3.toFixed(1)}%`，detail `MA5 ${cr3_ma.toFixed(1)}%`（在 hover 日/最新值中取值）。
- 无表格/筛选/下钻。

## B.11 连板高度 `limit-up-height`

- 路由：`/indicators/limit-up-height`（公开，title "市场指标"）。说明（3749–3752）：衡量全A短线情绪与高标空间；上方上证指数 K，下方每日最高连续收盘涨停板数；连板高度=同一股票在相邻市场交易日连续收盘涨停的天数，周末/法定休市不打断，停牌或中间交易日未涨停会打断；柱色按高度分级：1板灰、2板天蓝、3–4板琥珀、5板及以上红；翠绿线涨停家数，紫色线二板以上家数；标题同时展示最高板股票及完整梯队分布。
- 数据 `fn(t=750,{includeIndexBars=true})`（868–875）→ **`GET /api/market-indicators/limit-up-height?days=${t}${n ? "" : "&include_index_bars=false"}`**。组件 `Mn`（904–1061）用 `Sn(t)=fn(t,{includeIndexBars:false})`（901–903）。主图指数 `ge("limit-up-height-primary-index", days, t)`（默认 `It`）。
- 返回字段：`height_series[]`, `wave_periods[]`。`height_series` 项：`date, max_height, limit_up_count, multi_board_count, height_distribution {板数: 家数}, leaders[{name,...}]`。
- **颜色 `Qt(h)`**（884–886）：`h>=5 → #EF4444`（红），`h>=3 → #F59E0B`（琥珀），`h>=2 → #0EA5E9`（天蓝），否则 `#94A3B8`（灰）。
- 辅助：`kn(t)`（887–889）`height_distribution` 按数字键升序拼接 `"${板}板:${家数}"`，空格双分隔；空→"无涨停"。`wn(t)`（890–892）：`leaders` 前 4 个 `name` 用 `、` 连接，多于 4 个追加 ` 等${leaders.length}只`；空→"-"。`Nn(t,n)`（893–900）：按周/月分组（`rt(t,n)`）聚合：`date=组最后一天`，`max_height=max`，`limit_up_count=max`，`multi_board_count=max`，其余字段取组内 `max_height` 最大那一行。
- 图表 2 pane，stretch `[40,30]`：
  - pane0 指数 K + 趋势（`Me`）+ `Ee` 图例，children 追加"活跃市值"（`#F9A825`）。
  - pane1：**柱状图 `Be`**（`priceScaleId:"right"`, `base:0`, `lastValueVisible:false`, `priceLineVisible:false`），`priceFormat` custom `${v.toFixed(0)}板`，`minMove:1`；`mode: Oe.Normal`，`scaleMargins{top:.12,bottom:.02}`，`minimumWidth:48`；柱色 `Qt(max_height)`。**两条线（左价格轴）**：涨停家数 `#10B981`（`Kt`，翠绿）、二板以上 `#8B5CF6`（`Xt`，紫），lineWidth2，`crosshairMarkerVisible:false, lastValueVisible:false, priceLineVisible:false`，`autoscaleInfoProvider:_n`（最大值下限 1），价格格式 `${Math.max(0,v).toFixed(0)}家`，`minMove:1`；左轴 `leftPriceScale`（桌面 `visible: !r`，`mode Normal`，`scaleMargins{top:.12,bottom:.05}`，`minimumWidth:48`）。
  - pane1 图例（`de`, left `r?6:56`，fontSize 12）：`最高连板 ${U?.max_height ?? 0}板`（色 `Qt(max_height)` 加粗）、`最高板：${wn(U)}`、`涨停：${U?.limit_up_count ?? 0}`（`#10B981`）、`二板+：${U?.multi_board_count ?? 0}`（`#8B5CF6`）、`梯队 ${kn(U)}`（`#666`）。移动字体/间距略变化（columnGap 8，flex-wrap）。
  - 移动 `De`：label `最高连板`，value `${max_height} 板`，detail `涨停 ${limit_up_count ?? "—"} · 二板以上 ${multi_board_count ?? "—"}`。
- 无表格/筛选/下钻。

---

## B.12 观察到的端点/字段速查

| 指标 id | 数据端点（GET） | 关键返回字段 |
|---|---|---|
| market-temperature | `/api/market-indicators/temperature?days=&include_index_bars=false`（匿名时省略凭据） | temperature_series[{date,temperature_raw,temperature,regime,direction}], wave_periods, status{latest_is_complete,latest_component_count,latest_complete_date,latest_calculated_date}, access{latest_date,latest_locked} |
| market-rise-count | `/api/market-breadth/right-side-ratio?days=&include_index_bars=false` | ratio_series[{date,rise_count,...}] |
| market-breadth | 同上（读 ratio） | ratio_series[{date,ratio,right_count,total_count}] |
| market-concentration | `/api/market-concentration/industry-cr?days=&include_index_bars=false` | cr_series[{date,industry_cr3,cr3_ma,stock_hhi,stock_hhi_ma,csd_weighted,csd_ma}], wave_periods, alla_amounts[{date,amount}] |
| limit-up-height | `/api/market-indicators/limit-up-height?days=&include_index_bars=false` | height_series[{date,max_height,limit_up_count,multi_board_count,height_distribution,leaders}], wave_periods |
| market-valuation | `/api/market-indicators/valuation?days=1250&include_index_bars=false`；指数 `/api/market-indicators/valuation/index/<symbol>?days=`；排行 `/api/market-indicators/valuation/ranking` | valuation_series[{date,valuation_score,pb_percentile,pe_percentile,median_pb,aggregate_pb,aggregate_pe,valid_stock_count,universe_stock_count}], status, series（指数）, rows（排行） |
| dividend-bond-spread | `/api/market-indicators/dividend-bond-spread?days=5000` | series[{date,index_code,dividend_yield,spread,estimated_net_spread,completed_fiscal_dividend_yield,completed_fiscal_spread,bond_yield,ttm_schedule_status,ttm_yield_premium}], benchmarks[{code,name,color}], status{history_complete,estimated_history} |
| national-team | `/api/market-indicators/national-team?view=chart｜shares｜index&index_category&index_name｜dividend` | 见 B.4 |
| active-market-cap | `/api/market-indicators/active-market-cap?days=5000` | series[{date,value,change_pct,...}], wave_periods |
| margin-balance | `/api/margin-balance` | series[{date,balance_yuan}], latest_source |
| market-cap-gdp | `/api/market-cap-gdp` | series[{date,ratio_pct,market_cap_yi,gdp_yi,gdp_year,gdp_quarter,gdp_release_date,gdp_stage}] |
| 主图指数（全部指标） | 主包 `bs(symbol, days, signal)`（指数 K 线，URL 未在本文件；见第一部分 api-inventory） | bars[{date,open,high,low,close,change_pct,amount,trend_short,trend_long,...}] |

通用 `include_index_bars=false` 的语义（从用法判断）：该接口同时会顺带返回指数 K 线数据，指标页自己用 `bs()` 单独拉指数，所以关闭以减小返回体积；缺省为 true。
