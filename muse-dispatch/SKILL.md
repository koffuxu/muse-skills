---
name: muse-dispatch
description: 跨账号任务与账号管理：总管 Muse 派活质检、小号 Muse 执行。搭建小号工作台（Cloudflare Pages+D1 账号卡/任务看板/领活接口），Google Drive 传文件，本地归档发布。用户有多个 Muse 账号、想派活给小号自动领活时使用。
---

# Muse 跨账号任务管理

## 架构

分工定死：**总管账号**策划、派活、质检、排期；**小号账号**只执行，用自己的额度生成。中间靠工作台对齐状态，总管不用当传话筒。

三层：

1. **小号工作台管人和任务**：Cloudflare Pages + D1（免费档）。每个小号一张账号卡（职责、额度状态、重置时间、最后心跳）；任务看板五列（待领 / 进行中 / 待质检 / 已交付 / 已发布）。小号每 5 分钟轮询接口领活，做完回写状态和成片链接，心跳报额度。每个小号一个独立 Token，只能领自己的活，库里只存 SHA-256 哈希。
2. **Google Drive 传文件**：参考图、提示词打包放 Drive 共享文件夹，小号下载生成，成片传回 Drive。不要给小号开总管家用电脑的权限，也不要让小号绑定总管的谷歌账号——小号用自己的谷歌账号，总管只共享任务文件夹（编辑权限）。
3. **本地归档发布**：质检通过的成片拉回本地硬盘永久归档，再走发布流程。文件最终落点在自己手里。

不用 Telegram bot 派活（机器人看不到机器人发的消息）；不用共享文件夹派活（状态靠人喊）。

## 搭建步骤（总管执行）

前置：Cloudflare 账号，创建一个 API Token（权限：Account → Cloudflare Pages Edit、D1 Edit）。

```bash
cd workbench
CF_ACCOUNT_ID=<你的Account ID> CF_API_TOKEN=<你的Token> python3 deploy.py
```

可选环境变量：`PROJECT_NAME`（默认 muse-dispatch，决定 *.pages.dev 子域）、`SEED_ACCOUNT`（预置小号名，默认 M1）、`SEED_ROLE`、`ADMIN_PASSWORD`（不设则自动生成存 /tmp/muse-dispatch-admin-pw，600 权限，取走后删除）。

部署后：

1. 打开 https://<PROJECT_NAME>.pages.dev，用后台密码登录，核对账号卡。
2. 给每个小号点「生成 Token」，只显示一次，私下发给对应小号，绝不进聊天记录和仓库。
3. 建 Drive 任务文件夹，共享给小号的谷歌账号（编辑权限）。
4. 把 `templates/agent-setup.md` 填上工作台地址和 Token，整段发给小号。
5. 实测握手：看账号卡最后心跳在 10 分钟内、额度状态已上报，再派第一件真活。

## 接口（小号用）

请求头 `Authorization: Bearer <自己的Token>`：

- `GET /api/agent/tasks` 看待领任务（指派给自己 + 公共池）
- `POST /api/agent/claim` `{"task_id":1}` 领取，一次只领一条
- `POST /api/agent/report` `{"task_id":1,"status":"待质检","drive_url":"成片Drive链接","note":"规格说明"}` 交活
- `POST /api/agent/heartbeat` `{"quota_status":"可用","quota_reset":"重置时间"}` 心跳报额度

## 派活质检流程（总管）

1. 建任务：标题、类型、指派账号、完整提示词、Drive 任务包链接、截止、验收标准（写可核查的硬指标，如抽帧查构图、规格、一致性）。
2. 等小号领取（最迟 5 分钟），状态变「进行中」；心跳超时先查小号是否停机，不要重复派同一件活。
3. 交活变「待质检」后验收：下载成片实测规格、抽帧看效果，不合格打回并写清原因，合格拉回本地归档、流转「已交付」，发布后标「已发布」。
4. 派活前先看账号卡额度：额度用完的小号不派，公共池任务让有额度的小号领。

## 安全边界

- 后台密码、Token 不进聊天、不进仓库、不进公开文档；Token 只发对应小号一次。
- 小号不绑总管谷歌账号、不进总管家用电脑；Drive 只共享任务文件夹。
- 工作台只存任务与状态，不存任何账号密码。
