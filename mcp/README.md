# `twelve-pages-mcp` — Official Twelve Pages MCP Server

[![Website](https://img.shields.io/badge/Library-twelve--pages.com-B45309)](https://twelve-pages.com)
[![MCP Docs](https://img.shields.io/badge/MCP_Docs-twelve--pages.com%2Fmcp-1D4ED8)](https://twelve-pages.com/mcp)
[![License: MIT](https://img.shields.io/badge/Code_License-MIT-065F46)](../LICENSE)
[![MCP](https://img.shields.io/badge/Protocol-Streamable_HTTP_%2B_Stdio-181714)](https://modelcontextprotocol.io)

Official Model Context Protocol (MCP) server for **[Twelve Pages](https://twelve-pages.com)** — search, browse, and read **113+ visual 12-page AI, developer, and creative studio handbooks** directly inside Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, and Google Antigravity.

Every tool response returns clean, structured Markdown engineered for LLM context windows while citing canonical links to the illustrated Web Edition, head-to-head Comparisons, and printable 12-page magazine PDFs on **[twelve-pages.com](https://twelve-pages.com)**.

## Explore Twelve Pages Online

- **Full Visual Bookshelf (113+ Handbooks):** [https://twelve-pages.com](https://twelve-pages.com)
- **Live Remote Streamable HTTP MCP Endpoint:** [`https://twelve-pages.com/api/mcp`](https://twelve-pages.com/api/mcp)
- **MCP & Markdown API Documentation:** [`https://twelve-pages.com/mcp`](https://twelve-pages.com/mcp)
- **MCP Discovery Manifests:** [`/.well-known/mcp.json`](https://twelve-pages.com/.well-known/mcp.json) · [`/.well-known/mcp/server-card.json`](https://twelve-pages.com/.well-known/mcp/server-card.json)
- **14 Ecosystem Topic Hubs:** [https://twelve-pages.com/topics](https://twelve-pages.com/topics)
- **Head-to-Head AI Tool Comparisons:** [https://twelve-pages.com/compare](https://twelve-pages.com/compare)
- **Copy-Paste Prompt & Agent Config Library:** [https://twelve-pages.com/prompts](https://twelve-pages.com/prompts)
- **Free Interactive AI Calculators & Config Generators:** [https://twelve-pages.com/tools](https://twelve-pages.com/tools)
- **Machine-Readable LLM Indexes:** [`/llms.txt`](https://twelve-pages.com/llms.txt) · [`/llms-full.txt`](https://twelve-pages.com/llms-full.txt) · [`/feed.json`](https://twelve-pages.com/feed.json)

---

## Option 1: Remote Streamable HTTP MCP Server (Recommended, Zero-Install)

Connect immediately to the hosted Streamable HTTP endpoint at **`https://twelve-pages.com/api/mcp`** — zero local Node packages, zero API keys, and zero authentication required.

### 1. Claude Code (CLI)

```bash
claude mcp add --transport http twelve-pages https://twelve-pages.com/api/mcp
```

### 2. Cursor (`.cursor/mcp.json`)

Create `.cursor/mcp.json` in your project root (or `~/.cursor/mcp.json` globally):

```json
{
  "mcpServers": {
    "twelve-pages": {
      "url": "https://twelve-pages.com/api/mcp"
    }
  }
}
```

### 3. Windsurf (`mcp_config.json`)

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "twelve-pages": {
      "serverUrl": "https://twelve-pages.com/api/mcp"
    }
  }
}
```

### 4. OpenCode (`opencode.json`)

Add to your project `opencode.json` (or `~/.config/opencode/opencode.json`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "twelve-pages": {
      "type": "remote",
      "url": "https://twelve-pages.com/api/mcp",
      "enabled": true
    }
  }
}
```

### 5. Google Antigravity

Open **Customizations -> MCP Servers** in Google Antigravity (or edit `~/.gemini/antigravity/mcp_config.json`) and register:

```json
{
  "mcpServers": {
    "twelve-pages": {
      "serverUrl": "https://twelve-pages.com/api/mcp"
    }
  }
}
```

You can also pair this server with the portable agent skill in [`../skills/twelve-pages/SKILL.md`](../skills/twelve-pages/SKILL.md).

---

## Option 2: Local Stdio MCP Server (From Source or `npx`)

Requires **Node.js 18+**. Build and run the local stdio server directly from a clone of `ai-field-guides` (ideal for air-gapped or offline local repository access):

```bash
git clone https://github.com/Cwander83/ai-field-guides.git
cd ai-field-guides/mcp
npm install
npm run build
```

Then register the built binary in Claude Desktop (`claude_desktop_config.json`), Claude Code, Cursor, Windsurf, or Antigravity:

```json
{
  "mcpServers": {
    "twelve-pages": {
      "command": "node",
      "args": ["/absolute/path/to/ai-field-guides/mcp/dist/index.js"]
    }
  }
}
```

*(Once published to npm as `twelve-pages-mcp`, you can also invoke via `npx -y twelve-pages-mcp` or `claude mcp add twelve-pages -- npx -y twelve-pages-mcp`.)*

---

## Available MCP Tools

### `list_handbooks`

Browse available Twelve Pages 12-page handbooks across all 14 ecosystems or filter to a single topic hub.

- **Arguments:**
  - `topic` *(string, optional)* — Ecosystem ID such as `google`, `claude`, `openai`, `vercel`, `agent-engineering`, `obsidian`, `creative-media`, `visibility-and-workflows`, `open-harnesses`, `desktop-and-os`, `product-and-design`, `cloud-data-and-commerce`, `ai-ides`, or `t3-code`.
  - `limit` *(number, optional, default `25`, max `150`)* — Maximum handbooks to return.
- **Returns:** Structured Markdown summary of matching handbooks with canonical Web URL (`https://twelve-pages.com/guides/<ecosystem>/<slug>`), clean Markdown URL (`.md`), and 12-page printable PDF URL.

### `search_handbooks`

Full-library ranked search across handbook titles, subtitles, tags, core takeaways, and 11-chapter outlines.

- **Arguments:**
  - `query` *(string, required)* — Keywords, tool names, or workflow problem (for example `"MCP OAuth"`, `"T3 Code"`, `"Cursor rules"`, `"Obsidian Second Brain"`, `"DuckDB"`, `"LiveKit voice"`).
  - `topic` *(string, optional)* — Optional ecosystem filter.
  - `limit` *(number, optional, default `8`, max `50`)* — Maximum ranked results to return.
- **Returns:** Top-ranked handbooks with descriptions, matching tags, chapter highlights, and canonical `https://twelve-pages.com/guides/...` links.

### `read_handbook`

Read the clean Markdown edition of any Twelve Pages handbook in full or jump straight to a single chapter (`1`–`11`) to keep context windows lean.

- **Arguments:**
  - `id` *(string, required)* — Full handbook ID (`"claude/claude-meetings"`) or unique slug (`"claude-meetings"`).
  - `chapter` *(integer `1`–`11`, optional)* — Return only the specified `## <chapter>.` section (plus handbook header & citation footer).
- **Returns:** Clean Markdown prose, decision matrices, and copy-paste prompt/CLI recipes with canonical citations to the illustrated Web Edition (`https://twelve-pages.com/guides/...`), head-to-head Comparisons (`https://twelve-pages.com/compare`), and Printable 12-Page PDF.

---

## Available MCP Resources

| Resource URI | MIME Type | Description |
| --- | --- | --- |
| `twelve-pages://index/llms.txt` | `text/plain` | Concise directory of all 113+ handbooks and discovery endpoints ([`https://twelve-pages.com/llms.txt`](https://twelve-pages.com/llms.txt)) |
| `twelve-pages://topics/list` | `text/markdown` | All 14 ecosystem topic hubs with handbook counts, descriptions, and `https://twelve-pages.com/topics/<id>` URLs |

---

## Configuration & Local Development

`twelve-pages-mcp` caches fetched catalog and handbook Markdown in memory for **15 minutes** to keep tool calls fast.

| Environment Variable | Default | Description |
| --- | --- | --- |
| `TWELVE_PAGES_ORIGIN` | `https://twelve-pages.com` | Base origin for remote `feed.json`, `llms-full.txt`, `llms.txt`, and `.md` handbook endpoints (and canonical URLs). |
| `TWELVE_PAGES_LOCAL_REPO` | *(unset)* | Optional path to a local clone of `ai-field-guides` (e.g. `..`). Enables deterministic offline execution for CI and local testing while preserving `https://twelve-pages.com` canonical links. |

### Build & Run Smoke Tests Locally

```bash
cd mcp
npm install
npm run build
npm test
npm audit
```

## License

- **MCP Server Code (`mcp/`):** MIT License.
- **Handbook Content, Diagrams & PDFs:** CC-BY-4.0 — attribute and link to **[twelve-pages.com](https://twelve-pages.com)**.
