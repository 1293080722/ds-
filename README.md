# 投资科学 · 本地高保真复刻

对 [touzikexue.com](https://touzikexue.com/) 公开页面所做的本地可运行复刻：还原其红白配色、顶部导航、AI 投研子导航、卡片/表格/热力图/K 线/指标图布局，并把行情与研报快照、策略回测、11 个市场指标、自定义选股、账号、会员、自选、订单和管理后台都做成了本地可操作的功能。

> **2026-12-22 深度逆向更新（v2）**：除界面外，继续对原站公开的 React/Vite 编译产物做了静态逆向，提取路由表、数据接口、字段、图表语义与权限规则；随后用原站公开快照重建了 `策略回测` 与 `11 个市场指标` 的真实数据视图，并新增 `自定义选股` 本地实现。报告见 [`docs/reverse-indicators-routes.md`](docs/reverse-indicators-routes.md) 与 [`docs/reverse-strategy-backtest.md`](docs/reverse-strategy-backtest.md)。
>
> **2026-12-22 策略板块重做（v3）**：逐张核对原站 10 张策略卡并重建公开详情页 `/strategies/:strategyId`（活跃市值 6 张、温度计 3 张、周线 KDJ 1 张）。卡片不再跳登录弹层；详情页按原站纵向分区重做为策略主图、收益风险指标、交易规则、交易记录和年度表现，支持日/周/月、复权、多指数轮动切换、买卖点、完整交易记录页，以及主图滚轮缩放时间轴、按住拖动平移、悬停提示。策略回测净值图同步加入滚轮缩放/拖动交互。

> 本项目仅用于界面复刻与技术学习，不接入真实支付、不调用外部大模型、不构成任何投资建议。原站内容、商标与数据的权利归原权利人所有。

## 策略指标每日监控（新增）

`monitor/` 是一套与站点相互独立的 Python 标准库监控程序：每个交易日北京时间 **14:30** 检查全部 10 个策略对应的指数指标，生成中文买入/卖出触发日报并发送到 QQ 邮箱。GitHub Actions 工作流位于 [`.github/workflows/strategy-monitor.yml`](.github/workflows/strategy-monitor.yml)，详细规则、数据源、时效边界与部署说明见 [`docs/strategy-monitor.md`](docs/strategy-monitor.md)。

- 监控范围：温度计抄底 3 个 ETF、活跃市值单 ETF 3 个、活跃市值三指数/五指数/五指数前两名轮动 3 个、周线 KDJ 红利低波 ETF 1 个。
- 数据：原站公开策略规则 + 活跃市值/市场温度/512890 周线 + 腾讯实时行情（用于轮动涨幅和当周 KDJ 预估）。
- 输出：逐项状态、触发/不触发原因、数据时效告警、轮动候选排名、HTML/纯文本报告及 JSON；HTML 邮件底部内嵌目标网站 **10 个策略详情页当日图表截图**（Playwright 生成，`cid:` 内联附件），截图同时作为 Actions artifact 保留 14 天。
- 已上线验证：离线单测 **24/24 通过**，公开源实时 dry-run 通过，QQ SMTP 登录与真实发信成功；代码已推送至 [1293080722/ds-](https://github.com/1293080722/ds-)，Actions Secrets 已配置，工作流 `Strategy Indicator Monitor` 处于 active。最近一次带图表截图的 `workflow_dispatch` [运行成功](https://github.com/1293080722/ds-/actions/runs/50994331883)，QQ 收件箱确认邮件正文含图表区、10 个匹配的 `cid:` 内联 PNG（无失败告警）。定时规则为工作日北京时间 14:30。

```bash
# 离线生成示例报告，不发邮件
python -X utf8 -m monitor.run --fixtures-dir tests/fixtures/monitor \
  --now 2026-12-22T14:30:00+08:00 --dry-run \
  --json-out report.json --html-out report.html --text-out report.txt
```

需要生成邮件底部图表时，在 GitHub Actions 中工作流会自动安装 Chromium 与 Noto CJK 中文字体并加 `--charts-dir screenshots`；本地可先 `pip install -r requirements-screenshots.txt`、`playwright install chromium` 再执行带 `--charts-dir` 的命令。截图失败不会丢数字报告，但会在邮件中明确显示警告。

## 一键启动

**Windows**

```bat
start.bat
```

**macOS / Linux**

```bash
chmod +x start.sh
./start.sh
```

也可以直接运行：

```bash
python -X utf8 server.py --host 127.0.0.1 --port 8765
```

打开 <http://127.0.0.1:8765/>。仅依赖 Python 3.10+ 标准库，**无需安装任何第三方包**。首次启动会自动创建 `storage/touzikexue.db` 并写入演示账号；数据快照在 `data/`，断网也可浏览。

## 演示账号与权限

| 身份 | 邮箱 | 密码 | 权限 |
| --- | --- | --- | --- |
| 站点管理员 | `admin@touzikexue.local` | `Admin@123456` | 全部会员权限 + 管理后台 |
| 高级会员 | `pro@touzikexue.local` | `Pro@123456` | 全部权益（策略增强指标、深度研究精选、热门概念等） |
| 普通会员 | `member@touzikexue.local` | `Member@123456` | AI 简报、本地生成研报、投研助手、财务打分、自选 |
| 免费用户 | `demo@touzikexue.local` | `Demo@123456` | 公开行情与公开投研内容 |

「权限自己开」已实现为真正的本地会员/权限系统：

- 在 **会员中心** 登录后选择普通会员 / 高级会员、月付 / 3 个月 / 12 个月，点击开通即可即时生效；也会写入订单。纯本地模拟支付，不产生真实扣款。
- 在 **管理后台 → 用户与权限** 可修改用户角色、会员套餐、启用/停用、延长 30 天有效期、新建用户；所有管理操作写入操作审计。
- 在 **个人中心** 可查看资料、当前套餐与订单。

> 安全提示：以上是演示账号。若要用于共享环境，请先修改默认管理员密码与 `TOUZIKE_ADMIN_PASSWORD`，不要暴露到公网。

## 页面路由

| 路由 | 页面 |
| --- | --- |
| `#/ai` | AI 投研 → 每日分析（早盘 / 午盘日报、历史交易日、Markdown 表格、问 AI） |
| `#/ai/stock-research`、`#/ai/stock-research/:symbol` | 股票投研（最近研报侧栏、报告阅读、一键生成、加入自选） |
| `#/ai/assistant` | 投研助手（本地规则 + 快照数据问答） |
| `#/ai/events`、`#/ai/industry` | 重磅事件、产业分析（本地研究摘要） |
| `#/daily-watch` | 每日看盘（日期/市场切换、市场温度仪表盘、主要指数、分时图、涨跌分布、涨停/跌停/可转债） |
| `#/sector-heatmap`、`#/heatmap` | 板块热度（矩形树图、列表、A 股/美股/港股、热门概念/行业/概念、涨跌/温度/市值/等权、下钻） |
| `#/screener/strategy-renko` 等 9 个策略 | 选股（策略切换、历史运行日、板块/概念/财务筛选、搜索、排序、加入自选） |
| `#/search` | 股票搜索 |
| `#/watchlist` | 自选股管理（按登录用户隔离） |
| `#/kline/600519` 等 | K 线工作台（分时/日/周/月、前复权、MA、成交量、KDJ；红涨绿跌） |
| `#/indicators`、`#/indicators/market-temperature` 等 11 个指标 | **市场指标 v2**：市场温度、上涨家数、活跃市值、国家队持仓、融资余额、A股市值/GDP比、估值位置、红利股债利差、市场宽度、市场集中度、连板高度。真实公开快照 + K 线、温度/估值带、ETF 份额、多序列、成交额与估值排行弹窗。 |
| `#/strategies` | 策略（活跃市值、温度计、周线 KDJ、红利低波与活跃市值增强共 10 张卡；真实净值曲线、收益与风险指标） |
| `#/strategies/:strategyId`、`#/strategies/:strategyId/trades` | **策略详情 v3（公开）**：策略主图（日/周/月、复权、轮动标的下拉、MA、买卖点、滚轮缩放/拖动）、收益风险指标、交易规则、交易记录和年度表现；完整交易记录页 |
| `#/strategy-backtest`、`#/strategy-backtest/:runId`、`#/strategy-backtest/:runId/kline/:symbol` | **策略回测 v2**：4 条公开运行记录；详情页含策略规则、15 项统计、净值曲线（活跃市值波段背景、市场多头背景、3 个基准、线性/对数）、收益分布直方图、153 笔买卖明细、策略原始 K 线定位；`#/backtest` 兼容跳转。 |
| `#/custom-screener` | **自定义选股**：访客登录提示与禁用态；登录后可添加条件（财务评分、策略评分、现价、涨跌幅、流通股本）、保存策略、历史记录、在本地公开快照上运行筛选并加入自选。条件与历史仅存浏览器。 |
| `#/research` | 深度研究（公开研究摘要 + 高级会员精选） |
| `#/membership` | 会员中心（价格表、权益、本地开通订单） |
| `#/account`、`#/login`、`#/register` | 个人中心、登录、注册 |
| `#/admin` | 管理后台（用户与权限、操作审计） |
| `#/about` | 关于与免责声明 |

> 兼容旧地址：`#/heatmap`、`#/backtest`、`#/ai/assistant`（原站为 `#/ai/research-assistant`）均保留映射。原站还有部分登录后或低优先级路由（如 `financial/:symbol`、`daily-watch/limit-wall` 等），本项目未逐一实现；其路由与线索已整理进逆向报告。

## 从公开前端源码中逆向到了什么

- 原站是 **React + Vite** 单页应用，公开入口 `main-Bxc8lpVn.js` 内嵌 65 条路由（61 条 public、4 条 authenticated），页面组件按 chunk 懒加载：`StrategiesPage`、`StrategyDetails`、`StrategyBacktestListPage / DetailPage / KLinePage`、`IndicatorPage`、`CustomScreenerPage` 等。公开产物没有 source map，我们仅对公开静态文件做格式化与符号级阅读，没有绕过登录或调用私有接口。
- **策略**：`/api/strategies/cards` 返回 10 张卡片，含温度计信号（`temperature_signal`）、ETF 阈值（`etf`）与活跃市值轮动字段；`/api/strategies/cards/:id?view=page` **公开返回**详情所需的净值历史、ETF 日线、行情/指标序列、温度计抄底数据、周线 KDJ、轮动候选、交易记录与年度风险指标。本项目据此实现策略列表与公开详情页（不再使用旧登录弹层）；旧 `/api/strategies/:id` 保留原来的 401/权益校验语义以兼容旧接口。
- **策略回测**：真实接口是 `/api/strategy-backtest/runs`，不是 `/api/backtest/*`。每个运行 ID 下有 `detail / trades / daily / benchmark` 四份 JSON；共 4 条公开记录（确认阳线-b2、砖形图策略、两条趋势回调-b1）。净值曲线的波段/多头背景直接取自 `daily` 的 `in_active_wave`、`is_market_bull`、`wave_start_today`、`wave_end_today`，基准来自 `benchmark.series`，图表切换、提示框与买卖明细均为前端真实数据渲染。详细字段、指标公式与客户端计算边界见 [`docs/reverse-strategy-backtest.md`](docs/reverse-strategy-backtest.md)。
- **指标**：官方 11 个指标分别来自不同公开端点（`/api/market-indicators/temperature`、`/api/market-indicators/active-market-cap`、`/api/market-breadth/right-side-ratio`、`/api/market-concentration/industry-cr`、`/api/market-indicators/dividend-bond-spread`、`/api/market-indicators/national-team`、`/api/market-indicators/valuation`、`/api/market-indicators/market-cap-gdp`、`/api/market-indicators/margin-balance`、`/api/market-indicators/limit-up-height` 等）。本项目在本地统一映射到 `/api/market-indicators/*` 与 `/api/market-breadth/*`、`/api/market-concentration/*`，全部返回原站公开快照的真实字段，不使用随机数绘图。路由表、11 指标语义、颜色与图表规范见 [`docs/reverse-indicators-routes.md`](docs/reverse-indicators-routes.md)。
- **配色与布局**：沿用原站实测的 `#e1251b` 品牌红、暖白画布、白卡片浅灰描边、红涨绿跌、等宽数字；回测页与指标工作台延续原站的紧凑表格、纵向堆叠图表、左侧指标列表和工具栏。策略列表/详情（活跃市值、轮动、周线 KDJ、交易记录）、回测列表/详情、指标工作台、自定义选股均已在本机 Edge 中实拍验证。

所有页面均为自适应布局，桌面宽屏、笔记本与窄屏都有对应的栅格/折叠规则。

## 视觉复刻要点

- **主色**：投资科学红 `#e1251b`，深红悬停 `#c91e15`；品牌区为整块红色背景 + 白色图形/文字。
- **涨跌色**：A 股习惯红涨 `rgb(219 38 38)`、绿跌 `rgb(0 150 96)`；指数/个股数字用等宽数字特性。
- **中性色**：暖灰画布 `rgb(246 245 243)`，纯白卡片，浅灰描边 `rgb(232 234 238)`，正文 `rgb(18 26 36)`，次要文字 `rgb(102 112 128)`。
- **布局**：固定居中内容区、贴顶白底双层导航、AI 子导航五等分卡片、日期 pill 条、筛选条、3 列策略卡、11 列指数卡、K 线工作台三段式；均按原站截图逐页比对。
- **图形**：K 线、分时、成交额、KDJ、温度面积、仪表盘、评分条、矩形树图、策略净值全部用原生 Canvas 绘制，无外部图表库，不需要联网。策略详情主图与回测净值图还支持滚轮缩放时间轴、按住拖动平移；缩放后买卖点密度和周/月聚合自动重算。
- **字体**：`PingFang SC / Microsoft YaHei UI / Noto Sans SC` 系统字体栈，不下载字体。

预览图见 `previews/`（由本地运行页面实拍）：

| AI 投研日报 | 每日看盘 |
| --- | --- |
| ![AI 投研日报](previews/ai-daily.jpg) | ![每日看盘](previews/daily-watch.jpg) |

| 板块热度 | K 线工作台 |
| --- | --- |
| ![板块热度](previews/sector-heatmap.jpg) | ![K 线工作台](previews/kline.jpg) |

| 策略列表 v3 | 策略详情 · 活跃市值 v3 |
| --- | --- |
| ![策略列表](previews/strategies.jpg) | ![策略详情](previews/strategy-detail-v3.jpg) |

| 策略详情 · 五指数轮动 v3 | 策略详情 · 周线 KDJ v3 |
| --- | --- |
| ![五指数轮动](previews/strategy-rotation-v3.jpg) | ![周线 KDJ](previews/strategy-kdj-v3.jpg) |

| 策略交易记录 v3 | 选股 |
| --- | --- |
| ![策略交易记录](previews/strategy-trades-v3.jpg) | ![选股](previews/screener.jpg) |

| 策略回测列表（v2） | 策略回测详情 · 净值曲线（v2） |
| --- | --- |
| ![策略回测列表](previews/strategy-backtest.jpg) | ![策略回测详情](previews/strategy-backtest-detail.jpg) |

| 策略回测 · 买卖明细（v2） | 市场指标工作台 · 市场温度（v2） |
| --- | --- |
| ![策略回测买卖明细](previews/strategy-backtest-trades.jpg) | ![市场指标工作台](previews/indicators-v2.jpg) |

| 策略回测净值图缩放提示 | 逆向报告 |
| --- | --- |
| ![策略回测净值图缩放提示](previews/strategy-backtest-zoom.jpg) | 公开 bundle 静态分析与接口契约沉淀在 `docs/`，不随预览图加载。 |

## 目录结构

```text
touzikexue-clone/
├─ server.py              # Python 标准库 HTTP 服务：静态 SPA + JSON API + SQLite
├─ static/
│  ├─ index.html          # SPA 壳
│  ├─ favicon.svg
│  ├─ css/                # base / pages / custom / enhance / strategy / responsive
│  └─ js/                 # core, charts, markdown, pages-market/ai/account/backtest/indicators/strategies/extra, main
├─ data/                  # 公开页面时点快照 + 原站公开回测/指标响应（12 MB，92 个 JSON）
├─ docs/                  # 原站公开 bundle 逆向报告（路由、指标、回测、字段与权限）
├─ monitor/               # 每日策略指标监控（抓取/计算/邮件/CLI，仅标准库）
├─ .github/workflows/     # strategy-monitor.yml：工作日北京时间 14:30 自动运行
├─ tests/test_api.py      # 10 组端到端 API 集成测试（使用独立临时数据目录）
├─ tests/test_monitor.py  # 22 个监控规则/指标/报告/CLI/SMTP 单测 + 真实响应 fixture
├─ docs/strategy-monitor.md # 监控口径、时效边界、GitHub/QQ 邮箱部署步骤
├─ previews/              # 本地页面实拍预览（含 v3 策略详情与 v2 回测/指标）
├─ start.bat / start.sh   # 启动脚本
└─ storage/               # 运行时生成：SQLite 数据库、日志、K线缓存
```

## 数据与接口

后端为同源的 `/api/*` JSON 接口，前端与后端分离，可直接复用：

- **行情快照**：`/api/daily-watch`、`/api/daily-watch/index-snapshots`、`/api/daily-watch/market-amount`、`/api/daily-watch/limit-stocks`、`/api/daily-watch/sector-rankings`、`/api/sector-indicators/heatmap`、`/api/market-indicators/temperature`、`/api/instruments/search`、`/api/instruments/:symbol/daily-bars` 等。
- **策略回测（真实公开快照）**：`GET /api/strategy-backtest/runs`、`GET /api/strategy-backtest/runs/:runId`、`/trades`、`/daily`、`/benchmark`。共 4 套回测、153–385 笔交易/套、362 条日净值与 3 条对比基准；只读公开数据，不含真实账户。
- **市场指标（真实公开快照）**：`GET /api/market-indicators/temperature-v2?days=250`、`/api/market-indicators/active-market-cap`、`/national-team?view=chart|shares|dividend`、`/margin-balance`、`/market-cap-gdp`、`/valuation?days=250`、`/valuation/ranking`、`/dividend-bond-spread`、`/limit-up-height`、`/api/market-breadth/right-side-ratio`、`/api/market-concentration/industry-cr`。
- **AI 投研**：`/api/daily-market-analyses/dates`、`/api/daily-market-analyses/:date`、`/api/stock-analyses/recent`、`/api/stock-analyses/:symbol`、`POST /api/stock-analyses/generate`、`POST /api/ai/assistant`、`/api/quant-research/articles`、`/api/premium/insights`。
- **选股/策略**：`/api/screener/strategies`、`/api/screener/:key/latest`、`/api/screener/:key/hot-concepts`、`/api/screener/industry-concept-options`、`/api/screener/factor-dims`、`/api/strategies/cards`、`/api/strategies/cards/:id?view=page`（公开策略详情快照）、`/api/strategies/:id`（旧接口，需登录 + 策略详情权益）。
- **账号/权限**：`POST /api/auth/register|login|logout`、`GET /api/auth/me`、`PATCH /api/auth/profile`、`POST /api/auth/change-password`、`GET /api/meta`、`GET /api/membership/plans`、`GET /api/membership/me`、`POST /api/membership/subscribe`（本地模拟支付）、`GET|POST /api/watchlist`、`DELETE /api/watchlist/:symbol`、`GET /api/admin/users`、`PATCH /api/admin/users/:id`、`GET /api/admin/audit`。
- **统一响应**：错误返回 `{"error":"...","code":"..."}` 与对应 HTTP 状态；登录用 `Authorization: Bearer <token>`。未登录、无权益、参数非法、无权限都有明确 4xx。

### 数据来源与边界

- 行情与报告内容是 **2026-12-22 的公开页面时点快照**（原站公开页面/公开网络请求），不是实时行情，不会自动变成实时数据。
- 部分 K 线代码优先读取 `data/kline-*.json`；若本地没有相应标的，会尝试请求原站公开接口并把结果缓存到 `storage/cache/`，失败时返回本地错误提示。核心 `600519 / 688256 / 000001 / 510300` 等均已内置快照，可离线使用。
- 研报生成、投研助手回答等均为 **本地规则/模板生成**，不会把问题发给外部模型；生成结果存在本地数据库。策略回测、10 张策略详情与 11 指标是公开历史数据快照，非实时计算；自定义选股的条件筛选在浏览器本地对公开策略快照执行，历史/已保存策略只存在浏览器。
- 原站需要登录后才能确认的页面/接口（例如站内支付回调、真实账户资产）没有抓取，改为在本地实现同类功能与权限，不涉及绕过登录、验证码、付费墙或攻击原站。
- 为保持界面高保真，部分公开快照内容（新闻标题、报告摘要、策略历史数据）来自公开页面；仅作演示，不代表当前真实市场。

## 测试

```bash
cd touzikexue-clone
python -X utf8 -m unittest discover -s tests -p "test_api.py" -v
python -X utf8 -m unittest discover -s tests -p "test_monitor.py" -v
```

测试覆盖：公开元数据/健康检查、行情快照、**回测 4 套记录与明细一致性、11 指标接口字段与条数、10 张策略卡片及全部公开详情接口（404/旧接口 401 兼容）**、自选登录隔离、套餐权益、本地模拟购买、管理员改权限与审计、注册登录登出、投研助手、前端资源与 SPA 回退。监控测试覆盖腾讯行情解析、AMC 单/两日触发与 MA10 退出、温度阈值、轮动排名、周 KDJ 复现与实时更新、完整报告、邮件 MIME、SMTP over SSL 登录/发送调用、CLI 交易日 gate。最近一次 **API 10/10 + 监控 22/22 通过**；所有 JS 均经 `node --check`。

## 配置项

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | `8765` | 默认端口（`--port` 优先） |
| `TOUZIKE_STORAGE` | `./storage` | SQLite、日志、缓存目录 |
| `TOUZIKE_ADMIN_EMAIL` | `admin@touzikexue.local` | 首次初始化管理员邮箱 |
| `TOUZIKE_ADMIN_PASSWORD` | `Admin@123456` | 首次初始化管理员密码 |
| `QQ_SMTP_USER` | — | 监控发件 QQ 邮箱（GitHub Secret 或本地环境变量） |
| `QQ_SMTP_AUTH_CODE` | — | QQ 邮箱 SMTP 授权码（不是登录密码） |
| `MAIL_TO` | 同 `QQ_SMTP_USER` | 监控收件邮箱 |

重置本地数据：停止服务后删除 `storage/touzikexue.db`（以及 `-wal/-shm`，如有），再次启动会自动重新初始化演示账号。
