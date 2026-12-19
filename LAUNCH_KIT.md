# Twelve Pages (`twelve-pages.com`) — Traffic, Indexing & Distribution Playbook

An immediately actionable, copy-paste execution kit for turning **113 visual 12-page handbooks**, **14 topic hubs**, **15 head-to-head comparisons**, **3 interactive developer tools**, and the **Twelve Pages MCP server (`https://twelve-pages.com/api/mcp` & `twelve-pages-mcp`)** into compounding organic search, AI citation, and developer referral traffic.

---

## 1. Day-1 Search Indexing & Vercel Deployment Checklist

### A. Vercel Project Configuration (Critical Monorepo Guardrails)

Because the Astro web app lives in `site/` while handbook HTML/PDF/SVG sources live in `guides/` and `catalog.json` at the repository root, configure these two settings in the Vercel Dashboard immediately:

1. **Deploy When `guides/` or `catalog.json` Changes**:
   - Open **Vercel Dashboard → Project (`twelve-pages`) → Settings → Git**.
   - Confirm **Root Directory** is set to `site`.
   - Enable **"Include source files outside of the Root Directory in the Build Step"**.
   - Leave **Ignored Build Step** set to **Automatic** (or ensure any custom script checks `git diff HEAD^ HEAD --quiet -- site/ guides/ catalog.json`), so every handbook refresh or new `guides/` sweep automatically triggers a production rebuild.
