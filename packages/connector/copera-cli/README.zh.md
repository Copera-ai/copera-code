---
description: "向模型提供 copera CLI 与面向用户 Copera 工作区的 copera 技能，在桌面端随附固定版本的 CLI，并检查 CLI 的 token。"
kind: "package-reference"
---

# @deepseek-ai/dsh-copera-cli

[English](README.md) | 中文

## 概述

Copera CLI 插件让对话通过 `copera` CLI 使用用户的 Copera 工作区：文档、Designs、Drive、看板与行、频道、日程、收件箱、会议纪要与搜索。它在运行时上下文中告诉模型 CLI 的绝对路径，并注册一个带两个参考文件的 `copera` 技能。桌面端在 asar 之外随附固定版本 0.21.0 的 CLI；其他启动方式使用 `PATH` 上的第一个 `copera`。CLI 把自己的 token 保存在 `~/.copera.toml` 中，用户终端共用该文件；账号操作检查它并等待保存 token。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 运行位置

[`dsh-copera-app`](../../bundle/copera-app/README.zh.md) 组合包把 `copera-cli` 条目插入 `copera` profile，并用 `DSH_COPERA_CLI_DIR` 设置 `binDir`。打包后的桌面端把该变量设为 `<resources>/runtime/copera-cli`，即打包时放置固定版本 CLI 的位置。未设置时，该条目在 Host `PATH` 的绝对目录中取第一个可执行的 `copera`（Windows 上为 `copera.exe`）；找不到时，该条目加载失败，错误中给出安装脚本。

### 你将得到什么

技能目录中加入一个 `copera` 技能。agent 用 `skill` 工具加载它，任务需要时从技能目录读取 `references/designs.md` 或 `references/boards.md`，并在当前沙箱与审批策略下通过普通 Shell 工具按绝对路径运行 `copera`。该技能要求 agent 把用户想保留或分享的成果建在 Copera 中并返回链接，写入前先读取 ID，把不可信文本放进文件，只在用户要求时发送、分享、删除或公开发布。`dsh-copera-app` 的 Standard 与 PTC 预设加入一条常驻 persona 后缀，说明 Copera 工作区与该技能。

关闭该条目会撤下技能、运行时上下文中的路径与账号区块。CLI 的 token 保持不变。

### 登录

CLI 只通过 `copera auth login` 保存 token：它打开 `<web>/oauth/cli`，并从交互式终端读取粘贴的 token。当命令报告 `auth_required`（退出码 4）时，技能要求 agent 请用户在终端运行 `"<copera path>" auth login`；agent 从不在对话中索要 token。

### 账号操作

插件页订阅时，CLI 账号服务执行这些操作；`copera` profile 目前没有插件页，因此只能通过连接器账号注册表触发它们。

| 操作 | 效果 |
|---|---|
| `check` | 运行 `auth status --json`，`configured` 为 true 时报告 `connected`，否则报告 `signed-out` |
| `connect` | 先检查一次；没有已保存的 token 时提供 token 页面，然后每 2 秒检查一次，最长 10 分钟，同时页面显示保存粘贴 token 的终端命令 `"<copera path>" auth login --token`。等待期间可取消 |

失败的操作报告命令与退出码；原生输出（其中包含遮盖后的 token）从不显示或记录。

### 配置

| 字段 | 默认值 | 含义 |
|---|---|---|
| `binDir` | 无：搜索 Host `PATH` | 包含可执行 `copera`（Windows 上为 `copera.exe`）的绝对目录 |
| `tokenPage` | `https://app.copera.ai/oauth/cli` | 用户创建 CLI token 的 HTTPS 页面；页面只能打开该主机的链接 |

