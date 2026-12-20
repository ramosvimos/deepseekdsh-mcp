<div align="center">

# DeepSeekDSH Agent Skill & 本地 MCP Server

**面向 [DeepSeek Harness (DSH)](https://deepseekdsh.com/zh) 的零依赖、双语（中/英）Agent Skill 与本地 MCP 服务器：实时文档搜索、终端报错堆栈诊断、Markdown 章节直读、版本频道查询，以及 MCP JSON 到 DSH YAML 的安全转换——100% 本地运行。**

[![CI](https://github.com/ramosvimos/deepseekdsh-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/ramosvimos/deepseekdsh-mcp/actions/workflows/ci.yml)
[![MCP Protocol](https://img.shields.io/badge/MCP-2025--03--26-6366f1.svg)](https://modelcontextprotocol.io)
[![Zero Dependencies](https://img.shields.io/badge/runtime%20deps-0-16a34a.svg)](#)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](#)
[![Docs](https://img.shields.io/badge/docs-deepseekdsh.com-2563eb.svg)](https://deepseekdsh.com/zh)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

[English](./README.md) | **简体中文**

</div>

---

> **独立项目声明**：[DeepSeekDSH](https://deepseekdsh.com/zh) 是由 Linkong 独立维护的中英双语社区指南，与 DeepSeek 官方无隶属或背书关系。所有能力均**完全只读**、**无需 API Key 或账号**、**本地零依赖运行**，并始终附带 `https://deepseekdsh.com` 规范原文链接。

## 为什么接入 DeepSeekDSH Skill / 本地 MCP？

通用 AI 编程助手经常编造过时的 DeepSeek Harness (`dsh`) 命令参数、写错 `cordis.patch.yml` 结构，甚至直接把明文 API Key 写进配置文件。安装本仓库后，你的 Agent 将具备：

- **中文免分词双语搜索**：内置 CJK 双字切分、领域同义词映射（如「飞书/lark」「密钥/api key」「定时/cron」）、分类过滤与跨语言自动兜底，直接搜索 `"怎么配置api密钥"` 也能精准命中。
- **堆栈级报错诊断**：自动剥离 ANSI 颜色码和 Node.js 堆栈噪声，提取 DSH 高频错误特征（`EADDRINUSE`、`EACCES`、`MISSING_CREDENTIAL`、`UNKNOWN_MODEL`、`401`、`unknown tool`、`pnpm zod`、`npm.ps1`），并支持 `include_top_guide: true` 一次调用直接内联排名第一的修复指南。
- **结构化 Markdown 文档直读**：`read_dsh_doc` 工具与 `dsh://doc/{+path}` 资源完整保留标题层级、带语言标记的代码块、表格和行内代码，并支持按标题提取单个章节。
- **安全配置转换**：把 Claude Desktop / Cursor 的 `mcpServers` JSON 无损转换为 DSH `cordis.patch.yml`，自动将明文密钥脱敏为 `${credential:...}` 占位符并生成 `$DSH_HOME/.credentials.yaml` 模板。
- **亚毫秒级热查询**：基于 `Cache-Control`/`Age` 感知的内存索引缓存与批处理请求去重，索引预热后中位查询耗时 `< 1 ms`。

---

## 四种接入方式

| 接入方式 | 适用场景 | 安装 / 启动方式 | 依赖要求 |
| --- | --- | --- | --- |
| **1. DSH 插件一键安装** *（DSH 桌面端/网页端首选）* | 在 DSH 左侧栏「插件 → + 添加插件」同时启用远程 MCP 与 `deepseekdsh-docs` 技能 | 粘贴 `github:ramosvimos/deepseekdsh-mcp`（或运行 `dsh plugin --profile web add github:ramosvimos/deepseekdsh-mcp`） | DeepSeek Harness |
| **2. Agent Skill（`deepseekdsh-docs`）** *（跨客户端推荐）* | DSH、Claude Code、Codex、Cursor、Antigravity | `npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs` | Node.js >= 18 |
| **3. 本地 Stdio MCP Server** | Claude Desktop、Claude Code、Cursor、VS Code、DSH、MCP Inspector | `node mcp-server/src/stdio.js` | Node.js >= 18 |
| **4. 远程 Streamable HTTP MCP** | 免部署直连 `https://mcp.deepseekdsh.com/mcp`，或 `npx wrangler deploy` 自部署 | 填入 `https://mcp.deepseekdsh.com/mcp` | 支持 HTTP MCP 的客户端 |

---

## 1. 安装 Agent Skill（`deepseekdsh-docs`）

完全自包含、零外部 npm 依赖，适用于 **DeepSeek Harness (DSH)**、**Claude Code**、**Codex**、**Cursor** 和 **Antigravity**：

```bash
npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs
```

或手动将 `skills/deepseekdsh-docs/` 复制到 `~/.dsh/skills/`、`~/.claude/skills/` 或 `~/.agents/skills/`。

### 命令行速测

```bash
# 中文免分词检索
node skills/deepseekdsh-docs/scripts/query-dsh.mjs search "怎么配置api密钥" --lang zh

# 粘贴终端报错并一次性内联排名第一的修复文档
node skills/deepseekdsh-docs/scripts/query-dsh.mjs diagnose "EADDRINUSE 127.0.0.1:3080" --lang zh --include-top

# 按章节读取干净的 Markdown 文档
node skills/deepseekdsh-docs/scripts/query-dsh.mjs read /zh/deepseek-harness-mcp --section "Streamable HTTP"

# 查询最新 CLI（latest/next/alpha）与桌面版发布状态
node skills/deepseekdsh-docs/scripts/query-dsh.mjs releases --lang zh

# 查看全站文档分类
node skills/deepseekdsh-docs/scripts/query-dsh.mjs topics --lang zh

# 将 Claude Desktop / Cursor 的 MCP JSON 安全转换为 DSH YAML
node skills/deepseekdsh-docs/scripts/query-dsh.mjs convert --file claude_desktop_config.json
```

所有子命令均支持 `--json` 输出结构化数据。

---

## 2. 运行本地 Stdio MCP Server

无需任何远程服务器或 `npm install`，克隆后即可在本地用 Node.js >= 18 直接运行：

```bash
git clone https://github.com/ramosvimos/deepseekdsh-mcp.git
```

将下方 `/path/to/deepseekdsh-mcp` 替换为你的本地目录路径。

### DeepSeek Harness（`$DSH_HOME/profiles/<name>/cordis.patch.yml`）

```yaml
- insert:
    - id: "mcp-deepseekdsh"
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: "deepseekdsh"
        transport: "stdio"
        command: "node"
        args:
          - "/path/to/deepseekdsh-mcp/mcp-server/src/stdio.js"
```

### Claude Code

```bash
claude mcp add deepseekdsh -- node /path/to/deepseekdsh-mcp/mcp-server/src/stdio.js
```

### OpenAI Codex

```bash
codex mcp add deepseekdsh -- node /path/to/deepseekdsh-mcp/mcp-server/src/stdio.js
```

### Cursor / Claude Desktop / Windsurf

```json
{
  "mcpServers": {
    "deepseekdsh": {
      "command": "node",
      "args": ["/path/to/deepseekdsh-mcp/mcp-server/src/stdio.js"]
    }
  }
}
```

### VS Code / GitHub Copilot（`.vscode/mcp.json`）

```json
{
  "servers": {
    "deepseekdsh": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/deepseekdsh-mcp/mcp-server/src/stdio.js"]
    }
  }
}
```

---

## 3. 可选：自部署到你自己的 Cloudflare Workers

如果需要在你自己的 Cloudflare 账号下提供远程 Streamable HTTP 端点（`POST /mcp`、`GET /health`、CORS）：

```bash
cd deepseekdsh-mcp/mcp-server
npx wrangler login
npx wrangler deploy
```

部署后把客户端指向你自己的 `https://<your-worker>.workers.dev/mcp` 即可。

---

## 能力清单（MCP `2025-03-26`）

- **5 个只读 Tools**（全部声明 `readOnlyHint: true`、`destructiveHint: false`、`idempotentHint: true`）：
  - `search_dsh_docs`：中英双语文档检索（支持分类过滤与跨语言兜底）
  - `read_dsh_doc`：读取任意 `deepseekdsh.com` 页面为结构化 Markdown（支持 `section` 章节截取）
  - `diagnose_dsh_error`：堆栈去噪 + 错误特征提取 + 可选 `include_top_guide: true` 一跳返回修复指南
  - `get_dsh_release_status`：读取 CLI 各频道与桌面版最新更新说明
  - `convert_mcp_to_dsh_yaml`：MCP JSON → 安全 `cordis.patch.yml` + `.credentials.yaml` 模板
- **Resources & Resource Templates**：
  - `dsh://llms.txt`、`dsh://releases/en`、`dsh://releases/zh`、`dsh://doc/{+path}`
- **Prompts**：
  - `troubleshoot_dsh_error`、`setup_dsh_environment`、`migrate_mcp_to_dsh`

---

## 本地开发与验证

```bash
# 运行全部离线单元测试、协议测试与 Skill/MCP 一致性测试（无需联网、无需 npm install）
npm test

# 运行线上真实索引冒烟测试与搜索延迟基准
npm run test:live

# 使用 MCP Inspector 调试本地 stdio Server
npx @modelcontextprotocol/inspector node mcp-server/src/stdio.js
```

## 安全与隐私

- **本地优先且完全只读**：在本机直接运行，不修改本地文件，无需任何账号凭据。
- **严格 SSRF 限制**：文档读取仅允许 `https://deepseekdsh.com` 同源路径，拒绝外部域名与协议相对 URL。
- **凭据自动脱敏**：拒绝包含明文密码/Token 的 URL，自动将环境变量与请求头替换为 `${credential:...}` 占位符。
- **不缓存用户输入**：内存仅缓存公开的 `en`/`zh` 站点搜索索引（最长 60 秒），绝不缓存用户的搜索词或报错日志。

## 相关链接

- 中文文档站：[https://deepseekdsh.com/zh](https://deepseekdsh.com/zh)（[English](https://deepseekdsh.com)）
- Agent Skill 与 MCP 配置指南：[https://deepseekdsh.com/zh/tools/agent-skill-mcp](https://deepseekdsh.com/zh/tools/agent-skill-mcp)
- 浏览器版 MCP 配置转换器：[https://deepseekdsh.com/zh/tools/mcp-config-converter](https://deepseekdsh.com/zh/tools/mcp-config-converter)
- 机器可读全站索引：[https://deepseekdsh.com/llms.txt](https://deepseekdsh.com/llms.txt)
