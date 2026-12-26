# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概览

鹿练 LuLian 是一个手机优先的健身记录 PWA：React 19 + TypeScript + Vite，无路由、无后端、无登录。所有数据保存在当前浏览器的 IndexedDB 中，界面文案全部为中文。功能包括逐组力量训练记录、模板、有氧、历史、统计、JSON 备份/恢复、CSV 导出和 Service Worker 离线缓存。

## 常用命令

运行环境为 Node.js 24（CI 与 README 均使用 24）。

- `npm install` — 安装依赖
- `npm run dev` — 开发服务器，固定端口 5173（`strictPort`），监听 `0.0.0.0`，手机可通过局域网 IP 访问。端口固定是为了避免浏览器存储因端口不同而分裂
- `npm test` — Node 原生测试运行器 + 类型剥离，运行 `src/*.test.ts`
- 运行单个测试文件：`node --experimental-strip-types --test src/domain.test.ts`
- 按名称过滤：`node --experimental-strip-types --test --test-name-pattern="volume" src/domain.test.ts`
- `npm run build` — `tsc -b` 类型检查后由 Vite 输出到 `dist/`
- `npm run preview` — 预览构建产物
- 仓库没有 ESLint/Prettier 配置，`tsc` 是唯一的静态检查

测试脚本只匹配 `src/*.test.ts`（不含子目录）。新增测试必须放在 `src/` 根目录，否则不会被执行。

部署：推送 `main` 触发 [deploy.yml](.github/workflows/deploy.yml)，依次执行 `npm ci` → `npm test` → `npm run build -- --base=/LuLian/` → 发布 GitHub Pages。本地开发 base 为 `./`，线上必须带 `/LuLian/` 子路径。

## 架构

### 单一状态树与页面

- [App.tsx](src/App.tsx) 持有唯一的 `AppData` state，所有修改通过 `update(fn)` 做不可变更新。四个页面（[src/pages/](src/pages/)）只接收 props，不自行持久化；设置、编辑器、动作选择、备份恢复等弹窗也在 App 层渲染。没有路由，用 `tab` state 切换训练/计划/历史/统计。
- [domain.ts](src/domain.ts) 是纯逻辑层：类型、内置动作库（`initialData`）、容量与完成数口径、日期/数字校验、`validateData`（整份备份校验）、`parseBackup`/`backupJSON`/`exportCSV`、备份提醒。修改数据模型时必须同步更新 `validateData`，否则启动读取和备份恢复都会失败。
- [components.tsx](src/components.tsx) 存放共享 UI（动作选择、日历、图表和弹窗）。[WorkoutEditor.tsx](src/WorkoutEditor.tsx) 的 `WorkEditor` 同时用于进行中的草稿、历史编辑、补记和模板编辑（`template` 参数会隐藏日期、关闭休息计时）；"上次表现"由 `exerciseHistory` 查找同动作、同负重口径、日期和开始时间早于当前训练且已完成的最近记录。

### 持久化链路

- [storage.ts](src/storage.ts)：IndexedDB 数据库 `lulian`，object store `app`，键 `data`，记录形如 `{data, revision}`。写操作全局串行化，并用模块级 `revision` 检测多页面冲突：旧页面保存会以"另一页面已更新数据"失败，防止覆盖较新记录。读取时先过 `validateData`。
- [autosave.ts](src/autosave.ts)：300ms 防抖，只写入窗口内最新的快照；关键操作以 `immediate=true` 立即落盘。同一批次的调用者共享成功/失败结果。
- App 的 `useLayoutEffect` 比较前后数据，判断是否紧急保存：workouts/templates/exercises/bodyweights/backup 变化、草稿 id 变化或已完成组数变化时立即写入，其余输入走防抖。`visibilitychange`、`pagehide`、`beforeunload` 会 flush 待写内容。
- 时间与休息：[clock.ts](src/clock.ts) 只在前台每秒 tick，回到前台按真实时间校正；`restUntil` 存绝对时间戳，因此刷新/切后台后能恢复剩余休息时间，不依赖后台定时器。