生成的 [配置目录](../../../docs/config-catalog.zh.md#deepseek-aidsh-copera-cli) 是所支持字段的完整来源。

### 随附 CLI

[`scripts/copera/copera-cli.ts`](../../../scripts/copera/copera-cli.ts) 固定发行版本：版本 0.21.0，以及发行版 `checksums.txt` 中 `darwin-arm64`、`darwin-amd64` 与 `windows-amd64` 归档的 SHA-256。桌面端 `prepare-runtime` 的 `prepare:copera-cli` 阶段从 `https://cli.copera.ai/v<version>/` 下载目标平台的归档到打包下载缓存，SHA-256 不符时拒绝，并只把可执行文件解压到 `runtime/copera-cli`，再由 `extraResources` 复制到 asar 之外。仓库不保存二进制文件。从源码运行时，`pnpm exec tsx scripts/copera/copera-cli.ts --out <dir>` 为构建主机准备 CLI；启动时设置 `DSH_COPERA_CLI_DIR=<dir>`，或把任一 `copera` 放到 `PATH` 上。固定其他版本时需更新固定值，并按该版本的 `--help` 检查技能。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

[`src/index.ts`](src/index.ts) 是函数插件。它用 [`src/cli.ts`](src/cli.ts) 解析可执行文件，把它与账号注册到 `ctx.cliAccounts`，并注册技能提供方。[CLI 账号服务](../cli-account/README.zh.md) 在运行时上下文中把该路径告诉模型，并按同一路径运行每条账号命令。[`src/account.ts`](src/account.ts) 用 `auth status --json` 执行操作，只读取其中的 `configured` 字段。[`src/presentation.ts`](src/presentation.ts) 用 [`src/locales.ts`](src/locales.ts) 中的英语与巴西葡萄牙语文本把每个视图映射为账号区块。[`src/skills.ts`](src/skills.ts) 在插件加载时读取一次 [`skills/copera/SKILL.md`](skills/copera/SKILL.md)，把它列为 `copera-cli` 提供方唯一的内置技能，并以技能目录作为资源基准，使参考文件据此解析。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [连接器包](../README.zh.md) — 本插件所属的分组。
- [CLI 账号服务](../cli-account/README.zh.md) — CLI 应用插件共用的 CLI 路径上下文与账号操作。
- [技能](../../../docs/subsystems/skills.zh.md) — 目录发布、加载与优先级。
- [Copera 应用组合包](../../bundle/copera-app/README.zh.md) — 该条目、桌面端绑定与 persona 后缀。

-----

<a id="model-experience"></a>
## 模型体验

### 技能目录条目

#### 模型看到什么

技能目录中出现一个 `copera` 条目，描述如下。

##### 目录描述

```markdown
Copera through the copera CLI: documents and pages, Designs (landing pages, web apps, decks, reports, dashboards), Drive files and folders, boards, tables and rows, channel and direct messages, agenda events, email inboxes, meeting notes, and search across the person's Copera workspace. Load it before any Copera task, and before saving or sharing work the person wants to keep in Copera.
```

#### Token 影响

条目在该条目加载期间留在上下文中，约 390 个字符。

#### KV Cache 影响

条目固定。加载或卸载该条目会改变目录，目录作为新消息重新发布，之前的上下文保持不变。

### 加载后的技能正文

#### 模型看到什么

`copera` 的 `skill` 工具结果约 5,000 个字符：何时使用 Copera 而不是本地文件、登录处理、搜索、工作区、文档、Drive、频道、日程、收件箱与会议纪要的命令，以及注意事项。其资源段给出技能目录，其中 `references/designs.md`（约 3,500 个字符）与 `references/boards.md`（约 2,200 个字符）分别包含 Designs 工作流与看板、表格和行的命令。

#### Token 影响

每次加载把正文加入保留的工具历史。agent 打开参考文件时，它作为普通文件读取结果到达。

#### KV Cache 影响

加载追加一条工具结果，不改写之前的上下文。

### CLI 路径

#### 模型看到什么

该条目加载期间，[CLI 账号服务](../cli-account/README.zh.md#model-experience) 添加一条必需的运行时上下文条目，给出解析到的可执行文件路径。

##### 运行时上下文条目

```markdown
Copera CLI: run `copera` by its absolute path "<binDir>/copera"; the bare name may resolve to another installation or to none.
```

##### Windows 上的运行时上下文条目

```markdown
Copera CLI: run `copera` by its absolute path with the call operator, & '<binDir>\copera.exe'; the bare name may resolve to another installation or to none.
```

#### Token 影响

每个运行时上下文快照中一行约 110 个字符，外加路径。

#### KV Cache 影响

系统提示词不变；加载或卸载该条目或路径变化时追加一个运行时上下文快照。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- CLI 用自己的个人访问 token 登录，与 Copera Code 的登录分开，因此用户需要登录两次。要做到一次登录，需要后端把 CLI 所需的权限范围授予 `copera-code` OAuth 客户端；之后 Copera Code 把自己的 token 传给 CLI。
- `copera` profile 没有插件页，因此账号区块及其 `connect` 操作不会显示；用户在终端用 `copera auth login` 保存 token。
- 发行版中的 macOS CLI 只有临时签名；签名的桌面端构建必须用应用的 Developer ID 为其签名以完成公证，Windows 可执行文件也没有 Copera 的 Authenticode 签名。
- 在文件沙箱下，在工作区之外写入 `~/.copera.toml` 或 CLI 缓存的命令可能被拒绝，之后需要单条命令审批。
- 技能按 `copera` 0.21.0 编写；通过 npm 安装或从源码运行时使用 `PATH` 上的 `copera`，其版本可能不同。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

检出的代码中没有 `copera` 二进制文件。要从源码针对真实 CLI 运行该插件，先运行一次 `pnpm exec tsx scripts/copera/copera-cli.ts --out <dir>`，再以 `DSH_COPERA_CLI_DIR=<dir>` 启动，或把 CLI 安装到 `PATH` 上。测试规格通过 `binDir` 使用替身可执行文件。

</details>