2. **Enable Cookie-Free Vercel Web Analytics**:
   - Open **Vercel Dashboard → Project → Analytics → Enable Web Analytics**.
   - Confirm `@vercel/analytics` (or Vercel's zero-cookie edge script) is active in production—no GDPR cookie banner required, tracking top entry handbooks, `/tools/*` completions, and referrer domains (`github.com`, `news.ycombinator.com`, `reddit.com`, `perplexity.ai`, `chatgpt.com`).

### B. Google Search Console (GSC) Setup & Top 10 Priority URL Inspections

1. Add a **Domain Property** in [Google Search Console](https://search.google.com/search-console) for `twelve-pages.com` (`sc-domain:twelve-pages.com`) via DNS `TXT` record verification.
2. Go to **Sitemaps** and submit:
   ```text
   https://twelve-pages.com/sitemap.xml
   ```
3. Verify auxiliary machine-readable discovery endpoints return `200 OK`:
   - `https://twelve-pages.com/robots.txt`
   - `https://twelve-pages.com/llms.txt`
   - `https://twelve-pages.com/llms-full.txt`
   - `https://twelve-pages.com/.well-known/mcp.json`
   - `https://twelve-pages.com/rss.xml`
   - `https://twelve-pages.com/feed.json`
4. **Inspect & Click "Request Indexing" on These Top 10 High-Fan-Out URLs First** (GSC caps manual requests at ~10–12/day; these 10 pages link directly to every guide, comparison, topic hub, and tool on the domain):
   1. `https://twelve-pages.com/` *(Master library index — fans out to all 113 handbooks & 14 ecosystems)*
   2. `https://twelve-pages.com/topics` *(Directory of all 14 ecosystem topic hubs)*
   3. `https://twelve-pages.com/compare` *(15 high-intent "X vs Y" engineering comparison matrices)*
   4. `https://twelve-pages.com/prompts` *(Copy-paste prompt formulas, `AGENTS.md` templates & CLI recipes)*
   5. `https://twelve-pages.com/tools` *(Free interactive AI calculators & config generators hub)*
   6. `https://twelve-pages.com/tools/agents-md-generator` *(High-search-volume `AGENTS.md` & `.cursor/rules` builder)*
   7. `https://twelve-pages.com/tools/local-llm-vram-calculator` *(High-intent GPU/Apple Silicon VRAM quantization calculator)*
   8. `https://twelve-pages.com/tools/ai-robots-txt-generator` *(AI crawler & `/llms.txt` policy generator)*
   9. `https://twelve-pages.com/guides/ai-ides/cross-ide-agents-md-skills-and-mcp` *(Cross-links all major coding agents)*
   10. `https://twelve-pages.com/guides/agent-engineering/building-production-mcp-servers` *(Flagship MCP architecture handbook)*

### C. Bing Webmaster Tools & IndexNow Instant Crawl Ping

Bing's index directly powers **Bing Search, DuckDuckGo, and ChatGPT Search web grounding**.

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters) and click **"Import from Google Search Console"** (instant 1-click verification).
2. Submit `https://twelve-pages.com/sitemap.xml` under **Sitemaps**.
3. Verify the live IndexNow key file responds cleanly:
   ```bash
   curl -fsSL https://twelve-pages.com/d4e8f2a9c1b743069e5a12c8f0b3d7e1.txt
   ```
4. Preview and broadcast every sitemap URL to **IndexNow** (`api.indexnow.org` → Bing, Yandex, Seznam, Naver) immediately after each production deploy:
   ```bash
   # 1. Build site (if not already built locally) & dry-run URL count
   npm --prefix site run indexnow:dry

   # 2. Push all live sitemap URLs to IndexNow
   npm --prefix site run indexnow
   ```

---

## 2. MCP Directory Backlink Blitz (`https://twelve-pages.com/api/mcp` & `twelve-pages-mcp`)

Every MCP directory listing creates a high-authority developer backlink to `https://twelve-pages.com` **and** puts Twelve Pages directly inside Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, and Antigravity where every tool response cites canonical `https://twelve-pages.com/guides/...` links.

### Pre-Flight Publish (`npm` + Official MCP Registry)

> **Live Zero-Install Remote Option**: `https://twelve-pages.com/api/mcp` is already live over Streamable HTTP (with discovery manifest at `https://twelve-pages.com/.well-known/mcp.json` and docs at `https://twelve-pages.com/mcp`), so developers and directory reviewers can connect immediately with zero local `npm` install!

```bash
cd mcp
npm install
npm run build
npm test
npm publish --access public
```

### Shared Directory Metadata (Copy-Paste Block)

- **Server Name**: `Twelve Pages Handbooks MCP` (`twelve-pages-mcp`)
- **Registry Namespace**: `io.github.cwander83/twelve-pages-mcp`
- **Homepage URL**: `https://twelve-pages.com`
- **MCP Docs & Discovery Manifest**: `https://twelve-pages.com/mcp` · `https://twelve-pages.com/.well-known/mcp.json`
- **Remote Streamable HTTP Endpoint (Zero-Install, Live)**: `https://twelve-pages.com/api/mcp`
- **Repository URL**: `https://github.com/Cwander83/ai-field-guides/tree/main/mcp`
- **License**: `MIT` (Server) / `CC-BY-4.0` (Handbooks)
- **Claude Code One-Liner (Zero-Install HTTP — Recommended)**: `claude mcp add --transport http twelve-pages https://twelve-pages.com/api/mcp`
- **Local `stdio` Install Command**: `npx -y twelve-pages-mcp` (`claude mcp add twelve-pages -- npx -y twelve-pages-mcp`)
- **Short Description (<= 140 chars)**:
  > Search and read 113+ visual 12-page AI, agent engineering, MCP, and developer workflow handbooks from twelve-pages.com inside your AI IDE.
- **Zero-Install Remote Streamable HTTP MCP Config (Recommended)**:
  ```json
  {
    "mcpServers": {
      "twelve-pages": {
        "type": "http",
        "url": "https://twelve-pages.com/api/mcp"
      }
    }
  }
  ```
- **Local `stdio` MCP JSON Config**:
  ```json
  {
    "mcpServers": {
      "twelve-pages": {
        "command": "npx",
        "args": ["-y", "twelve-pages-mcp"]
      }
    }
  }
  ```

### Directory-by-Directory Submission Steps

1. **Official MCP Registry (`registry.modelcontextprotocol.io`)**:
   - Manifest is pre-authored at `mcp/server.json` (`io.github.cwander83/twelve-pages-mcp`) alongside the live on-domain manifest at `https://twelve-pages.com/.well-known/mcp.json`.
   - Publish from `mcp/`:
     ```bash
     npx @modelcontextprotocol/publisher login github
     npx @modelcontextprotocol/publisher publish
     ```
2. **`punkpeye/awesome-mcp-servers` (GitHub PR)**:
   - Target section: **`## Knowledge & Memory`** (or **`## Developer Tools`**).
   - Exact PR bullet line:
     ```markdown
     - [Cwander83/ai-field-guides (`twelve-pages-mcp`)](https://github.com/Cwander83/ai-field-guides/tree/main/mcp) 📇 ☁️ - Search and read 113+ publication-grade 12-page AI, coding agent, MCP, and developer workflow handbooks from [twelve-pages.com](https://twelve-pages.com) via zero-install Streamable HTTP (`https://twelve-pages.com/api/mcp`) or `stdio` inside Claude Code, Cursor, and Windsurf.
     ```
3. **Smithery.ai (`https://smithery.ai/new`)**:
   - Connect remote Streamable HTTP URL `https://twelve-pages.com/api/mcp` (or GitHub repo `Cwander83/ai-field-guides` with base directory `mcp`), verify zero-auth startup (no API key required!), and set Homepage to `https://twelve-pages.com`.
4. **Glama.ai (`https://glama.ai/mcp/servers`)**:
   - Click **Add Server** → GitHub URL `https://github.com/Cwander83/ai-field-guides/tree/main/mcp`, remote HTTP endpoint `https://twelve-pages.com/api/mcp`, npm package `twelve-pages-mcp`, homepage `https://twelve-pages.com`, tags: `documentation`, `ai-agents`, `developer-tools`, `prompts`, `mcp`.
5. **`mcp.so` (`https://mcp.so/submit`)**:
   - Submit Name: `Twelve Pages`, URL: `https://twelve-pages.com/mcp`, Remote Endpoint: `https://twelve-pages.com/api/mcp`, GitHub: `https://github.com/Cwander83/ai-field-guides/tree/main/mcp`, Server Config JSON above, Category: `Developer Tools / Knowledge Base`.
6. **PulseMCP (`https://www.pulsemcp.com/submit`)**:
   - Submit remote Streamable HTTP endpoint `https://twelve-pages.com/api/mcp` + npm package `twelve-pages-mcp` + Website `https://twelve-pages.com`. Highlight that it exposes `list_handbooks`, `search_handbooks`, and `read_handbook` across 113 visual guides across 14 ecosystems with zero API keys required.
7. **Cursor Directory (`https://cursor.directory/mcp`)**:
   - Submit `twelve-pages` with the zero-install `https://twelve-pages.com/api/mcp` `.cursor/mcp.json` snippet above and link to `https://twelve-pages.com/guides/ai-ides/cursor-mastery-composer-rules-and-agents` + `https://twelve-pages.com/tools/agents-md-generator`.

---

## 3. Curated `awesome-*` Pull Request Snippets

> **Maintainer Etiquette**: Submit one clean, focused PR per repository. Read each repo's `CONTRIBUTING.md` first, match alphabetical ordering if required, and mention in the PR comment that everything is free, open-source (`MIT` + `CC-BY-4.0`), zero-login, and ad-free.

### 1. `awesome-obsidian` (`kmaasrud/awesome-obsidian`)

```markdown
- [Twelve Pages — Obsidian & AI Knowledge Systems Handbooks](https://twelve-pages.com/topics/obsidian) - Six free, illustrated 12-page handbooks and printable PDFs covering [Obsidian + Desktop AI Agents](https://twelve-pages.com/guides/obsidian/obsidian-desktop-ai-agents), [Obsidian Bases & JSON Canvas with AI](https://twelve-pages.com/guides/obsidian/obsidian-bases-and-json-canvas-agents), [Autonomous LLM Wiki Vaults](https://twelve-pages.com/guides/obsidian/autonomous-llm-wiki-vault), [Graphify Knowledge Graphs](https://twelve-pages.com/guides/obsidian/graphify-and-obsidian-knowledge-graphs), [Multimodal Web Clipper Pipelines](https://twelve-pages.com/guides/obsidian/obsidian-capture-and-multimodal-pipelines), and [Vault Security & Sync](https://twelve-pages.com/guides/obsidian/vault-security-privacy-and-sync).
```

### 2. `awesome-claude-code` (`hesreallyhim/awesome-claude-code`)

```markdown
- [Twelve Pages — Claude Code Visual Handbooks & MCP](https://twelve-pages.com/topics/claude) - Free 12-page illustrated engineering guides for [Claude Code Mods](https://twelve-pages.com/guides/claude/claude-code-mods), [Autonomous `/goal` Loops](https://twelve-pages.com/guides/claude/claude-code-autonomous-loops), [Projects & Proactive Coordinator](https://twelve-pages.com/guides/claude/claude-code-projects-and-coordinator), [Channels & Remote Control](https://twelve-pages.com/guides/claude/claude-code-channels-and-remote-control), and [Claude Skills (`SKILL.md`)](https://twelve-pages.com/guides/claude/claude-skills), plus a zero-install Streamable HTTP MCP server (`claude mcp add --transport http twelve-pages https://twelve-pages.com/api/mcp`) and interactive [`AGENTS.md` / `CLAUDE.md` Generator](https://twelve-pages.com/tools/agents-md-generator).
```

### 3. `awesome-cursorrules` (`PatrickJS/awesome-cursorrules`)

```markdown
- [Interactive `AGENTS.md` & `.cursor/rules` Generator (Twelve Pages)](https://twelve-pages.com/tools/agents-md-generator) - Free browser-based config builder for generating scoped `.cursor/rules/*.mdc`, `AGENTS.md`, and `CLAUDE.md` files by stack, paired with 12-page visual guides on [Cursor Composer, Rules & Cloud Agents](https://twelve-pages.com/guides/ai-ides/cursor-mastery-composer-rules-and-agents) and [Cross-IDE Portability](https://twelve-pages.com/guides/ai-ides/cross-ide-agents-md-skills-and-mcp).
```

### 4. `awesome-ollama` (`jmorganca/ollama` community lists / `awesome-ollama`)

```markdown
- [Local LLM VRAM Calculator & Ollama Handbooks (Twelve Pages)](https://twelve-pages.com/tools/local-llm-vram-calculator) - Interactive Apple Silicon / NVIDIA GPU VRAM & GGUF quantization calculator paired with free 12-page visual handbooks on [Ollama Modelfiles, Tool Calling & Vision](https://twelve-pages.com/guides/open-harnesses/ollama-modelfiles-tools-and-vision), [Ollama Local Coding & Hybrid Harnesses (`num_ctx` tuning)](https://twelve-pages.com/guides/open-harnesses/ollama-local-coding-and-harnesses), and the [Local & On-Device AI Stack](https://twelve-pages.com/guides/agent-engineering/local-and-on-device-ai).
```

### 5. `awesome-llm-apps` (`Shubhamsaboo/awesome-llm-apps`)

```markdown
- [Twelve Pages — 113 Visual AI & Agent Engineering Handbooks](https://twelve-pages.com) - Open-source library ([GitHub](https://github.com/Cwander83/ai-field-guides)) of 113 illustrated 12-page handbooks across 14 ecosystems, [15 head-to-head AI stack comparisons](https://twelve-pages.com/compare), [copy-paste prompt & MCP recipes](https://twelve-pages.com/prompts), a live Streamable HTTP [MCP Server](https://twelve-pages.com/mcp) (`https://twelve-pages.com/api/mcp`), and free developer tools including an [`AGENTS.md` Generator](https://twelve-pages.com/tools/agents-md-generator), [AI `robots.txt` Builder](https://twelve-pages.com/tools/ai-robots-txt-generator), and [Local LLM VRAM Calculator](https://twelve-pages.com/tools/local-llm-vram-calculator).
```

---

## 4. 15 Mid-Cap DevRel Technical-Review Outreach Messages

> **Why This Works**: Never ask for a backlink or share. Ask a founder, DevRel lead, or core maintainer via X DM, Discord `#showcase`, or email for a **2-minute technical accuracy sanity check** on specific CLI flags, SDK primitives, or architecture diagrams in their 12-page guide. Engineering teams routinely share publication-grade guides internally and amplify them publicly once they verify technical accuracy.

### 1. Granola
> Hey [Name] — I just published a free, ad-free 12-page illustrated handbook on bot-free meeting workflows featuring Granola (covering system-audio merge, custom templates, Ask Granola folder Q&A, Recipes, and MCP / Obsidian `_inbox/` pipelines): https://twelve-pages.com/guides/visibility-and-workflows/granola-bot-free-meetings-and-pipelines  
> Every diagram and HTML/PDF page is open-licensed (`CC-BY-4.0`) with zero paywalls or email gates.  
> If anyone on the Granola team has 2 minutes to sanity-check our Recipes and MCP sync workflow diagrams, I'd love to fix anything we missed and credit the team!

### 2. Remotion
> Hey [Name] — I put together a free 12-page visual engineering handbook on pairing Remotion with coding agents (Claude Code, Cursor, Codex, OpenCode) and official Remotion Agent Skills for deterministic React motion graphics: https://twelve-pages.com/guides/creative-media/remotion-and-coding-agents-programmatic-video  
> It includes vector architecture diagrams, frame-accurate composition patterns, and batch rendering checklists with a printable 12-page PDF.  
> Would love a quick sanity check from you or the Remotion team on our Agent Skills setup chapter to make sure every best practice is 100% idiomatic!

### 3. MotherDuck
> Hey [Name] — I wrote a free 12-page visual handbook on zero-hallucination SQL analytics covering DuckDB 2.0 LTS, DuckLake, MotherDuck (`prompt_jev()`, Agent Chat, RLS), and DuckDB/MotherDuck MCP loops: https://twelve-pages.com/guides/cloud-data-and-commerce/ai-data-analysis-duckdb-and-sql-agents  
> The entire web edition, architecture SVG, and print PDF are open (`CC-BY-4.0`) with zero sign-up walls.  
> Could someone on MotherDuck DevRel give our MotherDuck MCP & semantic layer recipes a quick accuracy glance so we make sure our syntax is spot-on?

### 4. LiveKit
> Hey [Name] — We just released a free 12-page engineering handbook on real-time meeting agents featuring LiveKit Agents (sub-500ms duplex voice/tool loops, turn detection, and enterprise call orchestration): https://twelve-pages.com/guides/agent-engineering/meeting-agents-recall-livekit-and-pipecat  
> We also published a head-to-head technical breakdown (`https://twelve-pages.com/compare/livekit-vs-pipecat-for-voice-agents`) highlighting where LiveKit's WebRTC edge mesh shines.  
> If an engineer on your team spots any LiveKit Agents SDK flag or latency tuning detail we should tighten up, I'll ship an update right away!

### 5. Pipecat
> Hey [Name] — I authored a free, open-source 12-page visual handbook covering real-time voice and meeting pipelines with Pipecat's frame-based Python processors, VAD barge-in handling, and tool-calling state machines: https://twelve-pages.com/guides/agent-engineering/meeting-agents-recall-livekit-and-pipecat  
> We also included a balanced engineering decision matrix at `https://twelve-pages.com/compare/livekit-vs-pipecat-for-voice-agents` for teams choosing a voice pipeline architecture.  
> Would love a 2-minute sanity check from a Pipecat maintainer on our frame-pipeline diagram and VAD configuration defaults!

### 6. Recall.ai
> Hey [Name] — We just published a free 12-page engineering guide on building production Zoom, Meet, Teams, and Webex meeting agents powered by Recall.ai media streams + voice orchestration: https://twelve-pages.com/guides/agent-engineering/meeting-agents-recall-livekit-and-pipecat  
> We dedicated specific callouts to enterprise consent flows, waiting-room lifecycle handling, and low-latency audio/video streaming architectures.  
> If anyone on the Recall.ai team wants to glance over the media-bridge architecture diagram and webhook lifecycle checklist for technical accuracy, I'd really value the feedback!

### 7. Descript
> Hey [Name] — I created a free 12-page illustrated handbook on Descript & Underlord workflows—covering text-based timeline editing, Custom Instructions, Studio Sound, AI Multicam, Rooms, and 1-to-10 clip repurposing: https://twelve-pages.com/guides/creative-media/descript-and-underlord-ai-video-editing  
> It's formatted like a clean 12-page print magazine (web reader + free PDF, zero ads or gates).  
> If anyone on Descript's product or community team spots an Underlord prompt pattern or shortcut we should sharpen, I'd be grateful for a quick note!

### 8. Block Goose
> Hey [Name] — I just shipped a free 12-page visual terminal-agent handbook featuring Block Goose (covering native MCP extensions, Lead/Worker model routing, permission guardrails, and reusable YAML Recipes): https://twelve-pages.com/guides/open-harnesses/aider-and-goose-terminal-harnesses  
> All recipes, diagrams, and the downloadable 12-page PDF are open-licensed (`CC-BY-4.0`) on Twelve Pages.  
> Could someone on the Goose team give our YAML Recipe schema and Lead/Worker routing examples a quick technical review to confirm everything matches the latest CLI flags?

### 9. OpenCode
> Hey [Name] — We put together two dedicated 12-page visual handbooks for OpenCode covering Plan/Build Tab routing & `opencode.json` compaction buffers (`https://twelve-pages.com/guides/open-harnesses/opencode-tui-agents-and-routing`) plus `@opencode-ai/plugin` hooks, Zod `.opencode/tools/`, and headless `opencode serve` CI (`https://twelve-pages.com/guides/open-harnesses/opencode-plugins-tools-and-ci`).  
> Both handbooks are 100% free (clean web reader + print PDF + editable HTML source on GitHub).  
> If you spot any `opencode.json` key or plugin hook signature that changed recently, let me know and I'll patch both editions immediately!

### 10. Warp
> Hey [Name] — I published a free 12-page visual handbook for Warp covering Command Blocks, Agent Mode allowlist safety gates, parameterized `{{arg}}` Drive Workflows, team Notebooks, `WARP.md` rules, and Zero Data Retention: https://twelve-pages.com/guides/open-harnesses/warp-ai-terminal-agents-and-drive  
> It's designed as a zero-fluff onboarding reference developers can read online or keep as a 12-page desk PDF.  
> Would anyone on Warp DevRel have 2 minutes to double-check our `WARP.md` rule precedence and Agent Mode permission recommendations?

### 11. Cline
> Hey [Name] — I wrote a free 12-page visual handbook on open-source VS Code coding agents featuring Cline's Plan/Act loop, git-backed workspace checkpoints, BYOK/local model setups, and MCP server wiring: https://twelve-pages.com/guides/ai-ides/cline-roo-code-and-open-vscode-agents  
> We also featured Cline in our side-by-side AI IDE architecture matrix (`https://twelve-pages.com/compare/cursor-vs-windsurf-vs-cline`).  
> If anyone on the Cline team has a moment to sanity-check our `.clinerules` / `AGENTS.md` and checkpoint safety tips, I'd love to make sure every detail is current!

### 12. Roo Code
> Hey [Name] — We just released a free 12-page illustrated handbook highlighting Roo Code's custom modes, Boomerang multi-agent task orchestration, local/BYOK model routing, and MCP tool scoping inside VS Code: https://twelve-pages.com/guides/ai-ides/cline-roo-code-and-open-vscode-agents  
> Everything is open-licensed (`CC-BY-4.0`) with an online web edition and downloadable 12-page PDF—no email walls or ads.  
> Could a Roo Code maintainer glance at our Boomerang mode-handoff diagram and custom-mode JSON examples to make sure we didn't miss any new flags?

### 13. Docling
> Hey [Name] — I published a free 12-page engineering handbook on document-to-Markdown pipelines featuring Docling and Granite-Docling VLM layout/table extraction alongside SHA-256 chunk deduplication: https://twelve-pages.com/guides/agent-engineering/ai-document-and-web-scraping-pipelines  
> We also built a technical comparison (`https://twelve-pages.com/compare/docling-vs-crawl4ai-vs-firecrawl`) clarifying when teams should reach for Docling on complex PDFs and Office docs.  
> If a Docling maintainer has 2 minutes to check our Granite-Docling VLM pipeline flags and table serialization notes, I'd love to incorporate any corrections!

### 14. Crawl4AI
> Hey [Name] — I put together a free 12-page visual handbook on agentic web ingestion featuring Crawl4AI's Playwright rendering, `fit_markdown` pruning filters, structured extraction, and RAG chunking hygiene: https://twelve-pages.com/guides/agent-engineering/ai-document-and-web-scraping-pipelines  
> We also published an architecture matrix at `https://twelve-pages.com/compare/docling-vs-crawl4ai-vs-firecrawl` showing where self-hosted Crawl4AI shines.  
> Would love a quick sanity check on our `AsyncWebCrawler` + `fit_markdown` snippet to verify our parameters reflect your latest recommended defaults!

### 15. Firecrawl
> Hey [Name] — We just shipped a free 12-page visual engineering handbook on AI web-scraping and document ingestion pipelines featuring Firecrawl v2 (`/scrape`, `/crawl`, `/extract`, JS rendering, and clean Markdown output): https://twelve-pages.com/guides/agent-engineering/ai-document-and-web-scraping-pipelines  
> We also included Firecrawl in our engineering decision matrix at `https://twelve-pages.com/compare/docling-vs-crawl4ai-vs-firecrawl`.  
> If anyone on Firecrawl DevRel spots a v2 parameter or caching/rate-limit pattern we should highlight more clearly, ping me and I'll update it right away!

---

## 5. Community & Document Syndication Copy

### A. Hacker News — `Show HN` Submission

- **Title**:
  `Show HN: Twelve Pages – 113 free 12-page visual handbooks for AI & dev tools`
- **URL**:
  `https://twelve-pages.com`
- **First Comment (Post immediately after submitting)**:
  ```text
  Hi HN — over the past several months I've been building Twelve Pages (https://twelve-pages.com), an open-source library of 113 visual, 12-page handbooks across 14 ecosystems covering AI coding agents, MCP servers, local LLMs, Obsidian knowledge vaults, creative studios, and full-stack agent architectures.

  Why 12 pages? Official docs sprawl across hundreds of tabs, while short cheat sheets skip the architecture trade-offs and failure modes. Limiting every handbook to a strict 12-page US Letter layout forces brutal editing: mental model + annotated UI/CLI tour + vector architecture diagram + copy-paste config/prompt recipes + security & troubleshooting checklist.

  How it's built:
  - Every handbook is authored in dependency-free HTML + print CSS (`guides/<ecosystem>/<slug>/guide.html` + `style.css`) and compiled into both a responsive web edition and a 12-page US Letter PDF.
  - Zero logins, zero ads, zero newsletter popups. Code & tooling (`site/`, `mcp/`) are MIT; handbooks, SVG diagrams, and PDFs are CC-BY-4.0.
  - Agent-native endpoints: `/llms.txt`, `/guides/<eco>/<slug>.md` clean Markdown editions (plus `Accept: text/markdown` content negotiation), a zero-install Streamable HTTP MCP server (`https://twelve-pages.com/api/mcp`), and a stdio MCP server (`npx -y twelve-pages-mcp`) so you can query any guide inside Claude Code, Cursor, OpenCode, or VS Code.
  - Three free client-side tools: an `AGENTS.md` / `.cursor/rules` generator (/tools/agents-md-generator), a Local LLM VRAM & GGUF quantization calculator (/tools/local-llm-vram-calculator), and an AI `robots.txt` builder (/tools/ai-robots-txt-generator).

  GitHub repo (with all editable HTML/CSS sources & PDFs): https://github.com/Cwander83/ai-field-guides

  Would love critical feedback on technical accuracy, missing ecosystems, or any handbook where you think our architecture advice can be sharper.
  ```

---

### B. 5 Native Value-First Reddit Posts

> **Rule for Reddit**: Put real, standalone technical value directly in the body of the post so readers get 100% utility without clicking anything, and include the `twelve-pages.com` link cleanly at the bottom as an optional deep-dive resource.

#### 1. `r/ObsidianMD`
- **Title**: `6 architectural patterns that stopped AI agents from polluting my Obsidian vault (Bases, _inbox/ quarantine, and AGENTS.md)`
- **Body**:
  ```markdown
  After months of running Claude Desktop, Claude Code, and local models against a live Obsidian 1.15 vault, the biggest mistake I made early on was letting agents write directly into evergreen folders. Here are the 6 guardrails that made the setup genuinely reliable:

  1. **Strict `_inbox/` Quarantine Folder**: Agents can read `10-Projects/` and `20-Evergreen/`, but all automated captures (Web Clipper, voice memos, daily briefings) write *only* to `00-_inbox/` with `status: unreviewed` YAML frontmatter.
  2. **A Root `AGENTS.md` Vault Constitution**: Define exact frontmatter keys (`tags`, `created`, `source`, `aliases`), forbid inline HTML where pure Markdown works, and require `[[WikiLinks]]` over brittle relative paths.
  3. **Native `.base` Views Over Fragile Regex Queries**: Have agents generate clean Obsidian 1.15 `.base` YAML filters against standardized frontmatter schemas rather than mutating complex DataviewJS blocks.
  4. **JSON Canvas (`.canvas`) for Architecture Synthesis**: Asking an agent to emit valid `.canvas` node/edge JSON is an underrated way to turn 15 research notes into a spatial map you can rearrange by hand.
  5. **Privacy Exclusion Zones**: Keep private journals/credentials outside the MCP/Cowork mount path (or block via `.claudeignore` / read-only OS permissions)—prompt rules alone aren't a security boundary against indirect prompt injection from web clips.
  6. **Obsidian Sync + Git Split**: Let Obsidian Sync handle instant mobile/desktop edits while a scheduled Git commit snapshots clean restore points before running bulk agent refactors.

  If you want the full visual diagrams, Web Clipper templates, and `.base` / `.canvas` schemas, I compiled all 6 workflows into free, ad-free 12-page visual handbooks (web reader + downloadable PDFs, CC-BY-4.0):
  https://twelve-pages.com/topics/obsidian
  ```

#### 2. `r/ClaudeAI`
- **Title**: `Practical breakdown of CLAUDE.md vs SKILL.md vs MCP (and how to stop blowing 40k tokens before your first prompt)`
- **Body**:
  ```markdown
  One of the most common context-bloat traps in Claude Code and Claude Desktop right now is stuffing every workflow playbook into root `CLAUDE.md` and mounting 12 MCP servers at startup. Here is the clean 3-layer split that keeps baseline context lean:

  - **Layer 1 — `CLAUDE.md` / `AGENTS.md` (< 150 lines, always loaded)**: Only repo-wide invariants that apply to *every* task: build/test commands, directory boundaries, typecheck gates, and banned patterns.
  - **Layer 2 — `SKILL.md` Progressive Disclosure (loaded on demand)**: Domain playbooks (DB migrations, PR review checklists, Remotion video specs, security audits) belong in `.claude/skills/<name>/SKILL.md`. Claude only sees the short YAML `name` + `description` until a task actually triggers the skill.
  - **Layer 3 — Scoped MCP Servers (live external state & actions)**: Reserve MCP for live external I/O (Postgres inspection, browser DevTools traces, Linear issues) rather than static documentation—or wrap MCP usage inside a `SKILL.md` ("Skills over MCP") so tool outputs follow deterministic rules.

  Two extra habits that compound fast:
  - Use `/btw` or `/fork` for side questions instead of polluting your main implementation thread.
  - For unattended `/goal` loops, always wire a deterministic exit command (unit test + typecheck + lint) rather than letting the model self-grade "done."

  I put together a set of free 12-page visual handbooks (with vector diagrams + printable PDFs, no login/ads) covering Claude Code Mods, Skills, Autonomous Loops, Coordinator Projects, and Managed Agents here:
  - Claude Handbooks Hub: https://twelve-pages.com/topics/claude
  - Free interactive `AGENTS.md` / `CLAUDE.md` Generator: https://twelve-pages.com/tools/agents-md-generator
  ```

#### 3. `r/LocalLLaMA`
- **Title**: `The two silent killers of local coding harnesses with Ollama (`num_ctx` truncation + KV-cache VRAM spikes) — plus a free VRAM math calculator`
- **Body**:
  ```markdown
  When people try wiring local weights (`localhost:11434/v1`) into OpenCode, Aider, Cline, or Roo Code and conclude "this 32B model forgot my entire repo," 80% of the time it isn't the weights—it's two silent config defaults:

  1. **The Default `num_ctx` 2048/4096 Truncation Trap**: Coding harnesses routinely send 12k–28k tokens of system prompts + repo maps + file diffs. If your Ollama `Modelfile` doesn't explicitly set `PARAMETER num_ctx 32768` (or pass it via API options), Ollama silently drops the top of the prompt—which happens to be your system rules and repo map!
  2. **Unquantized KV Cache Eating Unified Memory / VRAM**: Doubling context from 8k to 32k on a dense model spikes KV-cache memory fast, especially with `OLLAMA_NUM_PARALLEL > 1`. Enabling Flash Attention + quantized KV cache (`q8_0`) often saves 25–40% of context memory with negligible coding quality loss while keeping `OLLAMA_NUM_PARALLEL=1` for single-user IDE latency.

  Quick hybrid pattern that works remarkably well on 24GB–64GB machines:
  - Route architectural planning (`Plan` / `/architect`) to a frontier cloud model (or deep-reasoning model), and route deterministic file edits, commit messages, and test runs to a fast local Q4_K_M / MLX coder.

  If you want to run exact memory numbers before pulling weights, I built a free client-side **Local LLM VRAM & Quantization Calculator** + two free 12-page visual handbooks on Ollama Modelfiles, Tool Calling, and Local Coding Harnesses (zero ads, no email gate):
  - VRAM Calculator: https://twelve-pages.com/tools/local-llm-vram-calculator
  - Ollama Local Coding Handbook: https://twelve-pages.com/guides/open-harnesses/ollama-local-coding-and-harnesses
  ```

#### 4. `r/cursor`
- **Title**: `Keeping `.cursor/rules`, `AGENTS.md`, and MCP configs portable when teammates switch between Cursor, Claude Code, and VS Code`
- **Body**:
  ```markdown
  On mixed-editor teams—where half the engineers live in Cursor Composer/Agents and the other half use Claude Code, Codex CLI, or Cline/Roo—maintaining three divergent instruction files guarantees drift within two weeks.

  Here is the single-source layout that keeps agent behavior identical across editors:
  1. **Root `AGENTS.md` as the Canonical Repo Constitution**: Cursor, Claude Code (via `@AGENTS.md` import in `CLAUDE.md`), Codex, Windsurf, OpenCode, and Cline all read `AGENTS.md`. Keep exact build/test commands, architecture boundaries, and code conventions here.
  2. **Glob-Scoped `.cursor/rules/*.mdc` Only for File-Specific Triggers**: Instead of giant always-on `.mdc` files, use thin glob-matched rules (`globs: ["src/db/**/*.ts"]`) for migration safety or UI component tokens so Composer only pays token cost when touching those paths.
  3. **Portable `.agents/skills/<skill>/SKILL.md` Playbooks**: Store multi-step workflows (release notes, DB schema checks, E2E debugging) as modular `SKILL.md` files referenced from `AGENTS.md`.
  4. **Parallel Git Worktrees for Background/Cloud Agents**: Never run two multi-file Composer/agent sessions on the same working tree—isolate ports, `.env.test`, and branches per worktree.

  To save boilerplate setup on new repos, I built a free browser-based **`AGENTS.md` & `.cursor/rules` Generator** along with 12-page visual handbooks on Cursor Mastery and Cross-IDE Portability (free web reader + PDF, zero sign-ups):
  - Generator Tool: https://twelve-pages.com/tools/agents-md-generator
  - Cursor 12-Page Handbook: https://twelve-pages.com/guides/ai-ides/cursor-mastery-composer-rules-and-agents
  - Cross-IDE Comparison Matrix: https://twelve-pages.com/compare/cursor-vs-windsurf-vs-cline
  ```

#### 5. `r/n8n`
- **Title**: `5 production guardrails that keep n8n AI workflows from burning API budget or double-firing webhooks`
- **Body**:
  ```markdown
  Building an n8n AI agent demo takes 15 minutes; keeping it from hallucinating tool calls or burning $200 overnight on a retry storm takes a few deterministic architecture habits:

  1. **Deterministic Pre-LLM Router First**: Never invoke an LLM node just to classify obvious webhook payloads, spam, or empty diffs. Put a zero-cost `Switch` / `IF` + SHA-256 idempotency check in front of every AI Agent node.
  2. **Strict Max-Iterations + Spend Circuit Breakers**: Cap `maxIterations` on tool-calling Agent nodes (e.g., 5–8 steps) and track rolling token/execution counts in Postgres/Redis so runaway loops trip an alert instead of retrying indefinitely.
  3. **Structured JSON Schema Output Parsers**: Enforce typed JSON schemas before passing LLM output to downstream HTTP/SQL nodes—never regex-parse prose into database writes.
  4. **Human-in-the-Loop Wait Nodes for High-Blast-Radius Actions**: Any external email send, refund, or destructive write should pause on an n8n `Wait` / Slack approval webhook with a signed payload and timeout fallback.
  5. **Read-Only Scoped Credentials for MCP & SQL Tools**: Give your agent's Postgres/MCP connection a dedicated `SELECT`-only database role rather than reusing your app's admin connection string.

  I put together a free, illustrated 12-page visual handbook on **Visual AI Workflows with n8n & Make** (complete with node architecture diagrams, circuit-breaker recipes, and a printable PDF—zero email gates or ads):
  - Handbook: https://twelve-pages.com/guides/desktop-and-os/visual-ai-workflows-n8n-and-make
  - n8n vs Make Engineering Matrix: https://twelve-pages.com/compare/n8n-vs-make-for-ai-agents
  ```

---

### C. SlideShare / Scribd & Gumroad `$0` Free Bundle Copy

Uploading the 12-page US Letter PDFs to **SlideShare / Scribd** creates high-Domain-Rating document embeds and Google Image/Document rankings, while **`$0+` free Gumroad packs** drive organic Gumroad Discover downloads with canonical links back to `https://twelve-pages.com`.

#### SlideShare / Scribd Upload Template (Per PDF)
- **Title Format**: `<Guide Title> — Complete 12-Page Visual Handbook (2026 Edition)`
- **Description Template**:
  ```text
  Read the always-updated interactive web edition, copyable prompt formulas, and 110+ sibling handbooks free at: https://twelve-pages.com/guides/<ecosystem>/<slug>

  This self-contained 12-page visual handbook covers:
  • Core mental model, annotated UI & CLI tour, and setup quickstart
  • Full-bleed vector architecture diagram and production workflow patterns
  • Copy-paste prompt formulas, configuration templates, and security/troubleshooting checklists

  Explore all 14 AI & developer ecosystems, 15 head-to-head tool comparisons, and free developer calculators at https://twelve-pages.com (Licensed CC-BY-4.0).
  ```
- **Tags**: `artificial-intelligence`, `ai-agents`, `software-engineering`, `mcp`, `developer-tools`, `twelve-pages`

#### Gumroad `$0+` Free Ecosystem Bundle Listing
- **Product Name**: `Twelve Pages: The Complete Visual AI & Agent Engineering Handbook Library (113 x 12-Page PDFs)`
- **Price**: `$0` (Suggested `$0+` / Free Download — zero friction)
- **Product Summary**:
  ```markdown
  **113 magazine-grade, 12-page visual handbooks (1,356 illustrated pages)** across 14 ecosystems covering modern AI coding agents, MCP servers, Claude, Google AI, OpenAI, Vercel, Obsidian Second Brains, local LLMs, and production agent engineering.

  Every handbook is strictly edited to **12 illustrated US Letter pages**—combining custom vector architecture diagrams, annotated workflows, copy-paste `AGENTS.md` / `SKILL.md` / MCP configs, and troubleshooting cheat sheets.

  **What's Included ($0 Free Download + Live Web Access):**
  - Curated ecosystem ZIP bundles of print-ready 12-page PDFs (`CC-BY-4.0`)
  - Direct access to the live, searchable web reader at **https://twelve-pages.com**
  - 15 head-to-head AI stack comparison matrices (**https://twelve-pages.com/compare**)
  - Free interactive developer tools (**https://twelve-pages.com/tools**): `AGENTS.md` Generator, AI `robots.txt` Builder, and Local LLM VRAM Calculator
  - Official MCP Server (zero-install Streamable HTTP at `https://twelve-pages.com/api/mcp` or `npx -y twelve-pages-mcp`) & open-source HTML/CSS sources on GitHub (`https://github.com/Cwander83/ai-field-guides`)
  ```

---

### D. 4-Week LinkedIn 12-Page PDF Carousel Calendar (Mon / Wed / Fri)

> **Why LinkedIn Native PDF Carousels Outperform Everything Else**: LinkedIn renders uploaded multi-page PDFs as swipeable native document carousels with massive dwell-time weighting—and every Twelve Pages handbook is **already an exact 12-page illustrated PDF** (`guides/<eco>/<slug>/*.pdf`). Upload the PDF directly as a LinkedIn Document Post, keep external links out of the main post body (so feed reach isn't throttled), and drop the canonical `https://twelve-pages.com/guides/...` URL in the **first comment**!

| Week / Day | Carousel Hook Headline (Post Body Lead) | Upload PDF (`guides/...`) | First-Comment Canonical Link |
| :--- | :--- | :--- | :--- |
| **W1 · Mon** | Most teams write 800-line prompt files that confuse their coding agents. Here is the 12-page blueprint for portable `AGENTS.md`, `SKILL.md` & shared MCP across Cursor, Claude Code, and VS Code: | `guides/ai-ides/cross-ide-agents-md-skills-and-mcp/Cross_IDE_AGENTS_md_SKILL_md_and_MCP_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/ai-ides/cross-ide-agents-md-skills-and-mcp` (+ `/tools/agents-md-generator`) |
| **W1 · Wed** | Building a toy MCP server takes 20 minutes. Making it survive OAuth 2.1, schema validation, and untrusted inputs takes real architecture. Swipe through our 12-page Production MCP handbook: | `guides/agent-engineering/building-production-mcp-servers/Building_Production_MCP_Servers_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/agent-engineering/building-production-mcp-servers` |
| **W1 · Fri** | Turning a flat Obsidian vault into an AI-native Second Brain without letting agents wreck your notes—here is the complete 12-page Desktop AI Agents + Obsidian 1.15 handbook: | `guides/obsidian/obsidian-desktop-ai-agents/Obsidian_and_Desktop_AI_Agents_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/obsidian/obsidian-desktop-ai-agents` |
| **W2 · Mon** | Running parallel coding agents on one working directory is a guaranteed merge-conflict disaster. Here is the 12-page visual guide to Git Worktrees & Parallel Agent Safety: | `guides/agent-engineering/git-worktrees-and-parallel-safety/Git_Worktrees_and_Parallel_Agent_Safety_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/agent-engineering/git-worktrees-and-parallel-safety` |
| **W2 · Wed** | Microsoft Copilot Agent Mode (`=PY()`) vs. Claude in Excel: how to build auditable multi-tab financial models without silent formula hallucinations (12-page visual guide): | `guides/desktop-and-os/ai-agents-in-excel-copilot-and-claude/AI_Agents_in_Excel_Copilot_and_Claude_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/desktop-and-os/ai-agents-in-excel-copilot-and-claude` (+ `/compare/copilot-vs-claude-in-excel`) |
| **W2 · Fri** | How to win citations in ChatGPT Search, Perplexity, and Google AI Overviews using Answer-First prose capsules, JSON-LD, and `/llms.txt`—full 12-page GEO playbook: | `guides/visibility-and-workflows/geo-and-ai-search-visibility/Generative_Engine_Optimization_and_AI_Visibility_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/visibility-and-workflows/geo-and-ai-search-visibility` (+ `/tools/ai-robots-txt-generator`) |
| **W3 · Mon** | Vibe-checks are not an engineering deployment gate. Here is the 12-page handbook on AI Evals, Golden Datasets, and CI Regression Testing with Promptfoo: | `guides/agent-engineering/ai-evals-and-regression-testing/AI_Evals_and_Regression_Testing_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/agent-engineering/ai-evals-and-regression-testing` |
| **W3 · Wed** | How to run local coding models with Ollama without falling into the silent `num_ctx` truncation trap—complete 12-page Local Coding & Hybrid Harnesses guide: | `guides/open-harnesses/ollama-local-coding-and-harnesses/Ollama_Local_Coding_and_Harnesses_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/open-harnesses/ollama-local-coding-and-harnesses` (+ `/tools/local-llm-vram-calculator`) |
| **W3 · Fri** | Turning coding agents (Claude Code, Cursor, Codex) into deterministic React motion-graphics studios with Remotion—swipe through the 12-page visual guide: | `guides/creative-media/remotion-and-coding-agents-programmatic-video/Remotion_and_Coding_Agents_Programmatic_Video_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/creative-media/remotion-and-coding-agents-programmatic-video` |
| **W4 · Mon** | Indirect prompt injection and poisoned MCP tools are the SQLi of 2026. Here is our 12-page Agent Security & OWASP Agentic Top 10 defense handbook: | `guides/agent-engineering/prompt-injection-and-agent-security/Prompt_Injection_and_Agent_Security_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/agent-engineering/prompt-injection-and-agent-security` |
| **W4 · Wed** | Messy PDFs and JS-heavy sites ruin RAG before embeddings even run. Swipe through the 12-page handbook on Docling, Crawl4AI & Firecrawl v2 ingestion pipelines: | `guides/agent-engineering/ai-document-and-web-scraping-pipelines/AI_Document_and_Web_Scraping_Pipelines_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/agent-engineering/ai-document-and-web-scraping-pipelines` (+ `/compare/docling-vs-crawl4ai-vs-firecrawl`) |
| **W4 · Fri** | Zero-hallucination analytics over CSVs, Parquet lakes, and warehouses using DuckDB 2.0, MotherDuck & read-only SQL agent loops (full 12-page handbook): | `guides/cloud-data-and-commerce/ai-data-analysis-duckdb-and-sql-agents/AI_Data_Analysis_DuckDB_and_SQL_Agents_Complete_How_To_Guide.pdf` | `https://twelve-pages.com/guides/cloud-data-and-commerce/ai-data-analysis-duckdb-and-sql-agents` |
