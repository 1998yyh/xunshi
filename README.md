# 循势 · 股票工作台

独立股票前端，基于 Vue 3 + TypeScript + Vite 重新开发，交互控件使用 [Naive UI](https://github.com/tusen-ai/naive-ui)。包含 **信号筛选**、**个股查询** 与 **个人观察池**，复用 `tuanzi-server-base` 的账号、股票接口及数据。

## 首版功能

- `/signals`：每次普通进入默认选择上海时区当天；当天没有缓存时显示未扫描，可手动选择近 30 天的历史日期，带有效日期的链接与扫描任务恢复继续使用指定日期。按日查询缓存，全市场或指定代码扫描，强制刷新，异步进度，刷新页面恢复任务跟踪，复制代码，批量加入观察池。结果包含所选日期当日涨幅、从该日收盘到最新报价的距今涨幅（东方财富优先，腾讯备用，收盘后可用同花顺前复权日线，逐只标明实际来源），以及当前行业层级和可展开的主题概念（东方财富），独立分批加载。结果支持按当日涨幅、距今涨幅升降序及一级行业名称拼音排序，可点击表头或使用手机端排序下拉框；缺失数据置后、同值保持原顺序，可恢复默认排序。点击股票名称打开分时弹窗，仍可从「个股信号」进入 `/lookup?code=...` 查看区间状态。
- `/lookup`：个股信号区间查询（公开只读，无需登录）。支持按股票名称/简称模糊联想或输入 6 位沪深主板代码（可带 `sh`/`sz` 前缀）查询当前所处区间：B 区间（尚未出现 S）及持续自然日数、S 区间及已 S 自然日数、上一轮 B→S 周期跨度、非标准信号值（如 `2`）如实标注，以及最近最多 20 条历史信号记录。异步复用当前板块与信号日基准涨幅，已登录且处于 B 区间时可一键以最近 B 信号日加入观察池。
- `/watchlist`：独立页面，按状态筛选、名称/代码搜索、补查入池信号日之后的历史 S、区分新增与池内已触发数量、取数失败提示、移除前行内确认。个人清单上限 100 只。距 B 点涨幅按 B 后首个交易日开盘至 S 日收盘计算，未触发 S 时取最近已收盘交易日。优先使用东方财富和腾讯，两家行情缺失或未更新时，尝试通过复权校验的同花顺日线。
- **循势 AI 助手（悬浮入口，首版仅管理员账号可见）**：可在 `/signals`、`/lookup`、`/watchlist` 右下角展开（电脑端悬浮窗口、手机端全屏）。管理员可在左侧栏底部（手机端顶栏右侧）「设置」中一对一绑定一个在 Admin 创建并启用的普通 Agent（按用户 ID 保存在浏览器 `localStorage`，聊天窗口内不可来回切换）；原 Agent 被停用或删除时将暂停调用并保留原绑定等待重新启用或手动更换，绝不自动跳转到其他 Agent；创建会话自动附带 `[循势]` 标题前缀，方便与 Admin 调试会话区分；自动关联筛选单选股票或个股查询页当前股票，观察池支持手动选用候选股票；收起窗口与站内切换路由时保留当前对话。可通过可选环境变量 `VITE_ASSISTANT_USERS`（逗号分隔的用户名或用户 ID）扩展可见账号；本机联调默认将 `/api/agents`、`/api/conversations`、`/api/stock-research/conversations` 代理至 `AGENT_API_PROXY_TARGET`（默认 `http://127.0.0.1:3001`）。

新数据扫描（包括“忽略缓存，重新扫描”）成功落库后，配套后端会评估本次成功取数股票的观察池 S 状态；全市场任务在评估结束后才标记完成。前端随后重新读取个人观察池，刷新恢复任务也会同步。纯缓存命中不触发额外评估，部分失败只核对成功取数的股票；扫描日期仍以用户所选日期为准，完整历史补查继续使用“立即检查”。此联动已于 2026-11-09 按后端→前端顺序发布；后续升级仍应先发布配套后端，再发布本前端。
- `/login`：使用现有团子账号；循势专用令牌键 `xunshi.session.v1`，401 单次刷新，退出或切换账号清理个人数据。

公开缓存可匿名查看；发起扫描与观察池操作仍由服务端 JWT 鉴权。B 是新浪信号值 1，S 是入池日期之后出现的信号值 0；只展示信号及状态。服务端按交易日 10:00 / 14:50 检查观察池，前端不另建定时检查任务。

## 观察池日线

观察池优先复用已核对的前复权日线。标有「分时收盘 · 未复权」的涨幅来自完整的当日分时，跨日时还要核对每天的昨收。看到「更新延迟」时以列出的收盘日为准。有缺口时显示「历史日线待补齐」，可点击「重试涨幅」。B 后首个交易日盘中会显示「待今日收盘」。

服务端在交易日上海时间 15:10 和 17:10 采集或补缺。页面在 09:30、15:15、17:15 检查待更新的涨幅，隐藏时暂停。移除后立即清除个人条目的涨幅缓存。共享日线自最后一人移除起保留 30 天，重新加入可复用仍在库内的行情。详见[接口与发布步骤](docs/sina-signals-migration.md#观察池日线缓存2026-12-30)。

## 分时弹窗

点击信号结果或观察池中的股票名称即可打开。弹窗按打开时的筛选和排序切换上一只、下一只，关闭后仍保留列表位置和勾选。顶部显示对应的 B 或 S 及其日期，图表单独标明行情交易日和源端时间。筛选历史日期时也展示最近交易日的分时。

已登录时请求 `GET /api/stock-market/intraday?code=600519&interval=10`。访客可进入公开的个股信号页或登录。单只股票的价格线、均价线与分钟成交量使用按需加载的 ECharts 6.1.0，支持鼠标、触屏和键盘左右键查看分时点。最后一个分钟点可能随每次刷新变化。

- 默认 10 秒刷新，可选 5、10、30 秒。浏览器只按账号保存间隔。服务繁忙或行情异常时遵循服务端等待时间，保留旧行情并提示延迟。详见[分时接口和异常处理](docs/sina-signals-migration.md#分时弹窗2026-12-30)。
- 仅在弹窗打开、页面可见且上海时间处于交易日 09:30–11:30 或 13:00–15:00 时自动刷新。午休和收盘后新开弹窗只取一次快照。切股、切换账号或关闭弹窗时取消原请求。
- 节假日取自上交所 [2026 年公告](https://www.sse.com.cn/disclosure/announcement/general/c/c_20251222_10802507.shtml)和 [2027 年公告](https://www.sse.com.cn/disclosure/announcement/general/c/c_20261223_10841920.shtml)。后续需按年度公告更新 `src/lib/intraday.ts` 的 `closures`，未录入的年份只排除周末。

## 启动

Node.js 22.12+，pnpm 10.32.0：

```sh
pnpm install --frozen-lockfile
pnpm dev:online
```

打开 http://127.0.0.1:5212 。线上开发模式通过本地 Vite 代理访问 `http://43.140.214.49/api`。

连接本地后端：

```sh
cp .env.example .env.local
pnpm dev
```

`API_PROXY_TARGET` 是后端源地址（默认 `http://127.0.0.1:3000`，不含 `/api`）；`VITE_API_URL` 默认 `/api`。端口固定 5212，占用时直接报错。前端变量不保存服务端密钥。

## 验证

```sh
pnpm test
pnpm lint
pnpm build
pnpm exec playwright install chromium  # 首次浏览器测试时
pnpm test:browser
TEST_DEPLOYMENT=1 pnpm test:browser  # 额外验证 /xunshi/ 子路径
```

单元测试覆盖上海日期、真实日期校验、批量代码边界与登录回跳。浏览器测试自行启动随机端口 Vite，以隔离接口数据检查公开查询、登录、扫描/恢复、观察池增删与筛选、账户隔离、令牌过期，分时弹窗、切股、三档定时、异常恢复以及桌面/手机布局。测试不访问生产账号，不创建真实扫描或修改真实观察池。截图在 `results/`（已忽略）。

## 代码边界

- `src/theme.ts`：Naive UI 的深蓝/冷灰主题及全局中文配置（在 `App.vue` 挂载）。
- `src/components/layout/`：应用外壳与导航。
- `src/components/signals/`：工作区、扫描表单、结果表格及历史扫描选择器。
- `src/components/lookup/`：个股信号区间查询工作区、名称/代码联想搜索栏、区间结论卡片与近期信号记录表。
- `src/components/watchlist/`：个人观察工作区与表格。
- `src/components/market/` 负责分时弹窗、价格摘要和图表，`src/composables/useStockIntraday.ts` 负责行情加载和暂停。
- `src/composables/`：扫描状态机、取消与轮询、观察池及身份状态。
- `src/lib/api.ts`、`http.ts`、`session.ts`：业务接口、HTTP/令牌刷新、会话隔离。
- `src/lib/domain.ts`、`src/types.ts`：日期/代码规则与后端契约。
- `src/pages/`：只装配功能组件。

接口复用 `/api/auth/*`、`/api/stock-signals/*` 和 `/api/stock-watchlist/*`。观察池日线需要配套后端建表。扫描列表只展示最近 30 个上海自然日内已完成的记录，默认查询今天。服务端在启动后及每天 00:10 清理已过期的终态任务与 B/空值缓存，历史 S 事件独立保留用于观察池判定。过期书签自动回到今天。历史日期不自动回溯周末或节假日，没有缓存时明确显示未扫描。分时弹窗独立读取 `/api/stock-market/intraday`。

行业与概念需要后端提供 `GET /api/stock-signals/sectors?codes=000030,600519`；接口和发布顺序见 [板块接口说明](docs/sina-signals-migration.md#行业与概念板块2026-10-26)。板块为当前归属，非历史快照；缺失和取数失败会明确显示，不影响筛选结果。

两种涨幅需要 `GET /api/stock-signals/performance?date=2026-09-10&codes=600396,000030`。当日对应所选日期；距今以该日收盘为基准，今天盘中显示待收盘，缺失数据不填零。页面可见时每轮完成后 30 秒更新，附实际报价时间。接口口径与边界见 [涨幅接口说明](docs/sina-signals-migration.md#筛选日涨幅与距今涨幅2026-10-27)。

## 部署

线上入口为 <https://43.140.214.49/xunshi/>，GitHub 仓库为 <https://github.com/1998yyh/xunshi>。

部署沿用主站的 Node 22 + pnpm 10.32.0 构建、SSH + rsync 上传和 Nginx 静态服务。`.env.production` 固定 `VITE_BASE_PATH=/xunshi/` 与 `VITE_API_URL=/xunshi/api`；路由与资源使用相同基路径，独立 API 反代保留后端 `/api` 前缀。

```sh
pnpm build
bash deploy/deploy.sh
```

脚本默认使用本机已有 SSH 认证连接服务器。CI 设置 `DEPLOY_SERVER=xunshi-deploy@43.140.214.49`，使用专用账号和受限 sudo 发布命令。上传只包含 `dist/`，完成后原子切换 `/var/www/xunshi`，检查失败自动恢复旧入口；历史版本保存在 `/var/www/xunshi-releases/`。

`.github/workflows/deploy.yml` 在推送 `main`（纯 Markdown 修改除外）或手动触发时运行。仓库需要配置：

- Variables：`SERVER_USER=xunshi-deploy`、`SERVER_HOST=43.140.214.49`。
- Secrets：`DEPLOY_SSH_KEY`（循势专用部署私钥）、`SSH_KNOWN_HOSTS`（已核验服务器主机公钥）。

Nginx 首次配置见 `deploy/nginx.conf.example` 和 `deploy/nginx.locations.conf`。后续发版只切换循势版本入口，不改主站静态文件。回滚可在 Actions 页面针对旧 ref 手动重跑，或将 `/var/www/xunshi` 原子切回保留的旧版本目录。

开发背景与接口记录见 [docs/sina-signals-migration.md](docs/sina-signals-migration.md)。


### 统一登录（待后端配套发布）

本项目改用共享 Cookie 会话，`/xunshi/login` 跳转本站 `/login` 并保留目标业务页面。公开查询继续匿名可用；扫描和观察池由同一后端校验会话，私人数据保留原 userId 隔离。403 不退出，退出/换号按代际清空观察池。先完成后端会话与 HTTPS，再发布前端；本项目不再持久保存或刷新 JWT。源码中的共享客户端须与其他前端同步更新。