### 领域规则（改动时容易出错）

- 组的 `weight`/`reps` 是字符串，统一用 `numberOK` 校验；`done` 与数值分离，修改已完成组数字或复制组会取消完成状态，必须重新勾选。
- `volume()` 只统计 `mode === "weight"` 且 `done && kind === "normal"` 的组（重量 × 次数）；热身、未完成、自重、辅助都不计入。有氧不计容量。CSV 同理保留未完成组但不计入统计。
- 模板与历史完全独立：`freshEntries` 重新生成 id 并重置 `done`，保存模板不会改写历史。
- 新建/复用训练时所有组重置为未完成；未完成组仍保留在历史和 CSV 中。
- 日期统一为本地 `YYYY-MM-DD`（`dayKey`），禁止未来日期；一周从周一开始；同一天体重只保留一条。
- 备份信封为 `{format: "lulian-backup", exportedAt, data}`，恢复前整体 `validateData`，UI 要求先下载当前备份才允许恢复。当前数据格式为 version 3（`settings` 含 `restSeconds` 与 `restAlert`）；`validateData` 支持将 version 1/2 自动迁移（v1 保留原 ID、组、备注、草稿和备份信息，不猜测旧记录属于哪个模板；v2 缺少的 `restAlert` 默认开启），其他版本直接拒绝——变更数据形状需递增版本并处理迁移。
- CSV 导出带 BOM，并对以 `= + - @` 开头的单元格加 `'` 前缀，防止表格公式注入。

### 离线与构建注入

- [vite.config.ts](vite.config.ts) 的自定义插件 `offlineCache` 在构建结束时读取 [src/sw.js](src/sw.js)，向 `dist/sw.js` 注入 `BUILD_ID`（sw 与全部产物的哈希）和 `PRECACHE`（index.html、deer.svg、manifest.webmanifest、应用图标、assets/*）。只修改 `src/sw.js`，不要手改 `dist/`。缓存名带部署路径前缀，避免与同域其他应用冲突。`public/manifest.webmanifest` 与 `icon-192.png`、`icon-512.png`、`icon-maskable.png` 用于“添加到主屏幕”。
- 导航请求回退到缓存中的 `index.html`；新版本安装后等待用户确认，`ACTIVATE_UPDATE` 消息才 `skipWaiting`。
- [OfflineAccess.tsx](src/OfflineAccess.tsx) 只在生产构建注册 Service Worker；训练草稿进行中禁止更新，更新前先 flush 自动保存。`npm run dev` 下没有离线能力。
- 静态资源路径必须兼容任意 base（GitHub Pages 子路径），使用相对路径或 `import.meta.env.BASE_URL`。

### 数据归属

数据属于"当前浏览器 + 当前网站地址（协议、主机、端口）"：localhost、手机局域网地址、线上 Pages 地址互不共享。更换地址、浏览器或清理网站数据前必须导出备份。仓库无云端同步。

## 测试约定

- 使用 `node:test` + `node:assert/strict`；测试文件直接导入 `.ts` 路径（tsconfig 开启了 `allowImportingTsExtensions`）。
- [storage.test.ts](src/storage.test.ts) 依赖 `fake-indexeddb/auto`；多页面冲突通过带查询串再次 `import("./storage.ts?other-page")` 模拟独立模块实例。
- [offline.test.ts](src/offline.test.ts) 用 `node:vm` 运行 `src/sw.js`，注入假的 `caches`/`self`/`fetch`/`Request`，因此 sw 必须保持这种可直接求值的结构。
- 不要在 Node 测试中导入 React 组件（没有 DOM 环境）。

## 代码风格

TypeScript 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`——仅类型的导入必须写成 `import type`。UI 为手机优先的中文界面，新增文案保持中文，样式集中在 [style.css](src/style.css)。
