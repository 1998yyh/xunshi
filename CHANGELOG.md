# 变更记录

每个任务的记录包含背景与目标、分支、具体变更及文件、影响范围、验证结果、风险与回退方式；涉及兼容性、迁移或操作步骤时一并说明。按日期倒序维护，同一任务的后续修改更新对应记录。

## 2026-12-31 — 循势悬浮助手的受理重试与任务删除恢复

- 在 `feature/agent-runtime-v2` 上继续 Agent V2 联调。修复受理响应丢失后遇到 HTTP 408 再次创建任务，以及会话删除后反复订阅旧任务、无法提新问题的问题。
- `src/lib/task-stream.ts` 与 `src/composables/useAssistant.ts` 共用受理结果判定。用户重试同一问题时沿用原键。任务已受理后收到 404，先查已保存的完整回复。若无法确认，保留原问题、清除旧订阅和会话引用，再复核绑定状态。保留暂停意图，避免等待事件覆盖暂停状态。`README.md` 补充操作和发布顺序。
- `tests/task-stream.test.ts`、`tests/browser.mjs`、`tests/agent-v2-browser.mjs` 覆盖超时同键、已存档回复、删除后新会话和停止。`pnpm test` 的 28 项、`pnpm lint`、`pnpm build`、两种配置的 `pnpm test:browser`（默认和 `TEST_DEPLOYMENT=1`）均通过。相邻 Agent 的跨仓浏览器回归通过，本机 390 像素页面的连续三次请求复用同一键，只产生一次业务写入。使用本机服务和隔离数据，未访问生产账号或调用真实模型。
- 仅涉及助手。行情、分时和观察池流程不变。前端接口变更、新增依赖、配置与本地数据迁移均不适用。服务端需先完成 Agent 的 `003`、`004` 迁移并支持 V2。原任务不可读时已有写入仍可能生效，用户须先核对。回退需选兼容 V2 的前端版本，保留服务端操作凭据。
- 2026-12-31 已合入并推送 `main`。在 [Agent V2 发布](https://github.com/1998yyh/tuanzii-agent-server/actions/runs/52937867585)和数据库迁移通过后，[循势发布流程](https://github.com/1998yyh/xunshi/actions/runs/52938237359)成功部署 `2ba8665`。公网入口页及 17 个资源文件与服务器发布目录的 SHA-256 全部一致。390 像素宽的 Chromium 打开信号页正常，无横向溢出、脚本异常或资源加载失败。未登录访问循势 V2 任务读写均返回 `401`。未使用真实账号执行对话或操作观察池，已打开的旧页面需刷新。

## 2026-12-30 — 循势悬浮助手接入 Agent V2

- 在 `feature/agent-runtime-v2` 分支开发。Agent 将退役旧的流式消息写接口。悬浮助手需要保留现有绑定与 B/S 上下文，在短暂断线后恢复当前回复，并让“停止”实际取消已受理的任务。
- `src/lib/assistant-api.ts`、`src/lib/task-stream.ts`、`src/lib/sse.ts` 与 `src/types.ts` 接入同键创建、订阅游标、任务版本控制和按任务读取完整历史。`src/lib/assistant-events.ts` 按步骤处理临时草稿、工具与定稿。首个响应丢失时复用原键，重连时清除过期草稿。
- `src/composables/useAssistant.ts`、`useAuth.ts` 在换绑、重置和退出登录时尝试取消原任务，并阻止旧账号的迟到内容回填。`src/components/assistant/AssistantWidget.vue` 对仍有未决写操作的失败任务隐藏重试。绑定停用时保留原选择，只有会话缺失时才允许新建。分时、扫描和观察池接口保持原样。
- `vite.config.ts` 与 `README.md` 补齐 V2 代理及上线顺序。`package.json` 让测试命令包含 `tests/task-stream.test.ts`，同时更新 `tests/domain.test.ts` 和 `tests/browser.mjs`。`pnpm test` 27 项、`pnpm lint`、`pnpm build`、`pnpm test:browser` 和 `TEST_DEPLOYMENT=1 pnpm test:browser` 均通过。两种浏览器配置都用隔离接口，覆盖横屏、手机、断流、首轮上下文、停止、待核对写入、404 与 410。
- `tests/agent-v2-browser.mjs` 由相邻 Agent 仓库的 `test/browser/v2-chat.e2e.ts` 启动联测。390 像素页面经测试代理访问本机 Agent，验证首次订阅中断、补读、完成首轮、停止追问、冻结证据复用与未完成消息不入库。外部模型和业务工具使用替身，未触发生产扫描或修改真实观察池。
- 先同步网关 `/xunshi/api/agent/v2/` 路由，再迁移 Agent 库 `003`、升级 Agent，最后发布管理端与循势。旧写入口返回 `426`，需刷新前端。已受理任务在断网或关闭页面后可能继续，明确停止仍须收到服务端确认。已有 V2 数据后只能回退至兼容 V2 的版本。新增依赖、前端数据迁移和新增环境变量不适用。后续迁移与发布记录见 12 月 31 日条目。

## 2026-12-30 — 观察池日线缓存与涨幅状态

- 在 `feature/watchlist-daily-cache` 分支开发。分时能显示时，历史日线仍可能中断。观察池需要区分盘中等待、历史缺口和延迟，准确说明可用价格的来源与日期。
- `src/types.ts` 和 `src/lib/domain.ts` 增加观察池专用的分时收盘来源、未复权口径和可选缓存状态。`src/components/watchlist/WatchlistReturnCell.vue` 和 `WatchlistWorkspace.vue` 标出实际开收盘日、未复权来源和更新延迟。缺价格时显示具体原因，保持原有排序、筛选和分时弹窗行为。
- `src/lib/watchlist-return-cache.ts`、`src/composables/useWatchlistReturns.ts` 和 `src/lib/intraday.ts` 校验来源与复权口径，缺口或延迟时允许重试。可见页面在交易日上海时间 09:30、15:15、17:15 按需检查，隐藏时暂停。沿用账号隔离、移除后清除缓存和卸载取消机制，迟到响应还要核对完整清单。
- `tests/domain.test.ts`、`tests/browser.mjs` 覆盖交易日、来源、缺口、按条重试、页面唤醒和移除缓存。`pnpm test` 19 项、`pnpm lint`、`pnpm build`、`pnpm test:browser` 和 `TEST_DEPLOYMENT=1 pnpm test:browser` 通过。两轮浏览器测试均使用隔离接口，未操作真实观察池或部署服务。
- `README.md` 与 `docs/sina-signals-migration.md` 记录兼容和操作步骤。原接口可用，新增字段只影响 `/api/stock-watchlist/returns`。先发布前端，再由后端部署流程执行 `2026-12-30-watchlist-daily-cache.sql` 并升级服务。浏览器本地数据迁移、新增依赖和配置均不适用。
- 历史缺口需等待行情恢复，分时原价无法还原过去的复权价。后端已有收盘数据才可展示，时间检查依赖交易日历。回退时先恢复后端再回退本次前端提交，可保留后端新增表。
- 2026-12-30 合并并推送 `main`。[循势部署 #52692076857](https://github.com/1998yyh/xunshi/actions/runs/52692076857) 发布 `e44d9d0`，随后上线配套后端 `0d39818`。公网观察池入口和 17 个静态资源的 SHA-256 均与本地构建一致。以隔离接口对该生产构建运行完整浏览器回归，桌面与手机布局、缺口与未复权提示、采集后补查和分时弹窗全部通过。未在真实登录会话中验证涨幅，未触发生产扫描或增删真实观察池条目。

## 2026-12-30 — 从信号筛选与观察池查看个股分时

- 在 `feature/stock-intraday-dialog` 分支开发。用户需要在 B/S 列表内直接查看行情，保留筛选、勾选和滚动位置，同时控制刷新频率。
- `src/components/signals/{SignalWorkspace,SignalTable}.vue`、`src/components/watchlist/WatchlistTable.vue` 与 `src/style.css` 将股票名改为弹窗入口。`src/components/market/` 新增 `StockMarketDialog.vue`、`StockQuoteSummary.vue`、`StockIntradayChart.vue` 和 `intraday-options.ts`，分别处理切股、行情摘要、分钟线交互与图表配置。B/S 信号日期与行情时间分别标明，保留「个股信号」入口。
- `src/lib/api.ts`、`src/types.ts` 接入需登录的 `GET /api/stock-market/intraday`。`src/lib/intraday.ts`、`src/composables/useStockIntraday.ts` 按账号记住 5、10 或 30 秒的选择，默认 10 秒。按上海交易时段刷新，后台和休市暂停，失败退避并提示旧行情。`src/composables/useWatchlist.ts` 在切换身份时先清空旧数据，避免取消新账号的列表请求。访客可继续查公开信号。
- `package.json` 和 `pnpm-lock.yaml` 新增按需加载的 ECharts 6.1.0。`README.md`、`docs/sina-signals-migration.md` 更新使用方式和接口说明。原信号计算与观察池写入流程不变。新增环境配置、数据库迁移均不适用。
- `tests/domain.test.ts`、`tests/browser.mjs` 和 `tests/intraday.browser.mjs` 覆盖交易日边界、切股、定时、限流、迟到响应、换号与触屏。`pnpm test` 17 项、`pnpm lint`、`pnpm build`、`pnpm test:browser`、`TEST_DEPLOYMENT=1 pnpm test:browser` 均通过。浏览器回归使用隔离数据。另以生产构建连接本机 Nest 行情模块，在模拟登录和列表下读取 000001 的 104 个真实分时点，两次开窗只请求一次上游。测试未触发生产扫描或改动真实观察池。
- 2026-12-30 合并并推送 `main`。配套后端 `defa4be` 的健康检查通过后，[循势部署 #52669983148](https://github.com/1998yyh/xunshi/actions/runs/52669983148) 发布 `45e215b`。公网入口与发布目录的 HTML、分时图 JS 和 CSS 校验值一致。用 12 月 29 日的 63 条现有结果验证桌面和手机宽度下的访客弹窗、切股及返回列表。已登录的 Chrome 访问 000032，显示 12 月 29 日 B 信号与 12 月 30 日分时，默认 10 秒自动刷新。行情时间从 11:21:15 更新至 11:21:27，价格和分钟成交量随之变化，关闭后焦点回到原股票。
- 后续升级先发布配套 `tuanzi-server-base`，再运行 `pnpm install --frozen-lockfile` 并构建发布循势。行情源可能限流或延迟，对外展示前需核实授权。节假日已覆盖 2026 和 2027 年，后续按交易所公告维护。回退时先恢复前端及原锁文件，再按需撤回后端接口。

## 2026-12-28 — 新增循势 AI 助手首版（左侧栏独立设置一对一绑定 Agent）

- 分支：`feature/ai-assistant`（已合并至 `main` 并推送 `origin/main`）。
- 需求背景与目标：在循势股票工作台内提供轻量级悬浮 AI 助手，首版仅对管理员账号（`role === 'admin'`，支持可选 `VITE_ASSISTANT_USERS` 白名单扩展）开放；Agent 的模型、提示词、工具与 MCP 继续统一在 Admin 管理。经评审确认改为**左侧栏底部独立「设置」一对一绑定 Agent**，聊天窗内不可来回切换；原 Agent 被停用或删除时直接暂停调用、绝不自动跳转到其他 Agent，并严格区分会话不存在（404）与 Agent 失效（410 / Agent 不在启用列表）。
- 具体变更及文件：
  - 代理与会话层：`vite.config.ts`（本机开发或显式配置 `AGENT_API_PROXY_TARGET` 时将 `/api/agents`、`/api/conversations`、`/api/stock-research/conversations` 代理至 `127.0.0.1:3001`，`online` 模式仍走远端 Nginx 分流）；`src/lib/browser-session.ts`（抽出 `open()` 供 SSE 流式请求复用统一 CSRF、401 与身份代际校验）；`src/types.ts`（补充助手 Agent、绑定状态 `AssistantBindingState`、股票上下文、消息固化 `agentName`、回合与流式事件类型）。
  - 协议与安全工具层：`src/lib/sse.ts`（跨 chunk 分帧 SSE 解码器）、`src/lib/assistant-events.ts`（流式事件归约及工具调用前旁白/正文分离）、`src/lib/assistant-markdown.ts`（零 `v-html`、零新增依赖的结构化 Markdown 解析器，支持标题/列表/引用/GFM 表格/代码块并拦截 raw HTML 与非 `http(s)` 链接）、`src/lib/assistant-storage.ts`（按用户 ID 读写 `localStorage` 中的一对一绑定 ID，`resolveBoundAgent()` 严格返回 `unbound` / `unavailable` / `ready`，绝不自动选中首个或回退其他 Agent）、`src/lib/assistant-api.ts`（分页拉取启用 Agent、创建复盘会话及 SSE 流式消息接收）。
  - 状态编排层：`src/composables/useAssistantContext.ts`（路由级股票上下文自动注册、去重与卸载/换号清理）、`src/composables/useAssistant.ts`（账号准入、独立设置弹窗 `saveBoundAgent` / `clearBoundAgent`、统一单一身份 `watcher` 消除刷新时重置与读取本地绑定的顺序竞态、创建会话附带 `[循势]` 标题便于 Admin 区分测试会话、每条助手消息固化 `agentName`、区分会话 404 与 Agent 410/删除——Agent 失效时保留原绑定 ID 并禁调、重置会话并回填未发出草稿，无可用绑定时禁用重试防丢字、SSE 断流/未完成工具校验、首轮成功后再置位 `contextPromptSent`、发送前及候选刷新时同步最新股票状态、`preserveStockChoice()` 保留主动取消的空关联、超长输入校验并保留草稿、以及退出与换号立即 abort 并清空内存态）。
  - 界面与工作台接入：新增 `src/components/assistant/{AssistantWidget,AssistantSettingsDialog,AssistantHeader,AssistantEmptyState,AssistantMessageList,AssistantComposer,AssistantInline,AssistantMarkdown}.vue`（顶栏静态展示绑定 Agent 无切换下拉框；设置弹窗独立挂载 `<Teleport to="body">`；空态区支持 `min-height: 0; overflow-y: auto` 防横屏挤压输入框；输入区支持超长错误提示）；接入 `src/components/layout/AppShell.vue`（桌面端左侧栏底部与手机端顶栏右侧均提供仅管理员可见的「设置」入口，`/login` 页不挂载助手）、`src/components/signals/SignalWorkspace.vue`（单选股票自动关联，候选含勾选与当前列表）、`src/components/lookup/StockLookupWorkspace.vue`（查询个股自动关联，候选含近期查询）、`src/components/watchlist/WatchlistWorkspace.vue`（提供观察池候选股票列表）。配色严格沿用深蓝与冷灰，未使用绿色。
  - 测试与文档：`tests/domain.test.ts` 新增 SSE、Markdown 安全解析、一对一 `resolveBoundAgent` 绑定解析、流式回合归约与 `isAssistantTurnComplete` 完整性断言；`tests/browser.mjs` 新增管理员可见性隔离、未绑定禁调、独立设置弹窗保存与刷新恢复、410 停用禁调不跳选且保留草稿、区分会话 404 重试自动新建会话、SSE 中断标记失败与首轮上下文保真、观察池状态刷新同步、切换 Agent 保留空关联、超长消息拦截与草稿保留、667×375/844×390 横屏输入框可见、`[循势]` 标题与严格 `stock` 上下文载荷、SSE 工具状态与表格/外链渲染、跨页保留、390px 手机端设置入口/弹窗/全屏助手无溢出及退出清理回归。
- 影响范围：仅 `xunshi` 前端。不修改 `tuanzi-admin`、`tuanzii-agent-server`、`tuanzi-server-base`，不新增 npm 依赖，不影响访客与普通账号既有股票筛选、个股查询与观察池流程。
- 验证方式与实际结果：
  - `pnpm test`：通过（13/13 项单测全部通过）。
  - `pnpm lint`：通过（`eslint src vite.config.ts --max-warnings 0`，0 error / 0 warning）。
  - `pnpm build`：通过（`vue-tsc --noEmit && vite build` 成功）。
  - `pnpm test:browser` 与 `TEST_DEPLOYMENT=1 pnpm test:browser`：均通过（默认路径与 `/xunshi/` 正式部署路径下全部既有与新增 AI 助手隔离回归通过，0 运行时错误）；已复核 `dist/index.html` 包含 `/xunshi/assets/`，并查看 `results/assistant-real-{launcher,desktop,mobile}.png`、`results/assistant-settings-desktop.png` 与 `results/assistant-landscape.png`。
  - 未执行事项：代码合入后由 GitHub Actions 自动构建发布，提交前尚未进行线上真实对话实测，也未触发生产扫描或改动真实观察池。
- 兼容性、迁移与操作步骤：无数据库迁移或新增 npm 依赖。接口契约沿用后端现有 `/api/agents` 与 `/api/stock-research/conversations`（`context` 严格仅含 `{ kind: 'general' }` 或 `{ kind: 'stock', code, date }`），前端请求统一走根路径 `/api/...`（与 Admin 共用 Nginx 的 Agent 分流规则）。本地双服务联调需同时启动 Base（3000）与 Agent 服务（3001）；上线后需确认生产 Nginx 已将 `/api/agents`、`/api/conversations` 与 `/api/stock-research/conversations` 转发至 `tuanzii-agent-server`。
- 风险与回退方式：一对一 Agent 绑定按浏览器本地存储记忆，跨设备（电脑与手机）暂不同步；当前会话记录仅保留在内存中，整页刷新会清空当前对话；若已绑定的 Agent 被停用或删除，循势将暂停调用且不自动跳选，保留原绑定 ID 以便在 Admin 重新启用后点「重新检查」恢复。回退只需切回 `main` 或回滚 `feature/ai-assistant` 分支提交，无需数据回滚。

## 2026-12-16 — 观察池、信号筛选与个股查询增加同花顺备用

- 前后端均在 `feature/watchlist-third-source` 分支开发。此前服务器请求东方财富和腾讯日线时曾同时失败，用户要求核实前复权价格后增加第三家来源。
- 前端 `src/types.ts`、`src/lib/domain.ts` 与 `src/lib/watchlist-return-cache.ts` 增加 `ths`，统一来源名称并支持恢复同花顺结果。`WatchlistReturnCell.vue`、`StockReturnCells.vue`、`StockStatusHero.vue` 显示实际来源和价格说明，`SignalWorkspace.vue` 标明收盘后可用同花顺。`README.md` 和 `docs/sina-signals-migration.md` 更新接口口径。
- 后端保留东方财富、腾讯优先级。观察池仅在两源缺失或盘后没有更新时尝试同花顺。信号筛选和个股查询只在收盘后使用同花顺日线。三家都不跨来源拼接价格，不把盘中价当作收盘价。
- 上线前核对 8 只沪深股票。12 月 7 日至 16 日的 64 根日线共 128 个开收盘价格，服务器实测同花顺与本机取得的原两源价格按分一致。历史样本发现美的集团部分除息前价格存在差异，同花顺只用于计算期间前复权与不复权开收盘一致的区间。1,112 组相邻交易日回放中，649 组通过校验，全部与原两源按分一致，其余 463 组不采用第三源。
- `tests/browser.mjs` 增加三处来源展示、详情和缓存恢复断言。前端 9 项单测、Lint、构建和 `git diff --check` 通过。系统 Chrome 在默认和正式路径各通过一轮隔离回归。后端 1,006 项 Jest 通过。
- [前端发布 d2ec6bb](https://github.com/1998yyh/xunshi/actions/runs/49804340087)与[后端发布 f331bfb](https://github.com/1998yyh/tuanzii-server-base/actions/runs/49804552191)均成功。生产容器正常取数时东财断连、腾讯恢复，当天 S、持续观察、历史 S 三项验证通过。另在独立进程中模拟原两源失败，直连同花顺，以上三项及公开涨幅均与参考数据吻合，000333 除息前差异样本按预期拒绝。没有改动生产进程或真实观察池数据。
- 使用正式静态资源和隔离会话回放上述服务端返回值，1440 和 390 像素视口下的来源、价格详情和涨幅均正确，刷新命中缓存且没有横向溢出。观察池页面和公开历史日期返回 200，未登录的个人涨幅请求返回 401。
- 先发布前端，再发布后端。原两源与现有数据兼容，配置、依赖和数据库迁移不适用。同花顺历史窗口有限，遇到复权差异、未确认收盘或行情源故障时仍可能缺失。回退先撤销后端，再回退前端。

## 2026-12-16 — 观察池恢复当天 S 收盘价和最新涨幅

- 循势分支为 `doc/watchlist-s-close`，仅更新本记录。后端分支为 `feature/watchlist-s-close`，提交为 `d807b7e`。收盘后，腾讯备用行情在明确指定今天为截止日时漏掉当天日线，导致当天触发 S 的条目显示「无S日收盘价」，持续观察的涨幅可能只算到昨天。
- 后端 `src/stock-signals/stock-performance.service.ts` 对上海当天的腾讯日线请求留空截止日。历史 S 日仍指定日期，盘中等待和缺少 S 日线时的提示保持原样。`test/stock-signals/watchlist-returns.service.spec.ts` 覆盖两种收盘结果和历史截止日。
- 旧实现复现两处错误，修复后后端 974 项测试全部通过。前端 `pnpm test` 的 9 项单测、`pnpm lint`、`pnpm build` 和 `pnpm test:browser` 均通过。使用系统 Chrome 和隔离数据在默认及正式路径各验证一轮。
- [后端发布](https://github.com/1998yyh/tuanzii-server-base/actions/runs/49770863344)通过健康检查。生产容器行情模块与本地构建的 SHA-256 一致。循势页面和公开历史日期接口均返回 200，未登录访问观察池涨幅接口返回 401。用 3 只股票构造当天 S、历史 S 和持续观察 9 组条目，开发机直连腾讯和生产容器独立进程回放真实日线均通过。未触发生产扫描或改动真实观察池。
- 生产直连验证遇到行情源故障。18:08 至 18:18 间，服务器请求东方财富日线时连接中断，腾讯日线返回 HTTP 501，多次复查仍显示「行情暂不可用」。本次验证未能确认生产直连恢复。
- 只需发布后端。前端运行代码、接口、配置、依赖及数据库迁移均不涉及。行情源延迟时仍需等待日线更新，浏览器可能短时复用旧结果。回退后端提交并重新发布即可恢复原请求方式。

## 2026-12-08 — 手机观察池首屏与股票卡片

- 分支为 `feature/mobile-watchlist-layout`。此前手机上方的统计、说明和三行筛选控件占据首屏，比较两只股票的距 B 点涨幅需要反复滑动。本次在前端原目录创建任务分支开发。
- `WatchlistWorkspace.vue` 的页面标题改为「我的观察池」。宽度不超过 800 像素时，三个统计值合成一栏，检查与涨幅计算说明可点开展示。`WatchlistToolbar.vue` 接管原有的状态筛选、搜索和排序控件，在手机上并排放置搜索与排序。
- `WatchlistTable.vue`、`WatchlistReturnCell.vue` 和 `src/style.css` 调整手机卡片。股票名与区间涨幅左右对齐，保留代码、状态、计价区间、来源和实际信号日期。没有 S 日期的条目省去空字段。移除、确认和取消均有至少 44 × 44 像素的点按区域。
- 使用隔离数据在 Chrome 的 390 × 844 视口对比。第一只股票的涨幅由距页面顶部 1057 像素提前到 596 像素，示例中已触发 S 的第一行从 290 像素缩短到 145 像素。320、390、430、768 和 1440 像素宽均核对了页面宽度；1440 像素宽保留六列表格。
- `tests/browser.mjs` 增加三种手机宽度的几何和交互回归，覆盖首条涨幅首屏可见、搜索排序并排、无横向溢出、说明展开收起及移除点按面积。`pnpm test` 的 9 项单测、`pnpm lint`、`pnpm build`、`pnpm test:browser` 和 `git diff --check` 均通过。系统 Chrome 在默认路径及正式路径配置各跑通一轮隔离回归，验证了默认、升降序的「待次日开盘」置底，以及筛选与排序期间零新增读请求。
- 影响范围为前端观察池。接口、持久化数据、依赖、配置及迁移均不适用。窄屏遇到长名称或错误消息会换行，卡片与提示的高度随内容变化。实测使用桌面 Chrome 模拟手机视口，未在 iOS Safari 真机验收。回退本次前端提交即可恢复原布局。

## 2026-12-08 — 观察池按距 B 点涨幅排序

- 任务分支为 `feature/watchlist-return-sort`，基于涨幅缓存提交 `33f96e5`。用户希望比较观察池股票的区间涨幅，并要求「待次日开盘」在所有顺序中固定置底。
- `src/lib/watchlist-sort.ts` 按已经加载的百分比排序。默认顺序仅把待次日开盘条目移到最后。按高低排序时，真实零按数值参与，缺失或加载中的条目排在有效数值之后，待次日开盘排在其后。同值和同类缺失保持清单原有顺序。
- `WatchlistWorkspace.vue` 与 `WatchlistTable.vue` 接入桌面表头三态切换和手机排序下拉框，支持在当前状态、搜索范围内排序。两端共享排序状态，涨幅异步返回后更新行顺序。`TableSortHeader.vue` 从信号筛选表头提取，`SignalTable.vue` 继续沿用原排序规则。`src/types.ts` 和 `src/lib/signal-sort.ts` 共享表头排序状态类型。
- 影响范围为观察池的展示顺序。观察池接口一次返回个人完整清单，上限 100 只。排序只读取已有数据，不发送请求，也不更改服务端清单顺序。
- 验证通过 `pnpm test`（9 项）、`pnpm lint`、`pnpm build` 和 `git diff --check`。`tests/domain.test.ts` 覆盖正负、零、同值、加载中、缺失及多条待次日开盘。`tests/browser.mjs` 使用隔离数据和系统 Chrome，在默认路径和正式路径配置各通过一轮完整回归，验证桌面、手机、搜索和排序期间零新增接口请求。
- 兼容性、配置、数据库迁移及后端部署均不适用。异步行情到达时行位置可能变化；移除操作仍以条目 ID 确认。回退此功能提交即可恢复原表头和清单顺序。
- 发布验收：缓存提交 `33f96e5` 与排序提交 `6b4999c` 已合入并推送至 `main`，生产前端发布成功。浏览器使用线上页面和隔离接口数据，实测默认、降序、升序均将待次日开盘排在末尾，切换排序及同标签页刷新新增涨幅请求为 0。[部署记录](https://github.com/1998yyh/xunshi/actions/runs/48012487286)

## 2026-12-08 — 刷新观察池时复用距 B 点涨幅

- 任务分支为 `feature/watchlist-return-cache`。此前每次刷新有条目的观察池都会按每批 10 条重新请求涨幅。服务端短缓存可减少重复行情取数，客户端仍会发送 HTTP 请求。
- `src/lib/watchlist-return-cache.ts` 在当前标签页的 `sessionStorage` 中按账号和观察条目保存结果。`src/composables/useWatchlistReturns.ts` 直接展示命中值，只对缺失、过期或信号变化的条目发起原有分批请求。观察中有效涨幅保留 5 分钟，已按 S 日收盘结算的涨幅保留 24 小时，等待结果最多 1 分钟，服务端确认的行情暂不可用保留 5 秒，手动重试可立即重查失败条目。刷新中断的请求不写入缓存。
- `src/lib/session.ts` 在确认身份后恢复缓存，退出、换号或会话失效时清除。`src/composables/useWatchlist.ts` 按服务端返回的清单淘汰已移除或变更的条目。观察中的缓存有效期最迟到上海时间 09:30、15:00 或跨日的下一处边界。报价基准、用户清单同步和 S 信号检查沿用原逻辑。
- `tests/browser.mjs` 记录实际请求批次。隔离测试中，两只股票首次加载请求 1 批，立即刷新为 0 批；一条触发 S 后仅请求该 ID。上海收盘、有效期届满、B 日变化、手动重试、网络中断后刷新恢复、跨页面退出清除缓存的检查均通过。`pnpm test` 的 8 项单测、`pnpm lint`、`pnpm build`、`git diff --check` 均通过。使用系统 Chrome 在默认路径和正式路径配置执行 `pnpm test:browser`，两轮均通过。
- 兼容性与发布：仅修改循势前端，已有 API 与后端内存缓存继续使用。依赖变更、服务配置和数据库迁移均不适用。
- 风险与回退：行情源修订的历史值会在有效期内保留；信号状态、B 日或 S 日变化均重新取数。浏览器禁用会话存储时可在本页使用内存缓存，刷新重新查询。回退该前端提交即可恢复原请求行为。

## 2026-12-07 — 观察池距 B 点涨幅验证与发布

- 分支为 `feature/watchlist-b-point-return`。核对前端涨幅列与服务端接口，确认代码可以按后端、前端的顺序发布。后端在恢复的原 worktree 内重新实现并提交为 `75ad058`。以下保留 12 月 4 日的原始开发记录。
- `tests/browser.mjs` 的统一登录测试现在等待主站模拟页就绪，并将业务回跳地址映射到测试挂载路径，保留个股代码等查询参数。测试支持通过 `PLAYWRIGHT_CHANNEL=chrome` 使用本机已安装的 Chrome。改动只影响测试，观察池列与接口调用文件见下方 12 月 4 日记录。
- 验证通过 `pnpm test`（8 项）、`pnpm lint`、`pnpm build`、`git diff --check`。使用系统 Chrome，`pnpm test:browser` 在默认测试路径和 `TEST_DEPLOYMENT=1` 的正式路径配置均通过，覆盖观察池正负涨幅、个股登录回跳、桌面和手机布局。用隔离数据验证，没有写入真实观察池。
- 兼容性、风险及回退：依赖、配置迁移和数据库迁移均不适用。前后端功能分支已分别快进合入并推送到 `main`。先部署后端 `75ad058` 并确认匿名涨幅请求从 404 变为 401，再部署前端 `211de10`。回退前端可切回旧静态版本。[后端部署记录](https://github.com/1998yyh/tuanzii-server-base/actions/runs/47808073161)、[前端部署记录](https://github.com/1998yyh/xunshi/actions/runs/47808660891)。
- 线上验收通过。观察池页面和加载的 JS 均返回 200，页面资源中包含「距 B 点涨幅」，静态版本目录对应 `211de10`。公开历史接口返回 200。后端在生产容器中使用虚构条目从腾讯取得区间行情。未触发生产扫描或修改个人观察池。后端临时 worktree 和对应本地任务分支已清理。

## 2026-12-04 — 观察池新增「距 B 点涨幅」列

- 分支：前端 `feature/watchlist-b-point-return`；配套后端 `feature/watchlist-b-point-return`（隔离 worktree `/tmp/tuanzi-server-watchlist-return`，尚未合并至 `main`，暂保留待审阅与合入；原 `../tuanzi-server-base` 主目录未提交改动保持不变）。
- 背景与目标：用户希望在观察池表格中增加一列「距 B 点涨幅」，按出现 B 点后首个交易日开盘价至出现 S 点当日收盘价计算涨幅；尚未触发 S 时按当日是否收盘分别采用当日收盘价或前一交易日收盘价。
- 具体变更及文件：
  - 前端接口与类型：`src/types.ts` 新增 `WatchlistReturn` 类型；`src/lib/api.ts` 新增 `stockApi.watchlistReturns` 调用 `GET /stock-watchlist/returns?ids=...`。
  - 前端状态与组件：新增 `src/composables/useWatchlistReturns.ts`（每批 10 条、最多 2 路并发异步加载，带 `AbortController` 取消、会话 `revision` 身份隔离及失败重试）；新增 `src/components/watchlist/WatchlistReturnCell.vue` 展示涨幅、价格区间起止日、来源标注与等待/缺失状态（沿用暖棕红/深蓝/冷灰，无绿色）；更新 `src/components/watchlist/WatchlistTable.vue` 与 `src/components/watchlist/WatchlistWorkspace.vue` 接入「距 B 点涨幅」列与失败重试入口。
  - 前端测试与文档：`tests/browser.mjs` 补充 `/stock-watchlist/returns` 替身与「距 B 点涨幅」列展示断言；`docs/sina-signals-migration.md` 与本记录同步更新。
  - 配套后端（`/tmp/tuanzi-server-watchlist-return`）：新增 `src/stock-signals/dto/query-watchlist-returns.dto.ts`；`src/stock-signals/stock-performance.service.ts` 新增 `getWatchlistReturns`（前复权日线，东方财富优先、腾讯 `qfqday` 备用，4 路并发与内存缓存）；`src/stock-signals/watchlist.controller.ts` 新增 `GET /stock-watchlist/returns`（JWT 鉴权且仅过滤当前用户观察池条目）；新增 `test/stock-signals/watchlist-returns.service.spec.ts` 与 `test/stock-signals/watchlist.controller.spec.ts`。
- 影响范围：仅新增观察池区间涨幅查询与表格列展示，不改变信号筛选、全市场扫描、观察池增删/S 触发判定逻辑及数据库表结构，不写入数据库。
- 验证方式与实际结果：
  - 前端：`pnpm test`（8 项单测全部通过）、`pnpm lint`（0 警告 0 错误）、`pnpm build`（`vue-tsc` + Vite 构建通过）、`node --check tests/browser.mjs` 通过、`git diff --check` 通过。运行 `pnpm test:browser` 因本地未安装 Playwright Chromium 可执行文件未能启动浏览器（未额外下载 Chromium）。
  - 后端：股票专项 Jest 15 套件 / 166 项全部通过（含新增的 `watchlist-returns.service.spec.ts` 与 `watchlist.controller.spec.ts`）、`pnpm typecheck`、`pnpm lint`、`pnpm build`、`git diff --check` 均通过。
- 兼容性、迁移与操作步骤：无新增依赖、环境变量或数据库迁移。上线须先发布配套后端（提供 `GET /api/stock-watchlist/returns`），再发布本前端；旧后端未上线前该列将降级显示「行情暂不可用」，不影响观察池列表及检查/移除功能。
- 风险与回退方式：依赖东方财富与腾讯前复权日线可用性，异常时逐条展示「行情暂不可用」并支持重试，不填零；若某股在 S 日停牌无日线则显示「无S日收盘价」。回退可直接撤销前后端 `feature/watchlist-b-point-return` 分支提交，无需数据迁移或回滚。

## 2026-12-01 — 新增个股 B/S 信号区间查询

- 分支：前端 `feature/stock-signal-status`；配套后端 `feature/stock-signal-status`（提交 `6eefe59`，已通过 PR #28 合入 `origin/main`；临时隔离 worktree `/tmp/tuanzi-server-stock-status` 及残留产物已清理）。
- 背景与目标：用户希望输入股票名称或代码后，直接得知该股当前处于 B 区间（尚未出现 S）还是已进入 S 区间及已 S 多少天，并可查看近期 B/S 节奏。
- 具体变更及文件：
  - 前端路由与导航：`src/router.ts` 新增 `/lookup` 路由；`src/components/layout/AppShell.vue` 主导航新增「个股查询」；`src/components/signals/SignalTable.vue` 股票名称支持跳转 `/lookup?code=...`；`src/style.css` 调整窄屏三项导航间距避免折行。
  - 前端接口、领域与状态：`src/types.ts`、`src/lib/api.ts` 新增股票搜索与单股区间状态契约；`src/lib/domain.ts` 扩展 `safeRedirect` 允许 `/lookup` 并新增 `describeStockInterval`、`signalLabel`；`src/composables/useStockLookup.ts` 实现防抖候选搜索、单股查询/刷新、`AbortController` 取消与代际防竞态、URL 同步和会话内最近查询记录。
  - 前端组件与页面：新增 `src/pages/StockLookupPage.vue` 及 `src/components/lookup/` 下的 `StockLookupWorkspace.vue`、`StockSearchBar.vue`、`StockStatusHero.vue`、`StockSignalTimeline.vue`，复用 `useStockSectors` 与 `useStockPerformance` 展示行业/概念和以当前信号日为基准的涨幅，已登录且处于 B 区间时支持以当前 B 信号日一键加入观察池；保持深蓝/冷灰/暖棕红视觉，无绿色。
  - 测试与文档：`tests/domain.test.ts` 新增 `/lookup` 回跳与 B/S/非标准/无记录区间文案单测；`tests/browser.mjs` 更新导航断言并补充个股查询回归脚本（已做语法检查）；同步更新 `README.md`、`docs/sina-signals-migration.md` 和本记录。
  - 配套后端（`/tmp/tuanzi-server-stock-status`）：新增 `src/stock-signals/dto/query-stocks.dto.ts`、`dto/query-stock-status.dto.ts`、`stock-status.service.ts`、`stock-status.controller.ts`，注册至 `stock-signals.module.ts`；新增 `test/stock-signals/stock-status.service.spec.ts`、`stock-status.controller.spec.ts` 及实现说明 `docs/plans/2026-12-01-stock-signal-status-impl.md`。原 `../tuanzi-server-base` 主目录未提交改动保持不变。
- 影响范围：新增公开只读单股搜索与区间查询能力，不改变原按日筛选、全市场扫描、观察池判定规则及身份隔离机制，不写入数据库或修改观察池。持续天数按上海时区自然日计算（当日触发为 0 天），非标准信号值（如 `2`）如实标为 `OTHER` 不伪装成 B 或 S。
- 验证方式与实际结果：
  - 前端：`pnpm test`（8 项单测全部通过）、`pnpm lint`（0 警告 0 错误）、`pnpm build`（`vue-tsc` + Vite 构建通过）、`node --check tests/browser.mjs` 通过、`git diff --check` 通过。按用户明确要求不额外下载 Chromium，本次跳过 `pnpm test:browser` 浏览器自动化测试。
  - 后端：股票专项 Jest 13 套件 / 155 项通过、全量 Jest 78 套件 / 920 项通过、`pnpm typecheck`、`pnpm lint`、`pnpm build`、`git diff --check` 均通过；并对编译后 `StockStatusService` 执行只读实测（贵州茅台 600519 为 B 区间 50 天、浦发银行 600000 已 S 1 天、华电辽能 600396 已 S 77 天），未触发生产扫描或改动真实观察池。
- 兼容性、迁移与操作步骤：无新增依赖、环境变量或数据库迁移。上线须先发布配套后端（提供 `/api/stock-signals/stocks` 与 `/api/stock-signals/status`），再发布本前端；旧后端未上线前仅影响新增的 `/lookup` 页面，不影响原有筛选与观察池。后端 PR #28 已合入 `main`，前端已合并最新 `origin/main` 解决文档冲突待通过 PR 合入。
- 风险与回退方式：单股实时查询依赖新浪财经 `upbs` 源站可用性与历史返回范围，异常时返回 503 并支持重试；天数按自然日而非交易日计数，页面已明确标注。回退可撤销前后端本分支提交或切换旧版本发布，无需数据回滚。

## 2026-11-16 — 时间筛选默认选择当日

- 分支：`feature/default-today-filter`。
- 背景与目标：用户要求每次进入时间筛选默认选择当天，避免历史缓存将查询日期自动切换到最近一次已扫描日。
- 具体变更及文件：`src/composables/useSignals.ts` 将普通进入和无效日期链接的回退日期统一为上海时区今天；保留有效日期链接、手动历史选择及扫描任务恢复。`tests/browser.mjs` 补充当天无缓存、刷新、离开历史查询再进入、历史链接刷新及过期书签的隔离回归；`README.md`、`docs/sina-signals-migration.md` 同步日期规则。
- 影响范围：仅前端默认查询日期与无效日期归一；继续只读查询缓存，不自动创建扫描，不改后端、观察池数据与近 30 天限制。
- 验证方式与实际结果：新增浏览器用例先复现旧逻辑选择昨天的断言失败；修改后 `pnpm test`（7 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 完整隔离回归均通过。测试环境已安装锁定依赖及匹配的 Chromium；隔离回归未访问生产接口，发布后的只读线上验收见下条。
- 发布与验收：功能提交 `2c8a7b3` 已推送 `main`，[Actions 43870940754](https://github.com/1998yyh/xunshi/actions/runs/43870940754) 部署成功；服务器入口指向 `/var/www/xunshi-releases/43870940754-1-2c8a7b350d1312e5b21731fbdc027dacd01d84f3`，页面 HTTP 200。线上无登录浏览器首次进入及刷新均选中上海日期 `2026-11-16`，两次结果查询均使用当天，运行时错误与写请求均为 0；未发起真实扫描或修改真实观察池。
- 兼容性、迁移与操作步骤：不适用，无接口、数据结构、配置、依赖或数据库迁移。用户已授权提交、合并、推送，并完成自动部署。未创建额外 worktree 或临时项目目录；功能任务分支已清理，发布记录使用 `doc/default-today-release` 分支补齐。
- 风险与回退方式：当天尚未扫描时显示未扫描，周末或节假日也不自动回退历史日期；带有效日期或扫描任务的链接继续按指定日期打开。恢复本次默认日期逻辑及对应测试、文档即可回退，无需恢复数据。







## 2026-11-09 — 新数据扫描后同步观察池 S 状态

- 分支：`feature/scan-watchlist-evaluation`，前后端同名功能分支。
- 背景与目标：忽略缓存重新扫描拿到新 S 后，观察池仍依赖定时或手动检查；在新数据扫描成功后及时评估并同步个人清单。
- 具体变更及文件：`useSignals.ts` 新增扫描完成回调，`SignalWorkspace.vue` 读取最新观察池；`tests/browser.mjs` 增加缓存不重复读取、异步强制扫描/刷新恢复和指定代码强制扫描的 S 统计同步，确认不额外发起历史检查。README、接口说明和本记录同步更新。
- 后端配套：基于最新 origin/main 的隔离工作区，新增共享 `evaluate-watchlist.ts`；指定代码与全市场扫描新数据落库后评估成功代码，异步任务评估完成后才发布 done，原后端主目录未提交改动保持不变。
- 影响范围：新取数扫描与扫描结束后的个人观察池 GET；纯缓存命中不新增评估，部分失败仅评估成功股票，日期仍由用户选择。沿用原 S 日期区间、锁定与用户归属规则，已触发状态不重复刷新。
- 验证方式与实际结果：前端 7 项单测、pnpm lint/build、完整隔离浏览器回归通过；新增 S 同步截图已查看，原桌面/手机回归通过。后端股票专项 11 套件 / 134 项、全量 Jest 76 套件 / 899 项及 pnpm lint/typecheck/build 通过。测试使用替身数据，未触发生产扫描或改动真实观察池。
- 兼容性、迁移与操作：没有新接口字段、依赖、配置或数据库变更；迁移不适用。须先发后端再发前端；已按后端→前端顺序合入 main 并成功发布；本次功能分支/临时工作区清理情况见聊天交付记录。
- 发布与验收：[后端 Actions 42574960723](https://github.com/1998yyh/tuanzii-server-base/actions/runs/42574960723)、[前端 Actions 42575273749](https://github.com/1998yyh/xunshi/actions/runs/42575273749) 均成功。线上编译后端配合内存 Repository/扫描替身验证新 S 与缓存分支，循势版本目录匹配 a650dbd；入口和公开页面只读浏览器验收通过，未触发真实扫描或修改真实观察池。
- 风险与回退：前端回退后扫描完成的统计需重新进页同步；后端评估异常不会提前返回 done。回退两端代码恢复原联动时机，已确认 S 不自动撤销，不改业务历史。

## 2026-11-04 — 统一 Cookie 登录与跨项目会话

- 分支：`feature/unified-session-auth`。
- 背景与目标：用户批准采用同一 HTTPS IP 入口和后端会话，取消各项目前端保存 JWT 的独立登录。
- 具体变更及文件：新增 `src/lib/browser-session.ts`，接入身份查询、CSRF、跨标签事件与代际保护；原登录表单改统一入口跳转，退出改为服务端撤销。调整 HTTP 边界与对应测试；更新认证/部署说明。
- 部署审查修正：健康检查跟随 HTTPS 跳转并通过回环连接验证正式证书，避免正常跳转触发误回退。
- 影响范围：登录状态、请求凭据、401/403/5xx 处理。保留原业务数据与用户身份，不修改观察池、真实日记或 Webhook。
- 验证方式与实际结果：单元测试、lint、构建通过；隔离浏览器保留现有业务回归并验证新会话；四前端联调通过一次登录、多项目共享、后台拒绝普通用户、跨项目退出与全部设备撤销。
- 兼容性与迁移：须先部署新增会话 API 和 DDL、启用 HTTPS，再发布本前端；旧登录地址保留跳转。旧 JWT 暂留在后端兼容窗口，收尾时统一关闭；本前端不再发送或刷新旧 JWT。
- 风险与回退：需前后端协调，不单独上线本前端；回退旧前端前先恢复 legacy 开关。已合并并通过 Actions 发布；未触发生产扫描、真实推送或修改业务数据。完成线上共享会话和退出验收，任务分支按合并状态清理，未创建本仓库 worktree。

## 2026-10-28 — 补充 worktree 与分支收尾约定

- 分支：`doc/worktree-cleanup-rules`。
- 背景与目标：用户要求任务合并到主分支后及时清理 worktree 和开发分支，避免本地留下多个项目文件夹。
- 具体变更及文件：`AGENTS.md` 新增“Worktree 与分支收尾”，规定优先复用现有目录、隔离目录使用托管或临时位置、确认合并后清理本任务 worktree 和本地分支，并在交付中报告清理状态；本文件同步记录。
- 影响范围：仅开发流程文档，不改变应用、接口、配置或部署行为。
- 验证方式与实际结果：四个项目的新增条款一致，逐文件核对原有规范内容完整保留；`git diff --check` 通过。仅文档变更，未运行应用测试、lint、构建或浏览器回归。
- 兼容性与迁移：不适用，无接口、配置或数据迁移。用户已授权提交并合入 `main`；本次仅提交规范与记录，纯 Markdown 改动不触发自动部署，合并后按新增约定清理任务分支。本次未创建额外 worktree 或项目文件夹。
- 风险与回退方式：清理前必须核对工作区与合并状态，禁止强制删除或影响其他任务；撤销本次新增规范段落和记录即可回退。

## 2026-10-27 — 合并 main 并发布 UI、排序与扫描保留期

- 分支：前端功能 `feature/compact-signal-date`、发布记录 `doc/ui-retention-release`；后端 `codex/scan-history-retention`。
- 背景与目标：用户确认本轮修改，要求合并 main 并提交，沿用 main 推送自动发布流程。
- 具体变更及文件：前端功能提交 `eddf451` 包含 Naive UI、日期紧凑宽度、三类结果排序和近 30 天历史/查询范围；后端功能提交 `53bce1d` 包含启动及每日 00:10 的扫描缓存事务清理、S 历史保留和接口窗口限制。详细业务文件见本日前四条任务记录。本条发布记录仅修改 `CHANGELOG.md`。
- 影响范围：循势 UI 与历史查询、共享后端的 stock-signals 扫描保留期；不修改个人观察池数据。后端 main 工作区中另外 8 个媒体上传相关未提交文件已独立保存，合并后核对恢复，未加入本次提交；README 的追加说明与原内容均保留。
- 验证方式与实际结果：开发完成时前端 7 项测试、lint、构建和完整浏览器回归通过；后端 70 套件、774 项 Jest、lint、类型检查及构建通过。合并前 fetch 确认两仓库远端 main 无新增分歧，前后端均快进合并并成功推送。发布前已将 stock_signals 与 stock_signal_scan_runs 一致性备份保存到服务器 `/var/backups/tuanzi/scan-history-20261027-before-retention.sql.gz`（root 600，gzip 校验通过，约 3.2 MiB）。
- 兼容性、迁移与部署操作：无新增 DDL 或环境配置。已先推送后端代码 `53bce1d` 并成功部署，再推送前端发布提交 `64e1890` 并成功部署；后端发布验收文档以 `270f664` 推送 main（纯文档不触发部署）。[后端部署](https://github.com/1998yyh/tuanzii-server-base/actions/runs/40501922695)与[前端部署](https://github.com/1998yyh/xunshi/actions/runs/40502330244)均成功。
- 线上验收：后端启动日志确认清理过期终态任务 34 条、非 S 缓存 70,744 条，旧 S 2,318 条全部保留且旧 run_id 关联为 0；观察池数量和已触发数量保持一致。后端直连与循势 API 入口的历史列表均返回 200、仅含窗口内日期，2026-09-27 返回明确保留期 404。前端 release 目录匹配 `64e1890`，线上 HTTP 200，实际资源包含排序控件、近 30 天文案及 205px 紧凑日期样式。此前开发条目中的“未部署”为当时状态，本条更新发布结果。
- 风险与回退方式：静态前端可恢复前版 release；后端可按旧 ref 重跑发布。代码回滚不会恢复已清理的记录，必要时从上述数据库备份恢复；不修改其他任务未提交工作。

## 2026-10-27 — 信号日期输入框收紧宽度

- 分支：`feature/compact-signal-date`，保留前序 UI、排序与保留期修改。
- 背景与目标：用户指出日期输入框在窄屏拉满整行，要求使用紧凑宽度。
- 具体变更及文件：`src/style.css` 的 `.date-field` 固定为 205px，并设置最大宽度 100% 和禁止 flex 压缩；移除 800px 以下覆盖为全宽的规则。空间足够时日期与扫描范围自然同行，较窄手机按现有规则换行。
- 影响范围：仅日期区域的响应式宽度，日期/扫描/观察池与服务端逻辑不变。
- 验证方式与实际结果：`pnpm test`（7 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 完整回归及 `git diff --check` 全部通过；已查看当前本地预览，日期框为紧凑宽度，桌面/手机布局无横向溢出。
- 兼容性、迁移与操作步骤：不适用，无接口、依赖、配置或数据变更；未部署。
- 风险与回退方式：极窄容器由 max-width 限制宽度；恢复本条 CSS 修改即可回退，无需数据恢复。

## 2026-10-27 — 扫描记录仅保留近 30 天，包含服务端清理

- 分支：前端 `feature/recent-scan-history`；后端隔离目录 `../tuanzi-server-stock-sectors` 的 `codex/scan-history-retention`。保留前序 UI 与排序任务的未提交修改，后端主目录中的其他任务修改未触碰。
- 背景与目标：用户明确确认“服务端也自动清理超过 30 天的扫描记录”，将前序列表过滤扩展为完整保留策略。
- 具体变更及文件：`src/lib/domain.ts` 判断含今天的 30 个自然日窗口；`useSignals.ts` 筛除历史旧日期、校验查询/扫描范围并归一过期书签；`ScanForm.vue` 日历禁用窗口外日期；`ScanHistory.vue`、`SignalWorkspace.vue` 展示窗口说明与近期空态。后端 `scan-history-window.ts`、`stock-scan-retention.service.ts`、`stock-signals.module.ts` 提供上海日期、事务清理、启动与每日 00:10 调度；`stock-signals.service.ts`、Controller 限制历史列表、旧结果及扫描入口。前后端测试、README、接口说明和后端实现文档同步。
- 影响范围：按信号/扫描查询日保留近 30 个自然日，不按创建时间或交易日数。清理过期 done/failed 任务与 B/空值等非 S 缓存；进行中任务的整个日期跳过。S 历史事件独立保留并解除旧 run_id，观察池条目与已触发状态不删除。旧日期结果/终态任务接口返回 404，旧日期扫描返回 400；防止清理后继续生成旧记录。前端旧书签回到近期最新日期/今天。
- 验证方式与实际结果：前端 `pnpm test`（7 项）、lint、构建及完整浏览器回归通过，覆盖窗口边界、过期书签、近期空态以及原排序/观察池/轮询。后端专项 33 项、全量 Jest（70 套件、774 项）、lint、类型检查与构建通过；两仓库 `git diff --check` 通过。测试使用替代仓库、数据源和隔离接口数据，未连接生产数据库。
- 兼容性、迁移与操作步骤：无新增接口、依赖、配置或数据库迁移。旧客户端查询超过 30 天的日期会收到 404/400，建议同步发布前端日期限制。后端首次发布启动后会执行过期清理。尚未合并、推送、部署或执行生产清理。
- 风险与已知限制：单应用实例，扩多副本需分布式锁；初次清理较多数据时事务可能较长，失败回滚并记录错误，下轮重试；S 历史不受扫描缓存保留期约束。前端跨日后刷新更新窗口，后端始终按执行时上海日期校验。
- 回退方式：回退本任务代码可停止后续清理；已删除数据只能从数据库备份恢复，代码回滚不能恢复数据。当前未执行生产删除，无需数据恢复。

## 2026-10-27 — 筛选结果增加涨幅与一级板块排序

- 分支：`feature/signal-result-sorting`，在前序组件库 UI 改动基础上继续开发，保留既有未提交修改。
- 背景与目标：用户要求按当日涨幅、距今涨幅和一级板块排序，兼顾桌面与手机交互。
- 具体变更及文件：`src/lib/signal-sort.ts` 提供独立、稳定的数值/一级行业排序与表头三态切换；`SignalSortHeader.vue` 提供 Naive UI 表头按钮、方向标记和 `aria-sort`；`SignalSortControls.vue` 提供含默认顺序的七项排序下拉框；`SignalTable.vue` 统一排序状态、派生展示行及按当前排序全选最多 100 只。`tests/domain.test.ts` 增加排序规则边界；`tests/browser.mjs` 增加桌面/手机交互、异步板块补齐、行情刷新重排、勾选保留与无新增查询回归；`README.md` 更新使用方式。
- 影响范围：仅当前筛选结果的展示顺序与全选时的前 100 只候选。数字从高到低/低到高；板块严格取 `level=1` 行业名称，按中文拼音升降序，不使用二级行业或概念；加载中、失败、待收盘、非有限数值与缺失一级行业始终置后，同值保持接口原顺序。排序不改变原始结果，不增加扫描或板块/行情请求；已选股票仍按代码绑定。切换日期重新装载结果后恢复默认顺序。
- 验证方式与实际结果：`pnpm test`（6 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 完整回归及 `git diff --check` 全部通过。已检查桌面/手机截图；验证表头三态切换、下拉联动、真实零与负值、异步一级板块补齐后自动排序、行情 30 秒更新后自动重排、排序不新增查询/扫描、勾选保留与全选。原有账号隔离、日期切换、扫描恢复、报价取消和移除确认布局检查均通过。
- 兼容性、迁移与操作步骤：不适用；没有新增接口、依赖、配置或数据库变更。无需后端配合。尚未合并、推送或部署；测试使用隔离数据，未发起生产扫描或修改真实观察池。
- 风险与已知限制：行情分批补齐或自动刷新时会按当前选择重新排列；一级行业名称缺失时无法归组，放在末尾。排序为当前结果的单字段排序，不持久化到 URL 或本地存储。
- 回退方式：恢复本任务新增排序文件以及 `SignalTable.vue`、排序测试和文档对应改动，保留前序组件库 UI；无需数据回滚。

## 2026-10-27 — 统一组件库与历史扫描选择器

- 分支：`feature/ui-component-library`。
- 背景与目标：用户指出历史扫描原生下拉框的箭头偏移，要求改用组件库并继续优化 UI。
- 具体变更及文件：
  - `package.json`、`pnpm-lock.yaml`：接入 Naive UI；`src/theme.ts`、`src/App.vue` 提供统一深蓝/冷灰主题与中文语言、日期配置。
  - `src/components/signals/ScanHistory.vue`：从工作区提取历史扫描区域，使用组件库下拉菜单、标准箭头和选中态；增加历史图标、边框、间距与移动端全宽布局。
  - `ScanForm.vue`：使用日期选择器、单选按钮组、代码输入框与扫描按钮；保留未来日期禁用、加载禁用和日期变更事件。
  - `LoginForm.vue`、`WatchlistWorkspace.vue`、`SignalTable.vue`：使用组件库输入、按钮与复选框；保留登录提交、搜索、筛选和批量选择限制，增加全选半选态。
  - `SignalWorkspace.vue`、`StockSectorCells.vue`、`WatchlistTable.vue`、`AppShell.vue`：操作按钮和扫描进度使用组件库，保留移除确认的稳定占位。
  - `src/style.css`：移除原生表单外观规则，保留路由链接、表格与响应式布局；`UiIcon.vue` 增加历史图标。
  - `tests/browser.mjs`：适配组件库真实交互，增加历史箭头居中、右间距、菜单边界、Escape 关闭及日期弹层的桌面/手机检查；`README.md` 更新组件库说明。
- 影响范围：信号筛选、历史日期选择、登录和观察池的交互外观。后端接口、个人数据隔离、取消/轮询逻辑不变；不触发生产扫描或修改真实观察池。
- 验证方式与实际结果：`pnpm test`（3 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 完整回归均通过；已检查桌面/手机的菜单、日历、筛选与观察池截图。历史菜单在 1440px 与 390px 下箭头中心误差不超过 1px、右间距至少 10px，菜单未越出视口；原有账号隔离、扫描恢复、涨幅轮询及移除确认布局回归均通过。`pnpm install --frozen-lockfile --offline` 与 `git diff --check` 通过，本地预览只读检查真实历史菜单。
- 兼容性、迁移与操作步骤：新增 Naive UI 2.44.1 依赖，使用 Node 22.12+ 与仓库指定 pnpm 10.32.0 执行 `pnpm install --frozen-lockfile`；无需环境配置、接口或数据库迁移。本次尚未合并、推送或部署。
- 风险与已知限制：组件库增加前端资源体积；构建按路由拆分，信号页 JS 约 338 kB / gzip 90 kB，共享控件另外分块，无 chunk 体积告警。锁文件保留既有依赖版本，仅补充组件库所需依赖；浏览器测试使用隔离数据。
- 回退方式：恢复本任务前端文件及依赖清单、锁文件，重新安装依赖并构建；无需数据回滚。

## 2026-10-27 — 合并 main 并发布涨幅与行情降级

- 分支：发布记录使用 `doc/market-fallback-release`，将前后端 `feature/market-source-fallback` 快进合并到各自 `main`，包含前序当日/距今涨幅与统一来源改动。
- 背景与目标：用户确认修改无误，要求合并 main 并提交；沿用仓库 main 推送自动发布流程，先后端、后前端。
- 具体变更及文件：后端 main 已推送 `0c2a813`；前端功能提交为 `9522f73`，随发布准备记录以 `2abb742` 推送 main 并部署。本次发布记录仅修改 `CHANGELOG.md`。具体业务文件见本日前三条任务记录。
- 影响范围：新增所选日期当日涨幅、距今涨幅，东财优先、腾讯备用，同股同源并逐只标注来源；原信号和观察池规则不变。后端原目录中其他任务的未提交修改已通过合并前后差异摘要核对，保持原样，未加入提交和推送。
- 验证方式与实际结果：开发完成时前端测试（3 项）、lint、构建、完整浏览器回归通过，后端 lint、类型检查、构建及全量 Jest（69 套件、765 项）通过，且真实 GET 验证了降级。发布前核对远端无新增分歧，前后端均快进合并无冲突。[后端自动发布](https://github.com/1998yyh/tuanzii-server-base/actions/runs/40476948877)与[前端自动发布](https://github.com/1998yyh/xunshi/actions/runs/40477276305)均成功；线上新接口经后端及 `/xunshi/api` 入口只读查询，返回有效涨幅、真实报价时间与 source=tencent；前端 release 路径与 `2abb742` 一致，已部署资源包含腾讯备用标注。
- 兼容性、迁移与部署操作：新增公开涨幅接口，source 为 eastmoney 或 tencent；无新增配置、依赖、数据库迁移。已先成功发布后端，再推送并成功发布前端 main；本次没有触发生产扫描或操作真实观察池。前序条目中的“尚未部署”为当时状态，本条更新发布状态。
- 风险与已知限制：第三方可用性、报价延迟、历史范围和两源舍入差异仍存在，详见行情降级记录。
- 回退方式：前端恢复本次前的 release，后端按旧 ref 重跑自动发布；本次没有数据库结构或业务数据回滚操作。

## 2026-10-27 — 东方财富行情增加腾讯降级

- 分支：前后端均为 `feature/market-source-fallback`，包含前序尚未发布的涨幅功能。
- 背景与目标：东方财富历史接口存在间歇断连，用户确认增加备用源，提高当日与距今涨幅的可用性。
- 具体变更及文件：
  - `src/types.ts`：实际行情来源扩展为 `eastmoney | tencent`。
  - `src/components/signals/StockReturnCells.vue`：逐只标注“东方财富”或“腾讯备用”；无有效涨幅不标记成功来源，保留实际报价时间。
  - `src/components/signals/SignalWorkspace.vue`：展示东财优先、腾讯备用的前复权行情口径。
  - `tests/browser.mjs`：覆盖同页混合来源、缺失不误标、刷新恢复东财，保留原有日期切换、取消、失败重试与移动布局回归。
  - `README.md`、`docs/sina-signals-migration.md`、`CHANGELOG.md`：同步当前主备策略、口径、限制与发布状态。
  - 配套后端 `../tuanzi-server-stock-sectors`：`stock-performance.service.ts` 增加腾讯前复权日线/同响应报价、整股主备选择与缓存到期重新优先东财；更新 Controller Swagger、专项回归及 `docs/plans/2026-10-27-market-source-fallback-impl.md`，在上次统一来源文档注明后续方案。
- 影响范围：仅新增涨幅行情。东财完整时不请求腾讯；东财失败或数据不完整时尝试腾讯，只有备用有效覆盖更多才整股切换，覆盖相同保留东财部分有效数据。同一股票不拼接两源价格；正常盘中待收盘和真实零不触发备用。两边无数据时明确缺失。来源缓存到期重新优先东财，前端正常刷新即可恢复。板块仍使用东财，B/S 信号、观察池状态和身份隔离规则不变。
- 验证方式与实际结果：前端 `pnpm test`（3 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 全部通过，已查看桌面/手机截图；后端 lint、类型检查、构建及全量 Jest（69 套件、765 项）通过。新增回归确认不同来源的基准价格不会混算、主源完整不请求备用、失败保留有效部分、缓存恢复与主备全局四路并发。只读实测华电辽能与富奥股份的 2026-09-10，东财断连后均返回腾讯有效涨幅与真实报价时间；未触发生产扫描、操作真实观察池或部署。两仓库 `git diff --check` 通过。
- 兼容性、迁移与部署操作：接口路径及数值结构不变，source 扩为两值；无依赖、配置或数据库迁移。新涨幅接口尚未发布，无已部署客户端迁移；先发布后端再发布前端。本次只提交开发分支，尚未合并、推送或部署。
- 风险与已知限制：第三方均可能失败；东财历史当日直接读 f59，腾讯由前复权收盘计算，可能存在小幅舍入差异。东财最多 1200 条日线、腾讯最多 640 条，目标日/前一交易日缺失时明确缺失。备用增加请求耗时；覆盖相同时保留主源，可能仅显示一种涨幅。即时行情有延迟，以页面真实报价时间为准。
- 回退方式：恢复本次前后端提交即可回到严格东方财富策略，无需数据回滚。

## 2026-10-27 — 循势涨幅统一东方财富来源

- 分支：前后端均为 `feature/unify-market-source`，包含前序尚未发布的涨幅功能。
- 背景与目标：用户指出原行情与板块为东方财富，要求统一来源；将新增涨幅从腾讯改为东方财富，失败时明确提示，不自动跨源混用。
- 具体变更及文件：
  - `src/components/signals/SignalWorkspace.vue`：行情来源标注改为东方财富。
  - `src/types.ts`、`src/composables/useStockPerformance.ts`：响应类型与失败占位统一 `source=eastmoney`。
  - `tests/browser.mjs`：替身更新为东方财富，增加页面来源一致性断言。
  - `README.md`、`docs/sina-signals-migration.md`、`CHANGELOG.md`：更新当前来源、历史日涨幅口径及限制。
  - 配套后端 `../tuanzi-server-stock-sectors`：涨幅服务改为东方财富 `stock/get` 报价及前复权日线；历史当日使用来源 `f59`，当前日用 `f170`，累计仍用最新价相对筛选日前复权收盘计算。报价与日线部分失败独立降级，移除腾讯响应解析，更新 Swagger、测试和实现记录。详细文件清单见 `docs/plans/2026-10-27-unify-market-source-impl.md`。
- 影响范围：循势新增涨幅的实际来源与页面标注；行业/概念继续为东方财富，B/S 信号继续为新浪，原信号和观察池规则不变。前一条中的腾讯实现是当时记录，当前以本条为准。
- 验证方式与实际结果：前端测试（3 项）、lint、构建、浏览器回归均通过；来源断言确认页面标注东方财富。后端 lint、类型检查、构建及全量 Jest（69 个套件、751 项）通过。只读实测报价与日线曾返回 200；后续日线出现间歇断连，服务按实际结果显示历史缺失，当前日有效报价可独立展示，没有将缺失当作零。没有部署、触发生产扫描或修改观察池。
- 兼容性、迁移与部署操作：新涨幅接口尚未发布，无已部署客户端迁移；不改路径、数据库、依赖或配置，先发布后端再发布前端。本次尚未合并、推送或部署。
- 风险与已知限制：东方财富公开接口存在间歇连接中断，目前无法保证历史涨幅持续可用；失败明确显示，不回退到腾讯。日线请求最多 1200 条，目标日或有效报价缺失时保留 null。
- 回退方式：恢复本次前后端改动可回到前一功能分支的腾讯实现；无需数据库回滚。用户如更换来源，需同步修改实际取数与来源标注。

## 2026-10-27 — 增加筛选当日涨幅与距今涨幅

- 分支：前后端均为 `feature/signal-price-returns`。
- 背景与目标：用户要求在筛选结果中增加距今涨幅，以及筛选出的当日涨幅。明确“当日”是所选筛选日期，距今从该日收盘起算，不混入今天的日涨幅。
- 具体变更及文件：
  - `src/components/signals/StockReturnCells.vue`：新增两列展示组件，区分正负、真实零、加载、缺失与待收盘；显示实际报价时间，上涨暖红、下跌深蓝，无绿色。
  - `src/composables/useStockPerformance.ts`：每批十只、两个并发任务独立加载；页面可见时每轮结束后 30 秒刷新，日期变化/重试/卸载取消旧请求及定时器。
  - `src/components/signals/SignalTable.vue`、`SignalWorkspace.vue`、`StockSectorCells.vue`：接入新列、筛选日期口径、行情来源和重试，调整板块列宽，保留勾选、入池及手机卡片布局。
  - `src/lib/api.ts`、`src/types.ts`：新增涨幅查询和返回类型，百分比数值与缺失原因分别传递，缺失不当作零。
  - `tests/browser.mjs`：增加两列、正负和零值、日期参数与切换、失败重试、待收盘、自动刷新、取消及桌面/手机布局回归。
  - `README.md`、`docs/sina-signals-migration.md`、`CHANGELOG.md`：同步功能、公式、接口、限制和发布顺序。
  - 后端 `../tuanzi-server-stock-sectors`：新增公开 `/stock-signals/performance`、腾讯前复权日线及同响应最新报价解析、计算与缺失原因、缓存和全局四路并发、DTO 与测试；文件清单见该目录 `docs/plans/2026-10-27-signal-price-returns-impl.md`。
- 影响范围：仅筛选结果新增行情展示，不改变新浪信号计算和用户观察池状态。历史当日按前复权收盘相对前一交易日计算，距今按最新报价相对筛选日前复权收盘计算；今天盘中无最终收盘基准时显示待收盘。
- 验证方式与实际结果：前端 `pnpm test`（3 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 全部通过，已查看桌面与手机端截图；后端 lint、类型检查、构建、专项测试（29 项）及全量 Jest（69 个套件、745 项）全部通过。新服务对华电辽能、富奥股份的 2026-09-10 执行只读真实查询，两种涨幅和实际报价时间均返回；没有触发生产扫描或修改观察池。两个仓库 `git diff --check` 通过。
- 兼容性、迁移与部署操作：无依赖、环境或数据库变更，先发布后端再发布前端；旧后端 404 时涨幅降级显示行情暂不可用，股票列表仍可用。本次尚未合并、推送或部署。
- 风险与已知限制：行情依赖第三方公开源；历史前复权价格的小数精度可能造成与官方日涨幅的细微差异。请求筛选日前 45 天起最多 640 条日线，缺少目标/前一交易日或复权数据时明确缺失，不借用附近日期。其他浏览器未专项验证。
- 回退方式：恢复前端本任务修改，再移除后端新增接口、服务、DTO 和模块注册；无需数据回滚。

## 2026-10-26 — 合并 main 并发布本轮优化

- 分支：发布记录使用 `doc/stock-updates-release`，合并前端和后端的 `feature/watchlist-signal-history` 到各自 `main`；前序分支提交一并包含。
- 背景与目标：用户确认本轮修改无误后，要求合并 main 并推送。
- 具体变更及文件：前端 main 推送 `f7215b9`，包含开发规则、移除布局稳定、行业/概念展示和历史检查提示；后端 main 推送 `d2d583f`，包含板块查询与历史 S 补查。本次新增文件内容仅为 `CHANGELOG.md` 中的发布记录。
- 影响范围：先发布后端接口，再发布循势前端。后端原工作目录中其他任务的未提交改动通过合并前后差异摘要核对，保持原样，未加入提交或推送。
- 验证方式与实际结果：[后端自动发布](https://github.com/1998yyh/tuanzii-server-base/actions/runs/40322935035)和[前端自动发布](https://github.com/1998yyh/xunshi/actions/runs/40323458303)均成功。后端健康检查通过，线上板块 GET 返回 HTTP 200 和真实行业/概念；只读确认部署代码包含历史补查与独立定时检查。前端流水线的测试、lint、构建和版本切换均通过。
- 兼容性、迁移与部署操作：两个 main 均以 fast-forward 合并，无冲突，无新增数据库迁移。本次未手动调用生产观察池检查接口或操作用户观察池；用户下一次点击检查，或后续定时任务运行时，会按新逻辑补齐历史 S。
- 风险与已知限制：历史数据仍受上游返回范围和可用性限制。此前条目中的“尚未部署”是当时状态，本条记录确认上述代码已发布。
- 回退方式：按前述部署说明恢复旧前端版本，必要时重跑后端旧代码版本的部署；保留已核实的真实历史 S 和已触发状态，不删除业务数据。

## 2026-10-26 — 修复观察池历史 S 漏查

- 分支：前后端均为 `feature/watchlist-signal-history`。
- 背景与目标：华电辽能入池依据日为 9 月 10 日，新浪历史中 9 月 15 日已有 S，但线上数据库缺少该日记录。旧检查只刷新当天，再查询本地历史，因此漏判。此次只读核对了线上代码与相关记录，没有修改真实观察池。
- 具体变更及文件：
  - `src/composables/useWatchlist.ts`：展示成功/失败状态、本次新增数量和池内已触发数量；入池历史补查失败时也明确提示。
  - `src/lib/api.ts`、`src/types.ts`：接入检查的 `failed` 与入池的 `checkFailed` 字段，兼容旧响应缺少可选字段。
  - `src/components/watchlist/WatchlistWorkspace.vue`：注明检查覆盖入池依据日之后的历史 S。
  - `tests/browser.mjs`：增加历史取数失败、9 月 15 日 S 展示、重复检查新增为零但仍保留已触发数量的验证。
  - `README.md`、`docs/sina-signals-migration.md`、`CHANGELOG.md`：同步检查范围、字段含义和变更记录。
  - 后端独立目录 `../tuanzi-server-stock-sectors`：新增历史事件解析与并发抓取、去重补写区间内 S，手动/入池/定时共用历史补查；定时补查不再被当日探针或市场扫描跳过；增加日期上界和条件状态更新，防止未来信号及并发重复计数。文件清单见该目录 `docs/plans/2026-10-26-watchlist-history-impl.md`。
- 影响范围：观察池检查与入池即时判定；日期范围为 `入池依据日 < S 日期 <= 今天`，取最大 S 日期。已触发条目锁定，不重复刷新与统计。源站异常明确报告，检查结果不再把失败等同于没有 S。
- 验证方式与实际结果：前端 `pnpm test`（3 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 全部通过；后端 lint、类型检查、构建及全量 Jest（67 个套件、716 项）通过。隔离回归验证华电辽能“当日无事件、历史 S 未入库”时能够补齐并触发；新解析器只读查询新浪得到 9 月 10 日 B、9 月 15 日 S、10 月 26 日无事件。生产数据库只执行 SELECT，未触发生产扫描或检查；两个仓库的 `git diff --check` 通过。
- 兼容性、迁移与部署操作：无依赖、配置或数据库结构变更；先发布后端，再发前端。修复未部署；发布后手动检查或下一轮定时检查会按正常流程补齐，无需手工改状态。
- 风险与已知限制：历史恢复受新浪返回范围及源站可用性限制；真实执行检查会补写历史 S 并更新符合条件的观察条目。保留原全市场扫描触发策略与单实例调度假设。
- 回退方式：恢复前后端本任务改动；不删除已核实写入的真实 S，也不将已确认的触发状态人为改回。无需数据库结构回退。

## 2026-10-26 — 筛选结果改为行业与概念板块

- 分支：前端 `feature/stock-sector-columns`；配套后端 `feature/stock-sector-metadata`。
- 背景与目标：去掉每行重复的市场、信号日期与固定 B 信号列，改为展示股票所属行业和主题概念，帮助查看命中股票的业务归属。
- 具体变更及文件：
  - `src/components/signals/SignalTable.vue`：精简三列，加入行业和概念，手机端改为适应窄屏的卡片布局；保持原勾选和入池行为。
  - `src/components/signals/StockSectorCells.vue`：行业按层级展示，概念默认三个并支持展开全部，区分加载中、暂不可用与无主题概念。
  - `src/composables/useStockSectors.ts`：每批 25 只、最多两个并发请求，失败降级并提供重试；取消日期切换、重试及页面卸载前的旧查询。
  - `src/components/signals/SignalWorkspace.vue`、`src/lib/api.ts`、`src/types.ts`：接入独立板块接口与类型，分别标注信号、板块来源及当前归属口径。
  - `tests/browser.mjs`：覆盖行业层级、概念展开/收起、空概念、加载不阻塞、失败重试、60 只股票分批与并发上限、日期切换取消，以及桌面/手机布局。
  - `README.md`、`docs/sina-signals-migration.md`、`CHANGELOG.md`：同步功能、接口、发布顺序和变更记录。
  - 配套后端在独立目录 `../tuanzi-server-stock-sectors` 增加公开板块接口、东方财富适配、缓存、分页、输入校验和单元/HTTP 测试；详细文件清单及说明见该目录的 `docs/plans/2026-10-26-stock-sectors-impl.md`。原后端目录中其他任务的未提交改动未修改。
- 影响范围：筛选结果表与新增公开板块查询；新浪信号计算、原信号响应结构和观察池接口无变化。板块为东方财富当前归属，非所选信号日期的历史快照；概念只包含来源明确标记的主题，不混入地域、指数成分和交易属性。
- 验证方式与实际结果：前端 `pnpm test`（3 项）、`pnpm lint`、`pnpm build`、`pnpm test:browser` 均通过；已查看桌面及手机端概念展开截图。后端 lint、类型检查、构建、板块专项测试（15 项）及全量 Jest（64 个套件、699 项）全部通过；新服务实际查询富奥股份、贵州茅台均返回真实行业与概念。浏览器测试使用隔离接口数据，未操作生产观察池或触发扫描；两个仓库的 `git diff --check` 均通过。
- 兼容性、迁移与部署操作：无依赖、配置或数据库变更；先发布后端新增接口，再发布前端。旧后端返回 404 时，前端仍展示股票结果，板块显示暂不可用。本任务尚未部署。
- 风险与已知限制：第三方公开报表可能调整或不可用；后端成功缓存 6 小时、失败缓存 60 秒，重试受该缓存约束。布局验证使用 Chromium，其他浏览器未专项验证。
- 回退方式：先恢复旧前端，再撤销后端新增接口及模块注册；无需回退数据库数据。

## 2026-10-26 — 修复观察池移除操作引起的页面抖动

- 分支：`feature/watchlist-remove-stability`。
- 背景与目标：点击“移除”后，确认按钮组变宽导致表格重新分配列宽；提交期间反馈提示消失再出现，也会改变列表的位置。
- 具体变更及文件：
  - `src/components/watchlist/WatchlistTable.vue`：移除按钮与确认按钮组共享网格占位，隐藏操作保留尺寸且不参与键盘和无障碍交互；明确手机端股票名称和代码行高，消除切换操作时的行高变化。
  - `src/components/watchlist/WatchlistWorkspace.vue`：为反馈提示预留高度，手机端容纳常见双行提示；统一错误提示中重试按钮的垂直占位，错误优先显示，避免与旧成功提示同时出现。
  - `tests/browser.mjs`：增加桌面与手机端实际元素位置、列宽和行高的回归断言，覆盖展开确认、取消、切换确认行、失败保留数据、慢请求禁用操作、成功移除和删除末项后的空态。
  - `CHANGELOG.md`：补充本次修复记录。
- 影响范围：仅观察池的操作区、反馈区和手机端文字布局；确认移除交互及接口调用方式保持原有行为，成功删除后列表仍按剩余数据自然缩短。
- 验证方式与实际结果：`pnpm test` 通过（3 项）；`pnpm lint`、`pnpm build`、`pnpm test:browser` 均通过。浏览器回归使用隔离的接口模拟数据，新增布局断言在 1440px 与 390px 宽度通过，并人工查看桌面与手机确认状态截图；`git diff --check` 通过。
- 兼容性、迁移与部署操作：不涉及接口、数据结构、配置或依赖变化，无迁移步骤；未部署。
- 风险与已知限制：反馈区在无提示时也保留空间；浏览器验证基于 Chromium，未执行其他浏览器的专项验证。
- 回退方式：还原本任务对上述两个 Vue 组件和浏览器测试的修改，并同步更新本记录；无需数据回滚。

## 2026-10-26 — 补充分支与变更记录规范

- 分支：`doc/development-rules`。
- 背景与目标：统一每次开发任务的分支管理，并要求完整、可追溯的变更记录。
- 具体变更及文件：
  - `AGENTS.md`：要求新任务先创建独立分支，明确 `feature/xxx-xxx` 与 `doc/xxx-xxx` 的命名方式，以及变更记录的内容和真实性要求。
  - `CHANGELOG.md`：建立项目变更记录文档，记录本次规则更新；历史任务未追溯补录。
- 影响范围：后续开发和文档任务的协作流程；本次仅修改文档，应用代码和运行行为无变化。
- 验证方式与实际结果：确认修改前工作区干净，已创建并切换到上述文档分支；通过 `git diff --check` 检查文档格式。未执行应用测试、lint、构建和浏览器测试，本次无应用代码变更。
- 兼容性、迁移与部署操作：不适用。
- 风险与已知限制：无运行时风险；本记录建立前的历史变更尚未整理。
- 回退方式：撤销本任务对 `AGENTS.md` 的新增内容及新建的 `CHANGELOG.md` 即可。
