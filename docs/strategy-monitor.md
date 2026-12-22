# 策略指标每日监控

这套监控与网站前端相互独立，只读取公开策略规则、公开指标接口和腾讯实时行情，在每个交易日北京时间 **14:30** 检查全部 10 个策略，并把“买入触发 / 卖出触发 / 继续持有 / 暂不触发 / 数据未更新”的逐项判定发送到 QQ 邮箱。

- 入口：`python -X utf8 -m monitor.run`
- 工作流：`.github/workflows/strategy-monitor.yml`
- 默认运行时间：`cron: "30 6 * * 1-5"`（GitHub Actions 用 UTC，06:30 UTC 即北京时间 14:30）
- 依赖：Python 3.10+ 标准库（判定、渲染、SMTP）；GitHub Actions 的图表截图步骤额外安装 `requirements-screenshots.txt` 的 Playwright/Chromium 与 `fonts-noto-cjk`
- 报告格式：纯文本 + 响应式 HTML 邮件 + 结构化 JSON；HTML 邮件底部内嵌目标网站 10 个策略详情页的当日图表截图；报告与截图同时作为 Actions artifact 保存 14 天
- 当前状态：**已部署并端到端验证成功**。离线测试 **24/24 通过**，实时公开源 dry-run 通过；代码已推送到 [1293080722/ds-](https://github.com/1293080722/ds-) 的 `main`，Actions Secrets 已写入，工作流 `Strategy Indicator Monitor` 已启用。最近一次带图表截图的 `workflow_dispatch` [运行成功](https://github.com/1293080722/ds-/actions/runs/50994331883)，QQ 收件箱确认邮件含 10 张匹配 `cid:` 的内联 PNG（约 2.85 MB、无失败告警）。后续按工作日北京时间 14:30 自动运行。邮件主题与发件人显示名现统一为「镜像网站策略监控」。

## 今天（2026-12-22）的信号

14:30 的运行按今日最新公开数据计算；结果会随盘中数据变化，以下仅是本机 dry-run 的时点快照。

| 策略 | 最新状态 | 今日判定 | 依据 |
| --- | --- | --- | --- |
| 温度计抄底 · 沪深300ETF | 空仓 | **买入触发** | 原始温度 27.78 < 30 |
| 温度计抄底 · 科创50ETF | 空仓 | **买入触发** | 原始温度 27.78 < 30 |
| 温度计抄底 · 创业板ETF | 空仓 | **买入触发** | 原始温度 27.78 < 30 |
| 活跃市值 · 沪深300ETF | 空仓 | 暂不触发 | 单日 -1.57%、两日 -1.10%，均未达到 4% |
| 活跃市值 · 科创50ETF | 空仓 | 暂不触发 | 同上 |
| 活跃市值 · 创业板ETF | 空仓 | 暂不触发 | 同上 |
| 活跃市值 · 三指数择强 | 空仓 | 暂不触发 | 入场条件未满足；候选实时涨幅见邮件 |
| 活跃市值 · 五指数择强 | 空仓 | 暂不触发 | 入场条件未满足；候选实时涨幅见邮件 |
| 活跃市值 · 五指数前两名等权 | 空仓 | 暂不触发 | 入场条件未满足；候选实时涨幅见邮件 |
| 周线 KDJ · 红利低波ETF | 空仓 | 暂不触发 | 当周实时预估 J≈46.06，未到 J≤0 |

汇总：**买入触发 3、卖出触发 0、继续持有 0、暂不触发 7、数据未更新 0**。

指标时点：

- 活跃市值：数值 133,797，单日 -1.57%，两日累计 -1.10%，10 日均线 139,846.20；低于 MA10。公开接口只给日期，没有分时计算时间。
- 市场温度：原始值 27.78、综合值 35.109；源计算时间为 2026-12-22 11:33，客观落后于 14:30。该滞后会在邮件中以 WARN 提示。
- 周线 KDJ（512890）：公开周线最后一根是 2026-12-21 所在未完成周，其收盘仍为上一交易日值；监控使用腾讯实时价更新当周 high/low/close 后重算。13:58 的实时预估值 J≈46.06。
- 配置基线是 2026-12-21 收盘后公开的“当前空仓”状态。重复运行不会改写或推进基线。

> 这里的“触发”按策略约定的当日（周 KDJ 为当周最后交易日）收盘执行口径描述，不预测收益，也不代表实际成交价；14:30 的盘中值仍可能变化。本工具不构成投资建议。

## 监控范围与规则

| 分组 | 策略数 | 规则 |
| --- | ---: | --- |
| 温度计抄底 | 3 | 使用**原始温度**；严格 `< 30` 买入，严格 `> 30` 卖出；空仓时产生买入触发，持仓时产生卖出触发 |
| 活跃市值（单 ETF） | 3 | 空仓时：当日涨幅 `>= 4%` **或** 两日累计涨幅 `>= 4%` 买入；持仓时：活跃市值 `< MA10` 卖出 |
| 活跃市值（轮动） | 3 | 入场条件同上且需处于多头区间；三指数/五指数/五指数前两名等权分别从候选 ETF 中按当日可交易涨幅选第 1 名、第 1 名、前 2 名；前两名等权各 50%，不足两只空仓等待。退出条件为活跃市值跌破自身 MA10 |
| 周线 KDJ | 1 | 512890 的 KDJ(9,3,3)，`J <= 0` 买入，`J >= 100` 卖出；用实时价更新当周未完成周线后计算 |

实现中几个容易忽略的细节：

1. 活跃市值的两日涨幅是 `今日值 / 前两日值 - 1`，中间那一天不参与比值；单日涨幅与两日涨幅是“或”的关系。
2. 经 2026-10～11 月历史交易验证，活跃市值入场的公开规则**没有**“必须站上 MA10”限制；多个已成交例子在低于 MA10 时单日或两日涨幅达标入场。MA10 只用于持仓退出。
3. 空仓时“跌破 MA10”可以成立，但不会产生卖出触发；持仓且跌破才产生卖出触发。
4. 温度计抄底的阈值与公开卡片的 `temperature_signal=raw`、`threshold=30` 一致；不用综合温度替代。
5. 周 KDJ 递推：K、D 初值 50，`RSV=(C-L9)/(H9-L9)*100`，`K=2/3*K_prev+1/3*RSV`，`D=2/3*D_prev+1/3*K`，`J=3K-2D`。离线测试复现了公开历史的 2026-12-18 `J=57.1774`，以及 12-21 未完成周 `J=40.2966`。
6. 任何核心指标日期不等于当日交易日时，相关策略标记“数据未更新”，绝不产生触发。

## 数据源与时效

| 数据 | 来源 | 用途 |
| --- | --- | --- |
| 10 个策略的公开卡片 | `https://touzikexue.com/api/strategies/cards` | 策略 ID、阈值、执行方式、ETF/轮动候选、前收盘基线状态 |
| 活跃市值 | `https://touzikexue.com/api/market-indicators/active-market-cap` | 当日值、前值、MA10、MACD 等；250 条日序列 |
| 市场温度 | `https://touzikexue.com/api/market-indicators/temperature` | 原始温度、综合温度、状态与方向；250 条日序列 |
| 512890 周线 | `https://touzikexue.com/api/instruments/512890/weekly-bars?limit=1000` | 历史已完成周线、最近 9 周高低点、公开 KDJ 基线 |
| 实时行情 | `https://qt.gtimg.cn/q=sh000001,sh512890,sh510300,sh588000,sz159915,sh510500,sh512100` | 上证指数日期作为交易日 gate；ETF 实时价格/涨跌停牌状态；更新周 KDJ 与轮动排名 |

时效处理：

- **交易日 gate**：只有北京时间周一至周五，且腾讯上证指数行情日期等于今天，才自动发信；否则写 `skipped` 报告、退出码 0，不发送。法定节假日会因为指数行情仍是上一交易日而被跳过。
- 市场温度是原站公开 API，最新计算时间是 11:33；它可能没有包含 14:30 的盘中变化。邮件用 WARN 明示。若需要更严格的实时温度，应另接数据源，而不是伪造或把 11:33 的值当成 14:30 的分析值。
- 腾讯实时行情有约 1～3 分钟延迟；若抓取时间距运行时间过久，会写入 `QUOTE_LAG` 或 `QUOTE_STALE` 提示。周 KDJ 用的是“当周实时预估”，不等同于收盘后的官方周线。
- 所有 URL、字段与阈值集中在 `monitor/config.py` 和 `monitor/indicators.py`，数据源变更时只需修改这一处。

## 部署到 GitHub（已配置完成）

目标仓库 `https://github.com/1293080722/ds-` 已推送 `main` 分支，已写入 Actions Secrets `QQ_SMTP_USER`、`QQ_SMTP_AUTH_CODE`、`MAIL_TO`，并成功运行工作流。QQ 邮箱配置在本机与 GitHub Actions 中都验证了真实发送。以下步骤用于换仓库、轮换密钥或重新部署。

### 1. 创建仓库 / 推送代码

本地仓库需要至少有 `monitor/`、`.github/workflows/strategy-monitor.yml`、`tests/test_monitor.py`、`tests/fixtures/monitor/`、`README.md`、`docs/strategy-monitor.md`。如果使用本项目的完整站点，把整个 `touzikexue-clone/` 推到同一仓库即可；`.gitignore` 已排除 `_research/`、`storage/`、运行报告和临时目录。

需要用有 `repo` 权限的 GitHub 账号/令牌创建一个仓库并推送默认分支（定时任务只会从默认分支触发）。

### 2. 配置 Repository Secrets

在 GitHub 仓库 **Settings → Secrets and variables → Actions → New repository secret** 新增：

| Secret | 必填 | 内容 |
| --- | --- | --- |
| `QQ_SMTP_USER` | 是 | 你的完整 QQ 邮箱地址，例如 `123456@qq.com` |
| `QQ_SMTP_AUTH_CODE` | 是 | QQ 邮箱 **SMTP 授权码**，不是 QQ 登录密码。QQ 邮箱设置 → 账户 → POP3/IMAP/SMTP 服务 → 开启 SMTP 后生成 |
| `MAIL_TO` | 否 | 收件邮箱；不设置时默认发给 `QQ_SMTP_USER` |

不要把授权码写进仓库、YAML、脚本或邮件正文。

### 3. 验证

1. 推送到默认分支后进入 **Actions → Strategy Indicator Monitor → Run workflow**。
2. 第一次选 `dry_run=true`（`force=false`），应成功生成报告 artifact 且不发信；测试步骤不注入 Secrets。
3. 若只是周末/节假日手动验证，可设 `force=true` 做计算测试（仍会标注不是交易日）；不强制时脚本会跳过。
4. 再从 QQ 邮箱侧确认 SMTP 已开启；将 `dry_run=false` 手动运行一次，查收邮件、检查垃圾箱，并确认发件记录。
5. 之后每个工作日 06:30 UTC 自动运行。GitHub 的 `schedule` 允许排队延迟（常见几分钟到数十分钟），不保证秒级 14:30；这是 GitHub Actions 的平台限制。如需更准点，可改用自建定时器调用 `workflow_dispatch`。

工作流会在发信前用 Playwright 打开目标网站 `https://touzikexue.com/strategies/{strategy_id}` 的 10 个公开详情页，各截取一张 `1600×1240` 的顶部截图（标题、收益指标、策略主图与规则开头），保存到 `screenshots/` 并作为 Actions artifact；HTML 邮件底部「三、当日策略板块图表截图」以 `cid:chart-01@touzikexue-monitor` … `chart-10@...` 内嵌，MIME 类型 `image/png`。截图受目标网站布局/网络影响时，文字判定仍发送，并在邮件底部显示明确警告；可通过环境变量 `TOUZIKEXUE_STRATEGY_BASE_URL` 覆盖截图基地址。

### 4. 可选：本地真实发送

```powershell
$env:QQ_SMTP_USER="123456@qq.com"
$env:QQ_SMTP_AUTH_CODE="你的QQ邮箱SMTP授权码"
$env:MAIL_TO="123456@qq.com"
python -X utf8 -m monitor.run --json-out monitor-report.json --html-out monitor-report.html
```

本地不加 `--dry-run` 时才会真实投递；缺少配置会返回退出码 2 且不会伪造成功。不要把带有授权码的命令历史或 `.env` 文件提交到 Git。

## 本地运行与测试

在 `touzikexue-clone/` 目录下：

```bash
# 离线回放，不访问网络，不发送邮件
python -X utf8 -m monitor.run \
  --fixtures-dir tests/fixtures/monitor \
  --now 2026-12-22T14:30:00+08:00 \
  --dry-run --json-out report.json --html-out report.html --text-out report.txt

# 实时公开源，仅生成报告
python -X utf8 -m monitor.run \
  --now 2026-12-22T14:30:00+08:00 --dry-run \
  --json-out _research/monitor-live.json \
  --html-out _research/monitor-live.html \
  --text-out _research/monitor-live.txt

# 全部离线单测（24 个）
python -X utf8 -m unittest discover -s tests -p "test_monitor.py" -v
```

`--now` 只用于指定报告时间和离线复现，不改变真实行情源。`--fixtures-dir` 下的 5 个文件是 2026-12-22 14:00 左右的真实公开响应快照（原始行情文本已从 GBK 转成 UTF-8）。

## 目录

```text
monitor/
├─ config.py       # 时区、接口地址、行情 symbols
├─ fetch.py        # urllib 下载 + 重试 + GBK/JSON 解码
├─ indicators.py   # 腾讯行情解析、AMC/温度/KDJ 指标
├─ engine.py       # 10 个策略的触发规则、报告结构、时效告警
├─ render.py       # 中文纯文本/HTML 日报与邮件主题
├─ emailer.py      # QQ SMTP over SSL（smtp.qq.com:465）
├─ screenshots.py  # Playwright 截取原站 10 张策略详情页并生成 cid 内联图
└─ run.py          # CLI、交易日 gate、报告落盘、模拟/真实发送
requirements-screenshots.txt
.github/workflows/strategy-monitor.yml
tests/test_monitor.py
tests/fixtures/monitor/
```

## 限制

- QQ SMTP 需要账号侧开启并完成授权码验证；本机已用用户提供的邮箱与授权码验证 SMTP 登录及真实发送成功，其他部署环境仍需在对应账号开启 SMTP 并更新 Secrets。
- 公开温度源在 14:30 仍可能停留在 11:33 的计算结果；报告会明示，不会把它包装成实时快照。
- 策略规则来自公开策略卡与公开历史交易，不保证与原站未公开的盘中交易引擎逐笔一致；信号是规则复核而非自动下单。
- GitHub Actions 的 cron 可能延迟、停用或需要手动重新启用；artifact 只保留 14 天。
