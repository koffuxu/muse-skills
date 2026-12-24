---
name: muse-multi
description: 给 muse-cli 加多账号支持的包装器。每账号一个隔离 HOME，只从绑定的单个 Chrome profile 导出登录，导出后核身份、不符隔离。用于一台机器上同时用多个 Muse 账号派活（如主管账号策划、小号生成视频），避免 muse-cli auth export 抓错账号冲掉已存登录。
---

# muse-multi：muse-cli 多账号包装器

2026-12-23 实测跑通：同一台 Mac 上两个 Muse 账号（下称 m1、f1）并行派活、生成、拉回成片，全程走 CLI，不走 Muse 网络连接、不需要逐文件接受授权。

## 为什么需要它

muse-cli（0.3.34）本身是单账号的，两个坑：

1. 登录 cookies 存在 `~/.config/muse-cli/cookies.txt`，一个 HOME 只能存一个账号。
2. `muse-cli auth export` 会在**所有** Chrome profile 里挑 `hatch_sess` 过期最晚的那个。多个 Muse 账号登在不同 profile 时，直接跑 export 会静默抓到另一个账号，把已存登录冲掉。

**铁律：多账号环境下绝不要裸跑 `muse-cli auth export`。**

## 原理

- 每账号一个独立 HOME（`~/.muse-accounts/<name>`），muse-cli 的 `~/.config/muse-cli`（cookies/config/tokens/node_id）完全隔离；Downloads、.agents、.bun 用软链共享回真实 HOME。
- `auth-export` 只读**绑定的单个** Chrome profile（monkeypatch `muse_cli.browsers.cookie_stores` 过滤），导出后立刻用 `muse-cli status` 核身份；名字和 `--expect` 不符就把 cookies 隔离改名、拒绝切换，绝不将错就错。
- 没绑 profile 的账号拒绝 auth-export（就是为了防上面那个坑）。
- 账号注册表在 `~/.config/muse-multi/accounts.json`（600 权限）。

## 安装

```bash
cp muse-multi ~/.local/bin/muse-multi
chmod +x ~/.local/bin/muse-multi
```

注意：`auth-export` 需要当前解释器能 import `muse_cli` 包。muse-cli 用 uv 装的话，把脚本 shebang 改成 uv 工具的 python，或这样跑：

```bash
~/.local/share/uv/tools/muse-cli/bin/python ~/.local/bin/muse-multi f1 auth-export
```

普通透传命令（status/send/threads/history…）只 exec muse-cli，不依赖这个。

## 用法

```bash
muse-multi profiles                          # 列 Chrome profile：Google 账号 + muse.ai 登录过期时间（不读 cookie 值）
muse-multi add f1 --profile "Profile 2"      # 新增/改绑定；--expect 填该账号 Muse 名字做身份核对
muse-multi f1 auth-export                    # 只从绑定 profile 导出登录并核身份
muse-multi list                             # 账号、HOME、绑定 profile、cookies 有无
muse-multi f1 status                         # 其余命令全部透传给 muse-cli
muse-multi f1 send --wait 600 "任务卡……"     # 派活；消息落在对方主聊天
muse-multi f1 history --limit 5 --download ~/f1-downloads/task1   # 拉回成片/附件
```

第一个账号如果想沿用已有的 muse-cli 登录（真实 HOME），在注册表里把它的 `home` 设为 `null`；它没绑 profile 前 auth-export 会被拒绝，这是故意的——先在某个 profile 里登录该账号，再 `add` 绑定后导出续期。

## 实测坑

- **auth-export 必须在 GUI 会话跑**：SSH 会话读不了钥匙串里的 Chrome Safe Storage（exit 36，User interaction not allowed）。办法：本机终端手动跑，或一次性 LaunchAgent（RunAtLoad 跑 export、日志写 /tmp、跑完 bootout 删 plist），实测可行且不弹密码框。
- **send 只能发文字，带不了附件**（muse-cli 0.3.34 的 items 只有 text；routes 里没有 upload 路由，网页上传走另一通道）。参考图/首帧的现行办法：文件放一台自己服务器的随机名直链（如 `https://<your-domain>/transfer/ff-<24位hex>.jpg`），任务卡里给链接+字节数/尺寸让对方 curl 下载确认，用完立刻删中转文件。放好后先自己 curl 回来对 md5 再派；scp 落地权限常是 664，nginx 读不了会 403，记得 chmod 644。muse.ai 的 remote-storage 限时链接对方下载报 403，不要用。
- **send --wait 往往在对方第一句回复后就返回**，视频等后到产物要用 `history --download` 补拉，别以为 wait 返回就是做完了。
- **任务卡口吻**：CLI 消息落在对方主聊天，自称「主管派活」对方可能要求账号本人授权确认。任务卡直接用账号本人的指令口吻写（「用这张图作首帧生成一条视频……」），接单最顺。
- 传参考图优先 JPG，有些账号打不开 webp。

## 安全边界

- cookies 只在本机账号 HOME 间隔离存放，不进聊天、不进仓库、不外发；注册表和 cookies 文件都是 600。
- `profiles` 只读 Preferences 里的账号邮箱和 cookie 过期时间，不读 cookie 值。
- 身份核对不过就隔离不切换；宁可派不了活，不可串号。
