import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_NAME = 'twelve-pages-mcp';
const SERVER_TITLE = 'Twelve Pages Handbooks MCP Server';
const SERVER_VERSION = '1.1.0';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FETCH_TIMEOUT_MS = 12_000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT_CANDIDATE = path.resolve(SITE_ROOT, '..');

const CANONICAL_ORIGIN = (process.env.TWELVE_PAGES_ORIGIN ?? 'https://twelve-pages.com')
  .trim()
  .replace(/\/+$/, '');

const INLINE_HTML_TAG_RE =
  /<\/?(?:code|span|strong|b|em|i|u|mark|small|kbd|samp|sub|sup|a|font|wbr)(?:\s[^>]*)?>/gi;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'that',
  'this',
  'how',
  'use',
  'using',
  'guide',
  'guides',
  'handbook',
  'handbooks',
]);

const TOOL_DEFINITIONS = [
  {
    name: 'list_handbooks',
    title: 'List Twelve Pages Handbooks',
    description:
      'List visual 12-page AI, developer, and creative studio handbooks from Twelve Pages (twelve-pages.com), optionally filtered by ecosystem topic ID.',
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description:
            'Optional ecosystem ID filter (e.g. "claude", "google", "openai", "vercel", "agent-engineering", "obsidian", "creative-media", "visibility-and-workflows", "open-harnesses", "desktop-and-os", "product-and-design", "cloud-data-and-commerce", "ai-ides", "t3-code").',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 150,
          default: 25,
          description: 'Maximum number of handbooks to return (default 25, max 150).',
        },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'List Twelve Pages Handbooks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'search_handbooks',
    title: 'Search Twelve Pages Handbooks',
    description:
      'Search across 113+ Twelve Pages 12-page handbooks by keyword, tool name, architecture pattern, or workflow across titles, subtitles, tags, takeaways, and 11-chapter outlines.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: 1,
          description:
            'Search query (e.g. "MCP", "T3 Code", "Cursor rules", "Obsidian Second Brain", "LiveKit voice", "Supabase pgvector").',
        },
        topic: {
          type: 'string',
          description:
            'Optional ecosystem ID filter (e.g. "claude", "agent-engineering", "ai-ides", "t3-code").',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 8,
          description: 'Maximum number of top-ranked handbooks to return (default 8, max 50).',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: {
      title: 'Search Twelve Pages Handbooks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  {
    name: 'read_handbook',
    title: 'Read Twelve Pages Handbook',
    description:
      'Read the clean Markdown edition of a Twelve Pages 12-page handbook (in full or filtered to a single chapter 1-11), complete with canonical Web Edition, Comparisons, and Printable 12-Page PDF citations.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          minLength: 1,
          description:
            'Handbook ID ("<ecosystem>/<slug>", e.g. "claude/claude-meetings") or unique slug (e.g. "claude-meetings").',
        },
        chapter: {
          type: 'integer',
          minimum: 1,
          maximum: 11,
          description:
            'Optional chapter number (1-11) to return only the requested "## <chapter>." section instead of the entire handbook.',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: {
      title: 'Read Twelve Pages Handbook',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
];

const RESOURCE_DEFINITIONS = [
  {
    name: 'llms-txt-index',
    uri: 'twelve-pages://index/llms.txt',
    title: 'Twelve Pages Concise LLM Directory (llms.txt)',
    description:
      'Complete concise index of all 113+ Twelve Pages visual 12-page handbooks, canonical web links, clean Markdown endpoints, and printable PDFs.',
    mimeType: 'text/plain',
  },
  {
    name: 'topics-directory',
    uri: 'twelve-pages://topics/list',
    title: 'Twelve Pages Ecosystem Topic Hubs (14 Ecosystems)',
    description:
      'All 14 Twelve Pages AI, developer, and creative studio ecosystem topic hubs with handbook counts, descriptions, and canonical URLs.',
    mimeType: 'text/markdown',
  },
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'MCP-Protocol-Version',
};

let libraryCache = null;
let llmsTxtCache = null;
const markdownCache = new Map();

function getCached(entry) {
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) return null;
  return entry.value;
}

function resolveFetchOrigins(req) {
  const origins = [];
  if (process.env.TWELVE_PAGES_ORIGIN && process.env.TWELVE_PAGES_ORIGIN.trim()) {
    origins.push(process.env.TWELVE_PAGES_ORIGIN.trim().replace(/\/+$/, ''));
  }
  const rawHost = String(
    req?.headers?.['x-forwarded-host'] || req?.headers?.host || '',
  )
    .split(',')[0]
    .trim();
  if (
    rawHost &&
    !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(rawHost)
  ) {
    const proto = String(req?.headers?.['x-forwarded-proto'] || 'https')
      .split(',')[0]
      .trim();
    const dynamicOrigin = `${proto}://${rawHost}`.replace(/\/+$/, '');
    if (!origins.includes(dynamicOrigin)) {
      origins.push(dynamicOrigin);
    }
  }
  if (!origins.includes(CANONICAL_ORIGIN)) {
    origins.push(CANONICAL_ORIGIN);
  }
  if (!origins.includes('https://twelve-pages.com')) {
    origins.push('https://twelve-pages.com');
  }
  return origins;
}

function decodeHtmlEntities(input) {
  return String(input)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '...')
    .replace(/&bull;/gi, '•')
    .replace(/&middot;/gi, '·')
    .replace(/&rarr;/gi, '->')
    .replace(/&larr;/gi, '<-')
    .replace(/&trade;/gi, '™')
    .replace(/&reg;/gi, '®')
    .replace(/&copy;/gi, '©')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/gi, '&');
}

function stripTags(html) {
  return decodeHtmlEntities(
    String(html)
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<button[\s\S]*?<\/button>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function inlineHtmlToMarkdown(html) {
  const withoutNoise = String(html)
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner) => {
      const text = decodeHtmlEntities(
        String(inner)
          .replace(/<br\s*\/?>/gi, ' ')
          .replace(INLINE_HTML_TAG_RE, ''),
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) return '';
      return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``;
    })
    .replace(/<(?:strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner) => {
      const text = stripTags(inner);
      return text ? `**${text}**` : '';
    })
    .replace(/<(?:em|i)(?:\s[^>]*)?>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner) => {
      const text = stripTags(inner);
      return text ? `*${text}*` : '';
    })
    .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
      const label = stripTags(inner);
      const cleanHref = String(href).trim();
      if (!label) return '';
      if (!cleanHref || cleanHref.startsWith('#')) return label;
      const absHref = cleanHref.startsWith('/') ? `${CANONICAL_ORIGIN}${cleanHref}` : cleanHref;
      return `[${label}](${absHref})`;
    });

  return decodeHtmlEntities(withoutNoise.replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function htmlTableToMarkdown(tableHtml) {
  const rowMatches = [...String(tableHtml).matchAll(/<tr[\s\S]*?>([\s\S]*?)<\/tr>/gi)];
  const rows = [];
  for (const rowMatch of rowMatches) {
    const cellMatches = [
      ...rowMatch[1].matchAll(/<(?:th|td)(?:\s[^>]*)?>([\s\S]*?)<\/(?:th|td)>/gi),
    ];
    const cells = cellMatches.map((c) =>
      inlineHtmlToMarkdown(c[1]).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim(),
    );
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const pad = (r) => Array.from({ length: colCount }, (_, idx) => r[idx] ?? '');
  const header = pad(rows[0]);
  const sep = Array.from({ length: colCount }, () => '---');
  const body = rows.slice(1).map(pad);
  return [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

function parseGuideHtmlMetadata(html) {
  const sections = [
    ...String(html).matchAll(
      /<section\s+class=["']([^"']*\bpage\b[^"']*)["'][^>]*>([\s\S]*?)<\/section>/gi,
    ),
  ];
  const badges = [];
  const takeaways = [];
  const chapters = [];

  if (sections.length > 0) {
    const coverHtml = sections[0][2];
    for (const m of coverHtml.matchAll(
      /<span\s+class=["'][^"']*cover-badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
    )) {
      const badge = stripTags(m[1]);
      if (badge) badges.push(badge);
    }
    for (const m of coverHtml.matchAll(
      /<div\s+class=["'][^"']*cover-stat\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*(?=<div\s+class=["'][^"']*cover-stat|<\/div>)/gi,
    )) {
      const titleMatch = m[1].match(
        /<div\s+class=["'][^"']*cover-stat-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
      );
      const descMatch = m[1].match(
        /<div\s+class=["'][^"']*cover-stat-desc[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
      );
      const title = titleMatch ? stripTags(titleMatch[1]) : '';
      const description = descMatch ? stripTags(descMatch[1]) : '';
      if (title && description) {
        takeaways.push({ title, description });
      }
    }
  }

  const chapterSections = sections.filter((s) => !/\bcover\b/i.test(s[1]));
  chapterSections.forEach((sec, index) => {
    const number = index + 1;
    let body = sec[2];

    body = body.replace(/<div\s+class=["'][^"']*page-header[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    body = body.replace(
      /<h3[^>]*>\s*Quick Navigation\s*<\/h3>\s*<div\s+class=["'][^"']*toc-list[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
      '',
    );
    body = body.replace(/<div\s+class=["'][^"']*toc-list[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');

    let title = `Chapter ${number}`;
    const h2Match =
      body.match(/<h2[^>]*class=["'][^"']*page-title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i) ??
      body.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    if (h2Match) {
      title = stripTags(h2Match[1]) || title;
      body = body.replace(h2Match[0], '');
    }

    let summary = '';
    const leadMatch = body.match(/<p[^>]*class=["'][^"']*page-lead[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
    if (leadMatch) {
      summary = stripTags(leadMatch[1]);
      body = body.replace(leadMatch[0], '');
    }

    chapters.push({ number, title, summary, bodyHtml: body });
  });

  return { badges, takeaways, chapters };
}

function chapterBodyHtmlToMarkdown(bodyHtml) {
  const cleaned = String(bodyHtml)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .replace(
      /<div\s+class=["'][^"']*(?:copyable-bar|cell-copy-actions|copy-tip|ui-tour-scroll-hint)[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
      '',
    );

  const blocks = [];
  const tokenRegex =
    /<(pre|table|ul|ol|h2|h3|h4|p|blockquote)(?:\s[^>]*)?>([\s\S]*?)<\/\1>|<div\s+class=["'][^"']*(?:card-title|callout-title)[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;

  for (const match of cleaned.matchAll(tokenRegex)) {
    const tag = (match[1] ?? '').toLowerCase();
    const inner = match[2] ?? '';
    const cardTitleInner = match[3];

    if (cardTitleInner !== undefined) {
      const heading = inlineHtmlToMarkdown(cardTitleInner);
      if (heading) blocks.push(`#### ${heading}`);
      continue;
    }

    if (tag === 'pre') {
      const rawInner = inner.replace(/<br\s*\/?>/gi, '\n').replace(INLINE_HTML_TAG_RE, '');
      const code = decodeHtmlEntities(rawInner)
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.replace(/[ \t]+$/g, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (code) {
        const fence = code.includes('```') ? '````' : '```';
        blocks.push(`${fence}\n${code}\n${fence}`);
      }
      continue;
    }

    if (tag === 'table') {
      const tableMd = htmlTableToMarkdown(match[0]);
      if (tableMd) blocks.push(tableMd);
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = [...inner.matchAll(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi)];
      const lines = [];
      items.forEach((item, idx) => {
        const text = inlineHtmlToMarkdown(item[1]).replace(/\s+/g, ' ').trim();
        if (text) {
          lines.push(tag === 'ol' ? `${idx + 1}. ${text}` : `- ${text}`);
        }
      });
      if (lines.length > 0) blocks.push(lines.join('\n'));
      continue;
    }

    if (tag === 'h2' || tag === 'h3') {
      const heading = inlineHtmlToMarkdown(inner);
      if (heading) blocks.push(`### ${heading}`);
      continue;
    }

    if (tag === 'h4') {
      const heading = inlineHtmlToMarkdown(inner);
      if (heading) blocks.push(`#### ${heading}`);
      continue;
    }

    if (tag === 'blockquote') {
      const text = inlineHtmlToMarkdown(inner);
      if (text) blocks.push(`> ${text}`);
      continue;
    }

    if (tag === 'p') {
      const text = inlineHtmlToMarkdown(inner);
      if (text) blocks.push(text);
    }
  }

  if (blocks.length === 0) {
    return inlineHtmlToMarkdown(cleaned);
  }

  return blocks.join('\n\n');
}

function convertGuideHtmlToMarkdown(handbook, html) {
  const parsed = parseGuideHtmlMetadata(html);
  const lines = [
    `# ${handbook.title}`,
    '',
    `> ${handbook.subtitle}`,
    '',
    `- **Topic:** [${handbook.ecosystemTitle}](${CANONICAL_ORIGIN}/topics/${handbook.ecosystem})`,
    `- **Web Edition:** ${handbook.webUrl}`,
    `- **Printable 12-Page PDF:** ${handbook.pdfUrl}`,
    `- **Version:** v${handbook.version} (Updated ${handbook.updated})`,
    `- **Pages:** ${handbook.pages} pages`,
  ];

  if (handbook.tags.length > 0) {
    lines.push(`- **Tags:** ${handbook.tags.join(' · ')}`);
  }
  lines.push('');

  if (parsed.takeaways.length > 0) {
    lines.push('## Core Takeaways', '');
    for (const item of parsed.takeaways) {
      lines.push(`- **${item.title}:** ${item.description}`);
    }
    lines.push('');
  }

  for (const ch of parsed.chapters) {
    lines.push(`## ${ch.number}. ${ch.title}`, '');
    if (ch.summary) {
      lines.push(ch.summary, '');
    }
    const bodyMd = chapterBodyHtmlToMarkdown(ch.bodyHtml);
    if (bodyMd) {
      lines.push(bodyMd, '');
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function resolveLocalPaths() {
  const explicitRepo = process.env.TWELVE_PAGES_LOCAL_REPO?.trim();
  const repoCandidates = [];
  if (explicitRepo) {
    repoCandidates.push(path.resolve(process.cwd(), explicitRepo));
    repoCandidates.push(path.resolve(SITE_ROOT, explicitRepo));
  }
  repoCandidates.push(REPO_ROOT_CANDIDATE);
  repoCandidates.push(process.cwd());

  let localRepoRoot = null;
  for (const candidate of repoCandidates) {
    if (fs.existsSync(path.join(candidate, 'catalog.json'))) {
      localRepoRoot = candidate;
      break;
    }
  }

  const distCandidates = [
    path.join(SITE_ROOT, 'dist'),
    localRepoRoot ? path.join(localRepoRoot, 'site', 'dist') : null,
    path.join(process.cwd(), 'dist'),
    path.join(process.cwd(), 'site', 'dist'),
  ].filter(Boolean);

  let localDistDir = null;
  for (const candidate of distCandidates) {
    if (fs.existsSync(path.join(candidate, 'llms-full.txt'))) {
      localDistDir = candidate;
      break;
    }
  }

  return { localRepoRoot, localDistDir };
}

function parseLlmsFullTxt(text) {
  const topics = [];
  const handbooks = [];
  const lines = String(text).split(/\r?\n/);

  let currentTopic = null;
  let currentGuide = null;
  let mode = 'none';

  const flushGuide = () => {
    if (currentGuide && currentGuide.id && currentGuide.title) {
      handbooks.push({
        id: currentGuide.id,
        ecosystem: currentGuide.ecosystem ?? 'general',
        ecosystemTitle: currentGuide.ecosystemTitle ?? 'Twelve Pages',
        slug: currentGuide.slug ?? currentGuide.id,
        title: currentGuide.title,
        subtitle: currentGuide.subtitle ?? '',
        webUrl: `${CANONICAL_ORIGIN}/guides/${currentGuide.id}`,
        markdownUrl: `${CANONICAL_ORIGIN}/guides/${currentGuide.id}.md`,
        pdfUrl: currentGuide.pdfUrl
          ? currentGuide.pdfUrl.replace(/^https?:\/\/[^/]+/i, CANONICAL_ORIGIN)
          : `${CANONICAL_ORIGIN}/guides/${currentGuide.id}`,
        pages: currentGuide.pages ?? 12,
        version: currentGuide.version ?? '1.0',
        updated: currentGuide.updated ?? '2026-12',
        tags: currentGuide.tags ?? [],
        takeaways: currentGuide.takeaways ?? [],
        chapters: currentGuide.chapters ?? [],
      });
    }
    currentGuide = null;
    mode = 'none';
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    const h2Match = line.match(/^##\s+(.+?)(?:\s+\(\d+\s+Handbooks?\))?\s*$/i);
    if (h2Match) {
      flushGuide();
      const rawTitle = h2Match[1].trim();
      const slugId = rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      currentTopic = {
        id: slugId,
        title: rawTitle,
        description: '',
        topicUrl: `${CANONICAL_ORIGIN}/topics/${slugId}`,
      };
      topics.push(currentTopic);
      continue;
    }

    if (currentTopic && !currentGuide) {
      const topicHubMatch = line.match(/^Topic Hub:\s*(\S+)/i);
      if (topicHubMatch) {
        const rawUrl = topicHubMatch[1].trim();
        const idMatch = rawUrl.match(/\/topics\/([^/?#]+)/);
        if (idMatch) {
          currentTopic.id = idMatch[1].replace(/\.md$/i, '');
          currentTopic.topicUrl = `${CANONICAL_ORIGIN}/topics/${currentTopic.id}`;
        }
        continue;
      }
      if (line.trim() && !line.startsWith('#') && !line.startsWith('- ') && !line.startsWith('> ')) {
        currentTopic.description = currentTopic.description
          ? `${currentTopic.description} ${line.trim()}`
          : line.trim();
        continue;
      }
    }

    const h3Match = line.match(/^###\s+(.+)$/);
    if (h3Match) {
      flushGuide();
      currentGuide = {
        title: h3Match[1].trim(),
        ecosystem: currentTopic?.id ?? 'general',
        ecosystemTitle: currentTopic?.title ?? 'Twelve Pages',
        tags: [],
        takeaways: [],
        chapters: [],
      };
      continue;
    }

    if (!currentGuide) continue;

    if (line.startsWith('> ') && !currentGuide.subtitle) {
      currentGuide.subtitle = line.slice(2).trim();
      continue;
    }

    const webMatch = line.match(/^- Web:\s*(\S+)/);
    if (webMatch) {
      const url = webMatch[1].trim();
      const guideMatch = url.match(/\/guides\/([^/]+)\/([^/?#]+)/);
      if (guideMatch) {
        currentGuide.ecosystem = guideMatch[1];
        currentGuide.slug = guideMatch[2].replace(/\.md$/i, '');
        currentGuide.id = `${currentGuide.ecosystem}/${currentGuide.slug}`;
      }
      continue;
    }

    const pdfMatch = line.match(/^- PDF:\s*(\S+)/);
    if (pdfMatch) {
      currentGuide.pdfUrl = pdfMatch[1].trim();
      continue;
    }

    const verMatch = line.match(
      /^- Version:\s*v?([^\s|]+)\s*\|\s*Updated:\s*([^\s|]+)\s*\|\s*Pages:\s*(\d+)/i,
    );
    if (verMatch) {
      currentGuide.version = verMatch[1].trim();
      currentGuide.updated = verMatch[2].trim();
      currentGuide.pages = Number.parseInt(verMatch[3], 10) || 12;
      continue;
    }

    const tagsMatch = line.match(/^- Tags:\s*(.+)$/);
    if (tagsMatch) {
      currentGuide.tags = tagsMatch[1]
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      continue;
    }

    if (/^- Core Takeaways:/i.test(line)) {
      mode = 'takeaways';
      continue;
    }

    if (/^- Chapters:/i.test(line)) {
      mode = 'chapters';
      continue;
    }

    if (mode === 'takeaways') {
      const tkMatch = line.match(/^\s+-\s+([^:]+):\s*(.+)$/);
      if (tkMatch) {
        currentGuide.takeaways.push({
          title: tkMatch[1].trim(),
          description: tkMatch[2].trim(),
        });
        continue;
      }
    }

    if (mode === 'chapters') {
      const chMatch = line.match(/^\s+(\d+)\.\s+(.+)$/);
      if (chMatch) {
        const number = Number.parseInt(chMatch[1], 10);
        const rest = chMatch[2].trim();
        const dashIdx = rest.indexOf(' — ');
        const title = dashIdx >= 0 ? rest.slice(0, dashIdx).trim() : rest;
        const summary = dashIdx >= 0 ? rest.slice(dashIdx + 3).trim() : '';
        currentGuide.chapters.push({ number, title, summary });
        continue;
      }
    }
  }

  flushGuide();
  return { topics, handbooks };
}

function mergeFeedItems(handbooks, feedJsonText) {
  try {
    const feed = JSON.parse(feedJsonText);
    const byId = new Map(handbooks.map((h) => [h.id, h]));

    for (const item of feed.items ?? []) {
      const url = item.url ?? item.id ?? '';
      const match = url.match(/\/guides\/([^/]+)\/([^/?#]+)/);
      if (!match) continue;
      const ecosystem = match[1];
      const slug = match[2].replace(/\.md$/i, '');
      const id = `${ecosystem}/${slug}`;

      const pdfAttachment = item.attachments?.find((a) => a.mime_type === 'application/pdf')?.url;
      const feedTags = (item.tags ?? []).map((t) => t.trim()).filter(Boolean);

      const existing = byId.get(id);
      if (existing) {
        const seen = new Set(existing.tags.map((t) => t.toLowerCase()));
        for (const tag of feedTags) {
          if (!seen.has(tag.toLowerCase())) {
            seen.add(tag.toLowerCase());
            existing.tags.push(tag);
          }
        }
        if (pdfAttachment) {
          existing.pdfUrl = pdfAttachment.replace(/^https?:\/\/[^/]+/i, CANONICAL_ORIGIN);
        }
      } else {
        const ecosystemTitle = feedTags[0] ?? ecosystem;
        const entry = {
          id,
          ecosystem,
          ecosystemTitle,
          slug,
          title: item.title ?? slug,
          subtitle: item.summary ?? '',
          webUrl: `${CANONICAL_ORIGIN}/guides/${id}`,
          markdownUrl: `${CANONICAL_ORIGIN}/guides/${id}.md`,
          pdfUrl: pdfAttachment
            ? pdfAttachment.replace(/^https?:\/\/[^/]+/i, CANONICAL_ORIGIN)
            : `${CANONICAL_ORIGIN}/guides/${id}/${slug}.pdf`,
          pages: 12,
          version: '1.0',
          updated: item.date_modified ? item.date_modified.slice(0, 7) : '2026-12',
          tags: feedTags.slice(1),
          takeaways: [],
          chapters: [],
        };
        handbooks.push(entry);
        byId.set(id, entry);
      }
    }
  } catch {
    // Ignore optional feed parse failure
  }
}

function loadFromLocalRepo(repoRoot, localDistDir) {
  const catalogPath = path.join(repoRoot, 'catalog.json');
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  const topicMap = new Map();
  const topics = (raw.categories ?? []).map((cat) => {
    const topic = {
      id: cat.id,
      title: cat.title,
      description: cat.description ?? '',
      topicUrl: `${CANONICAL_ORIGIN}/topics/${cat.id}`,
    };
    topicMap.set(cat.id, topic);
    return topic;
  });

  const handbooks = (raw.guides ?? []).map((g) => {
    const [ecoFromId, slugFromId] = String(g.id).split('/');
    const ecosystem = g.category || ecoFromId;
    const slug = slugFromId || g.id;
    const sourceDir = g.source_dir || `guides/${ecosystem}/${slug}`;
    const guideHtmlPath = path.join(repoRoot, sourceDir, 'guide.html');

    let extraBadges = [];
    let takeaways = [];
    let chapters = [];

    if (fs.existsSync(guideHtmlPath)) {
      const html = fs.readFileSync(guideHtmlPath, 'utf8');
      const meta = parseGuideHtmlMetadata(html);
      extraBadges = meta.badges;
      takeaways = meta.takeaways;
      chapters = meta.chapters.map(({ number, title, summary }) => ({
        number,
        title,
        summary,
      }));
    }

    const mergedTags = [];
    const seenTags = new Set();
    for (const tag of [...(g.tags ?? []), ...extraBadges]) {
      const clean = String(tag).trim();
      const key = clean.toLowerCase();
      if (clean && !seenTags.has(key)) {
        seenTags.add(key);
        mergedTags.push(clean);
      }
    }

    const pdfRel = String(g.pdf || `${sourceDir}/${slug}.pdf`).replace(/^\/+/, '');

    return {
      id: g.id,
      ecosystem,
      ecosystemTitle: topicMap.get(ecosystem)?.title ?? ecosystem,
      slug,
      title: g.title,
      subtitle: g.subtitle,
      webUrl: `${CANONICAL_ORIGIN}/guides/${g.id}`,
      markdownUrl: `${CANONICAL_ORIGIN}/guides/${g.id}.md`,
      pdfUrl: `${CANONICAL_ORIGIN}/${pdfRel}`,
      pages: g.pages ?? 12,
      version: g.version ?? '1.0',
      updated: g.updated ?? '2026-12',
      tags: mergedTags,
      takeaways,
      chapters,
      sourceDir,
    };
  });

  return {
    topics,
    handbooks,
    localRepoRoot: repoRoot,
    localDistDir,
  };
}

async function fetchTextFromOrigins(origins, pathname, accept) {
  let lastError = null;
  for (const origin of origins) {
    const url = `${origin}${pathname}`;
    try {
      const response = await fetch(url, {
        headers: {
          Accept: accept,
          'User-Agent': `${SERVER_NAME}/${SERVER_VERSION} (+https://twelve-pages.com/mcp)`,
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText} fetching ${url}`);
      }
      return await response.text();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${pathname}`);
}

async function getLibraryIndex(req) {
  const cached = getCached(libraryCache);
  if (cached) return cached;

  const { localRepoRoot, localDistDir } = resolveLocalPaths();

  if (localDistDir) {
    const llmsFullPath = path.join(localDistDir, 'llms-full.txt');
    const parsed = parseLlmsFullTxt(fs.readFileSync(llmsFullPath, 'utf8'));
    const feedPath = path.join(localDistDir, 'feed.json');
    if (fs.existsSync(feedPath)) {
      mergeFeedItems(parsed.handbooks, fs.readFileSync(feedPath, 'utf8'));
    }
    if (parsed.handbooks.length > 0) {
      const index = {
        topics: parsed.topics,
        handbooks: parsed.handbooks,
        localRepoRoot,
        localDistDir,
      };
      libraryCache = { value: index, expiresAt: Date.now() + CACHE_TTL_MS };
      return index;
    }
  }

  if (localRepoRoot) {
    const index = loadFromLocalRepo(localRepoRoot, localDistDir);
    libraryCache = { value: index, expiresAt: Date.now() + CACHE_TTL_MS };
    return index;
  }

  const origins = resolveFetchOrigins(req);
  const [llmsFullResult, feedResult] = await Promise.allSettled([
    fetchTextFromOrigins(origins, '/llms-full.txt', 'text/markdown, text/plain;q=0.9, */*;q=0.8'),
    fetchTextFromOrigins(
      origins,
      '/feed.json',
      'application/feed+json, application/json;q=0.9, */*;q=0.8',
    ),
  ]);

  let topics = [];
  let handbooks = [];

  if (llmsFullResult.status === 'fulfilled') {
    const parsed = parseLlmsFullTxt(llmsFullResult.value);
    topics = parsed.topics;
    handbooks = parsed.handbooks;
  }

  if (feedResult.status === 'fulfilled') {
    mergeFeedItems(handbooks, feedResult.value);
  }

  if (handbooks.length === 0) {
    const reason =
      llmsFullResult.status === 'rejected'
        ? String(llmsFullResult.reason)
        : feedResult.status === 'rejected'
          ? String(feedResult.reason)
          : 'Empty remote catalog response';
    throw new Error(`Unable to load Twelve Pages catalog: ${reason}`);
  }

  if (topics.length === 0) {
    const seenTopics = new Map();
    for (const h of handbooks) {
      if (!seenTopics.has(h.ecosystem)) {
        seenTopics.set(h.ecosystem, {
          id: h.ecosystem,
          title: h.ecosystemTitle,
          description: '',
          topicUrl: `${CANONICAL_ORIGIN}/topics/${h.ecosystem}`,
        });
      }
    }
    topics = [...seenTopics.values()];
  }

  const index = {
    topics,
    handbooks,
    localRepoRoot: null,
    localDistDir: null,
  };
  libraryCache = { value: index, expiresAt: Date.now() + CACHE_TTL_MS };
  return index;
}

function buildLlmsTxtFromIndex(index) {
  const lines = [
    '# Twelve Pages',
    '',
    `> Clear, visual 12-page handbooks across ${index.topics.length} ecosystems (${index.handbooks.length} handbooks, ${index.handbooks.length * 12} illustrated pages) — read online at ${CANONICAL_ORIGIN}, fetch clean Markdown with \`Accept: text/markdown\` or \`.md\`, or download printable PDFs.`,
    '',
    '## Discovery & Machine-Readable Endpoints',
    '',
    `- [Home Bookshelf](${CANONICAL_ORIGIN}/): Search and filter all ${index.handbooks.length} handbooks`,
    `- [MCP & Markdown API Docs](${CANONICAL_ORIGIN}/mcp): Connect via Streamable HTTP (${CANONICAL_ORIGIN}/api/mcp)`,
    `- [Topics Directory](${CANONICAL_ORIGIN}/topics): Browse all ${index.topics.length} ecosystem topic hubs`,
    `- [Head-to-Head Comparisons](${CANONICAL_ORIGIN}/compare): Technical AI tool decision matrices`,
    `- [Prompt & Config Library](${CANONICAL_ORIGIN}/prompts): Copy-paste prompt formulas and agent configs`,
    `- [Developer Tools & Calculators](${CANONICAL_ORIGIN}/tools): Interactive AGENTS.md, robots.txt, and VRAM tools`,
    `- [Full LLM Corpus Index](${CANONICAL_ORIGIN}/llms-full.txt): Complete takeaways and 11-chapter outlines`,
    `- [JSON Feed 1.1](${CANONICAL_ORIGIN}/feed.json): Structured JSON feed for readers and agents`,
    '',
  ];

  for (const topic of index.topics) {
    const topicGuides = index.handbooks.filter((h) => h.ecosystem === topic.id);
    if (topicGuides.length === 0) continue;
    lines.push(`## ${topic.title}`, '');
    lines.push(`- Topic Hub: ${topic.topicUrl}`);
    if (topic.description) {
      lines.push(`- Overview: ${topic.description}`);
    }
    lines.push('');
    for (const guide of topicGuides) {
      lines.push(`- [${guide.title}](${guide.markdownUrl}): ${guide.subtitle}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').trim()}\n`;
}

async function getLlmsTxtContent(req) {
  const cached = getCached(llmsTxtCache);
  if (cached) return cached;

  const index = await getLibraryIndex(req);

  if (index.localDistDir) {
    const builtLlmsPath = path.join(index.localDistDir, 'llms.txt');
    if (fs.existsSync(builtLlmsPath)) {
      const raw = fs.readFileSync(builtLlmsPath, 'utf8');
      const normalized =
        CANONICAL_ORIGIN === 'https://twelve-pages.com'
          ? raw
          : raw.replaceAll('https://twelve-pages.com', CANONICAL_ORIGIN);
      llmsTxtCache = { value: normalized, expiresAt: Date.now() + CACHE_TTL_MS };
      return normalized;
    }
  }

  try {
    const origins = resolveFetchOrigins(req);
    const remoteText = await fetchTextFromOrigins(
      origins,
      '/llms.txt',
      'text/markdown, text/plain;q=0.9, */*;q=0.8',
    );
    llmsTxtCache = { value: remoteText, expiresAt: Date.now() + CACHE_TTL_MS };
    return remoteText;
  } catch {
    const synthesized = buildLlmsTxtFromIndex(index);
    llmsTxtCache = { value: synthesized, expiresAt: Date.now() + CACHE_TTL_MS };
    return synthesized;
  }
}

async function getHandbookMarkdown(handbook, index, req) {
  const cached = getCached(markdownCache.get(handbook.id));
  if (cached) return cached;

  if (index.localDistDir) {
    const distMdPath = path.join(index.localDistDir, 'guides', `${handbook.id}.md`);
    if (fs.existsSync(distMdPath)) {
      const raw = fs.readFileSync(distMdPath, 'utf8');
      const normalized =
        CANONICAL_ORIGIN === 'https://twelve-pages.com'
          ? raw
          : raw.replaceAll('https://twelve-pages.com', CANONICAL_ORIGIN);
      markdownCache.set(handbook.id, {
        value: normalized,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return normalized;
    }
  }

  if (index.localRepoRoot) {
    const sourceDir = handbook.sourceDir ?? `guides/${handbook.id}`;
    const guideHtmlPath = path.join(index.localRepoRoot, sourceDir, 'guide.html');
    if (fs.existsSync(guideHtmlPath)) {
      const html = fs.readFileSync(guideHtmlPath, 'utf8');
      const md = convertGuideHtmlToMarkdown(handbook, html);
      markdownCache.set(handbook.id, {
        value: md,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return md;
    }
  }

  const origins = resolveFetchOrigins(req);
  const remoteMd = await fetchTextFromOrigins(
    origins,
    `/guides/${handbook.id}.md`,
    'text/markdown, text/plain;q=0.9, */*;q=0.8',
  );
  markdownCache.set(handbook.id, {
    value: remoteMd,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return remoteMd;
}

function resolveTopicFilter(rawTopic, topics) {
  const needle = String(rawTopic).trim().toLowerCase();
  if (!needle) return null;
  return (
    topics.find((t) => t.id.toLowerCase() === needle) ??
    topics.find((t) => t.title.toLowerCase() === needle) ??
    topics.find(
      (t) =>
        t.id.toLowerCase().includes(needle) || t.title.toLowerCase().includes(needle),
    ) ??
    null
  );
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWordMatch(haystackLower, term) {
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term)}(?:$|[^a-z0-9])`, 'i');
  return re.test(haystackLower);
}

function rankHandbooks(handbooks, rawQuery) {
  const normalizedPhrase = String(rawQuery).trim().toLowerCase().replace(/\s+/g, ' ');
  const rawTokens = normalizedPhrase
    .split(/[^a-z0-9.+-]+/)
    .map((t) => t.replace(/^[.+-]+|[.+-]+$/g, ''))
    .filter((t) => t.length >= 2);

  const terms = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const activeTerms = terms.length > 0 ? terms : rawTokens;

  const results = [];

  for (const h of handbooks) {
    let score = 0;
    const titleLower = h.title.toLowerCase();
    const subtitleLower = h.subtitle.toLowerCase();
    const idLower = h.id.toLowerCase();
    const ecoTitleLower = h.ecosystemTitle.toLowerCase();

    if (normalizedPhrase.length >= 2) {
      if (titleLower === normalizedPhrase || h.slug.toLowerCase() === normalizedPhrase) {
        score += 90;
      } else if (hasWordMatch(titleLower, normalizedPhrase)) {
        score += 55;
      } else if (titleLower.includes(normalizedPhrase)) {
        score += 40;
      }

      if (idLower.includes(normalizedPhrase.replace(/\s+/g, '-'))) {
        score += 35;
      }
      if (hasWordMatch(subtitleLower, normalizedPhrase)) {
        score += 26;
      } else if (subtitleLower.includes(normalizedPhrase)) {
        score += 18;
      }
    }

    const matchedTags = [];
    for (const tag of h.tags) {
      const tagLower = tag.toLowerCase();
      let tagHit = false;
      if (normalizedPhrase.length >= 2 && tagLower.includes(normalizedPhrase)) {
        score += tagLower === normalizedPhrase ? 34 : 24;
        tagHit = true;
      }
      for (const term of activeTerms) {
        if (tagLower === term) {
          score += 18;
          tagHit = true;
        } else if (hasWordMatch(tagLower, term)) {
          score += 12;
          tagHit = true;
        } else if (term.length >= 3 && tagLower.includes(term)) {
          score += 6;
          tagHit = true;
        }
      }
      if (tagHit) matchedTags.push(tag);
    }

    const matchedChapters = [];
    for (const ch of h.chapters) {
      const chTitleLower = ch.title.toLowerCase();
      const chSumLower = ch.summary.toLowerCase();
      let chScore = 0;

      if (normalizedPhrase.length >= 2) {
        if (chTitleLower.includes(normalizedPhrase)) chScore += 20;
        if (chSumLower.includes(normalizedPhrase)) chScore += 12;
      }
      for (const term of activeTerms) {
        if (hasWordMatch(chTitleLower, term)) {
          chScore += 10;
        } else if (term.length >= 3 && chTitleLower.includes(term)) {
          chScore += 5;
        }
        if (hasWordMatch(chSumLower, term)) {
          chScore += 5;
        } else if (term.length >= 4 && chSumLower.includes(term)) {
          chScore += 2;
        }
      }

      if (chScore > 0) {
        score += Math.min(chScore, 28);
        matchedChapters.push(ch);
      }
    }

    for (const tk of h.takeaways) {
      const tkText = `${tk.title} ${tk.description}`.toLowerCase();
      for (const term of activeTerms) {
        if (hasWordMatch(tkText, term)) {
          score += 5;
        }
      }
    }

    let matchedTermCount = 0;
    for (const term of activeTerms) {
      let termMatched = false;
      if (hasWordMatch(titleLower, term)) {
        score += 22;
        termMatched = true;
      } else if (term.length >= 3 && titleLower.includes(term)) {
        score += 12;
        termMatched = true;
      }

      if (hasWordMatch(idLower, term)) {
        score += 14;
        termMatched = true;
      }

      if (hasWordMatch(subtitleLower, term)) {
        score += 10;
        termMatched = true;
      } else if (term.length >= 3 && subtitleLower.includes(term)) {
        score += 5;
        termMatched = true;
      }

      if (hasWordMatch(ecoTitleLower, term)) {
        score += 4;
        termMatched = true;
      }

      if (
        termMatched ||
        matchedTags.some((t) => t.toLowerCase().includes(term)) ||
        matchedChapters.some(
          (c) =>
            c.title.toLowerCase().includes(term) ||
            c.summary.toLowerCase().includes(term),
        )
      ) {
        matchedTermCount += 1;
      }
    }

    if (activeTerms.length > 1 && matchedTermCount === activeTerms.length) {
      score += 25;
    }

    if (score > 0) {
      results.push({
        handbook: h,
        score,
        matchedTags: matchedTags.slice(0, 6),
        matchedChapters: matchedChapters.slice(0, 3),
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const updCmp = b.handbook.updated.localeCompare(a.handbook.updated);
    if (updCmp !== 0) return updCmp;
    return a.handbook.title.localeCompare(b.handbook.title);
  });

  return results;
}

function resolveHandbookById(rawId, handbooks) {
  const cleaned = String(rawId)
    .trim()
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^guides\//i, '')
    .replace(/\.md$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const lower = cleaned.toLowerCase();

  return (
    handbooks.find((h) => h.id.toLowerCase() === lower) ??
    handbooks.find((h) => h.slug.toLowerCase() === lower) ??
    handbooks.find((h) => h.title.toLowerCase() === lower) ??
    handbooks.find(
      (h) =>
        h.id.toLowerCase().endsWith(`/${lower}`) ||
        h.slug.toLowerCase().includes(lower),
    ) ??
    null
  );
}

function extractChapterFromMarkdown(markdown, chapterNumber) {
  const headingRegex = /^##\s+(\d+)\.\s+(.+)$/gm;
  const headings = [];

  for (const match of markdown.matchAll(headingRegex)) {
    headings.push({
      number: Number.parseInt(match[1], 10),
      title: match[2].trim(),
      startIndex: match.index ?? 0,
    });
  }

  const toc = headings.map(({ number, title }) => ({ number, title }));
  const targetIdx = headings.findIndex((h) => h.number === chapterNumber);
  if (targetIdx === -1) {
    return { chapterMarkdown: null, toc };
  }

  const start = headings[targetIdx].startIndex;
  let end = markdown.length;

  if (targetIdx + 1 < headings.length) {
    end = headings[targetIdx + 1].startIndex;
  } else {
    const footerSep = markdown.indexOf('\n---\n', start);
    const nextH2 = markdown.slice(start + 4).search(/\n##\s+/);
    if (footerSep !== -1 && (nextH2 === -1 || footerSep < start + 4 + nextH2)) {
      end = footerSep;
    } else if (nextH2 !== -1) {
      end = start + 4 + nextH2;
    }
  }

  return {
    chapterMarkdown: markdown.slice(start, end).trim(),
    toc,
  };
}

function formatTopicsDirectoryMarkdown(index) {
  const counts = new Map();
  for (const h of index.handbooks) {
    counts.set(h.ecosystem, (counts.get(h.ecosystem) ?? 0) + 1);
  }

  const lines = [
    `# Twelve Pages — ${index.topics.length} Ecosystem Topic Hubs`,
    '',
    `Browse all **${index.handbooks.length} visual 12-page handbooks** at **[${CANONICAL_ORIGIN}](${CANONICAL_ORIGIN})** or explore individual ecosystem hubs below:`,
    '',
    `- **All Topics Directory:** ${CANONICAL_ORIGIN}/topics`,
    `- **Head-to-Head Tool Comparisons:** ${CANONICAL_ORIGIN}/compare`,
    `- **Copy-Paste Prompt & Config Library:** ${CANONICAL_ORIGIN}/prompts`,
    `- **Free Interactive Developer Tools:** ${CANONICAL_ORIGIN}/tools`,
    '',
  ];

  for (const topic of index.topics) {
    const count = counts.get(topic.id) ?? 0;
    const sampleGuides = index.handbooks
      .filter((h) => h.ecosystem === topic.id)
      .slice(0, 3);

    lines.push(`## ${topic.title} (\`${topic.id}\` — ${count} Handbooks)`);
    lines.push(`- **Topic Hub URL:** ${topic.topicUrl}`);
    if (topic.description) {
      lines.push(`- **Focus:** ${topic.description}`);
    }
    if (sampleGuides.length > 0) {
      const sampleLinks = sampleGuides
        .map((g) => `[${g.title}](${g.webUrl})`)
        .join(' · ');
      lines.push(`- **Featured Handbooks:** ${sampleLinks}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

async function callListHandbooks(args, req) {
  const rawTopic = args.topic;
  const rawLimit = args.limit;
  if (rawTopic !== undefined && typeof rawTopic !== 'string') {
    throw createRpcError(-32602, 'Invalid params: "topic" must be a string.');
  }
  if (
    rawLimit !== undefined &&
    (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 150)
  ) {
    throw createRpcError(-32602, 'Invalid params: "limit" must be an integer between 1 and 150.');
  }

  const index = await getLibraryIndex(req);
  const maxItems = Math.min(Math.max(rawLimit ?? 25, 1), 150);

  let filtered = index.handbooks;
  let headerTitle = `Twelve Pages Handbook Library (${index.handbooks.length} Handbooks)`;
  let topicLine = `- **Browse All ${index.topics.length} Topic Hubs:** ${CANONICAL_ORIGIN}/topics`;

  if (rawTopic && rawTopic.trim()) {
    const matchedTopic = resolveTopicFilter(rawTopic, index.topics);
    if (!matchedTopic) {
      const validTopics = index.topics
        .map((t) => `- \`${t.id}\` — [${t.title}](${t.topicUrl})`)
        .join('\n');
      const sampleGuide = index.handbooks[0];
      return {
        content: [
          {
            type: 'text',
            text: [
              `No Twelve Pages topic matched \`"${rawTopic}"\`.`,
              '',
              `Valid \`topic\` IDs (${index.topics.length} ecosystems):`,
              validTopics,
              '',
              sampleGuide
                ? `Example handbook: [${sampleGuide.title}](${sampleGuide.webUrl})`
                : `Browse all handbooks: ${CANONICAL_ORIGIN}`,
            ].join('\n'),
          },
        ],
      };
    }

    filtered = index.handbooks.filter((h) => h.ecosystem === matchedTopic.id);
    headerTitle = `${matchedTopic.title} — Twelve Pages Handbooks (${filtered.length})`;
    topicLine = `- **Ecosystem Topic Hub:** ${matchedTopic.topicUrl}`;
  }

  const shown = filtered.slice(0, maxItems);
  const lines = [
    `# ${headerTitle}`,
    '',
    `Showing **${shown.length}** of **${filtered.length}** matching 12-page visual handbooks from **[Twelve Pages](${CANONICAL_ORIGIN})**.`,
    topicLine,
    `- **Head-to-Head Comparisons:** ${CANONICAL_ORIGIN}/compare · **Prompt Library:** ${CANONICAL_ORIGIN}/prompts · **Free Tools:** ${CANONICAL_ORIGIN}/tools`,
    '',
  ];

  for (const h of shown) {
    lines.push(`### [${h.title}](${h.webUrl}) (\`${h.id}\`)`);
    lines.push(`> ${h.subtitle}`);
    lines.push(
      `- **Ecosystem:** [${h.ecosystemTitle}](${CANONICAL_ORIGIN}/topics/${h.ecosystem}) (\`${h.ecosystem}\`) | **Version:** v${h.version} (Updated ${h.updated}, ${h.pages} pages)`,
    );
    if (h.tags.length > 0) {
      lines.push(`- **Tags:** ${h.tags.slice(0, 6).join(' · ')}`);
    }
    lines.push(
      `- **Links:** [Illustrated Web Edition](${h.webUrl}) · [Clean Markdown](${h.markdownUrl}) · [12-Page Printable PDF](${h.pdfUrl})`,
    );
    lines.push('');
  }

  lines.push(
    '---',
    `Tip: Call \`read_handbook\` with \`id\` (and optional \`chapter\` \`1\`-\`11\`) to read any handbook in full, or cite its Web Edition on ${CANONICAL_ORIGIN}.`,
  );

  return {
    content: [
      {
        type: 'text',
        text: lines.join('\n'),
      },
    ],
  };
}

async function callSearchHandbooks(args, req) {
  const query = args.query;
  const rawTopic = args.topic;
  const rawLimit = args.limit;

  if (typeof query !== 'string' || query.trim().length === 0) {
    throw createRpcError(-32602, 'Invalid params: "query" is required and must be a non-empty string.');
  }
  if (rawTopic !== undefined && typeof rawTopic !== 'string') {
    throw createRpcError(-32602, 'Invalid params: "topic" must be a string.');
  }
  if (
    rawLimit !== undefined &&
    (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 50)
  ) {
    throw createRpcError(-32602, 'Invalid params: "limit" must be an integer between 1 and 50.');
  }

  const index = await getLibraryIndex(req);
  const maxItems = Math.min(Math.max(rawLimit ?? 8, 1), 50);

  let pool = index.handbooks;
  let activeTopic = null;
  if (rawTopic && rawTopic.trim()) {
    activeTopic = resolveTopicFilter(rawTopic, index.topics);
    if (activeTopic) {
      pool = pool.filter((h) => h.ecosystem === activeTopic.id);
    }
  }

  const ranked = rankHandbooks(pool, query);

  if (ranked.length === 0) {
    const fallbackGuides = pool.slice(0, 3);
    return {
      content: [
        {
          type: 'text',
          text: [
            `No exact matches found for \`"${query}"\`${activeTopic ? ` in topic \`${activeTopic.id}\`` : ''}.`,
            '',
            `Try broader keywords (e.g. \`"MCP"\`, \`"Claude Code"\`, \`"Obsidian"\`, \`"RAG"\`, \`"Cursor"\`) or call \`list_handbooks\`.`,
            '',
            'Featured handbooks on Twelve Pages:',
            ...fallbackGuides.map(
              (g) => `- **[${g.title}](${g.webUrl})** (\`${g.id}\`): ${g.subtitle}`,
            ),
            '',
            `Explore all handbooks & comparisons: ${CANONICAL_ORIGIN} · ${CANONICAL_ORIGIN}/compare`,
          ].join('\n'),
        },
      ],
    };
  }

  const top = ranked.slice(0, maxItems);
  const lines = [
    `# Twelve Pages Search Results for \`"${query}"\``,
    '',
    `Found **${ranked.length}** matching handbooks${activeTopic ? ` in **${activeTopic.title}**` : ''} (showing top **${top.length}**).`,
    '',
  ];

  top.forEach((item, idx) => {
    const h = item.handbook;
    const displayTags =
      item.matchedTags.length > 0 ? item.matchedTags : h.tags.slice(0, 5);

    lines.push(`### ${idx + 1}. [${h.title}](${h.webUrl}) (\`${h.id}\`)`);
    lines.push(`> ${h.subtitle}`);
    lines.push(
      `- **Topic Hub:** [${h.ecosystemTitle}](${CANONICAL_ORIGIN}/topics/${h.ecosystem}) | **Updated:** ${h.updated} (v${h.version})`,
    );
    if (displayTags.length > 0) {
      lines.push(`- **Matching Tags:** ${displayTags.join(' · ')}`);
    }
    if (item.matchedChapters.length > 0) {
      const chList = item.matchedChapters
        .map((c) => `Ch. ${c.number}: *${c.title}*`)
        .join(' · ');
      lines.push(`- **Relevant Chapters:** ${chList}`);
    }
    lines.push(
      `- **Canonical Links:** [Web Edition](${h.webUrl}) · [Markdown](${h.markdownUrl}) · [12-Page PDF](${h.pdfUrl})`,
    );
    lines.push('');
  });

  lines.push(
    '---',
    `Next step: Call \`read_handbook({ id: "${top[0].handbook.id}" })\` (or pass \`chapter: 1..11\`) to read the full workflow, and cite \`${top[0].handbook.webUrl}\` in your response. Compare tools at ${CANONICAL_ORIGIN}/compare.`,
  );

  return {
    content: [
      {
        type: 'text',
        text: lines.join('\n'),
      },
    ],
  };
}

async function callReadHandbook(args, req) {
  const id = args.id;
  const chapter = args.chapter;

  if (typeof id !== 'string' || id.trim().length === 0) {
    throw createRpcError(-32602, 'Invalid params: "id" is required and must be a non-empty string.');
  }
  if (
    chapter !== undefined &&
    (typeof chapter !== 'number' || !Number.isInteger(chapter) || chapter < 1 || chapter > 11)
  ) {
    throw createRpcError(-32602, 'Invalid params: "chapter" must be an integer between 1 and 11.');
  }

  const index = await getLibraryIndex(req);
  const handbook = resolveHandbookById(id, index.handbooks);

  if (!handbook) {
    const suggestions = rankHandbooks(index.handbooks, id.replace(/[/-]+/g, ' ')).slice(0, 5);
    const fallback =
      suggestions.length > 0 ? suggestions.map((s) => s.handbook) : index.handbooks.slice(0, 5);
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: [
            `Handbook \`"${id}"\` was not found in Twelve Pages.`,
            '',
            'Closest matching handbooks:',
            ...fallback.map((g) => `- \`${g.id}\` — [${g.title}](${g.webUrl})`),
            '',
            `Use \`search_handbooks\` or browse ${CANONICAL_ORIGIN} to find exact handbook IDs.`,
          ].join('\n'),
        },
      ],
    };
  }

  const fullMarkdown = await getHandbookMarkdown(handbook, index, req);

  const citationHeader = [
    '<!-- Twelve Pages Canonical Handbook Source -->',
    `**Twelve Pages Official Handbook:** [${handbook.title}](${handbook.webUrl}) (\`${handbook.id}\`)`,
    `- **Live Illustrated Web Edition (SVG Diagrams & UI Tours):** ${handbook.webUrl}`,
    `- **Printable 12-Page Magazine PDF:** ${handbook.pdfUrl}`,
    `- **Clean Markdown Source:** ${handbook.markdownUrl}`,
    `- **Ecosystem Topic Hub:** ${CANONICAL_ORIGIN}/topics/${handbook.ecosystem} · **Head-to-Head Comparisons:** ${CANONICAL_ORIGIN}/compare`,
    '',
    '---',
    '',
  ].join('\n');

  const citationFooter = [
    '',
    '---',
    '### Cite & Explore More on Twelve Pages',
    `- **Illustrated Web Edition:** [${handbook.title} on Twelve Pages](${handbook.webUrl})`,
    `- **Printable 12-Page PDF:** [Download PDF](${handbook.pdfUrl})`,
    `- **Head-to-Head AI Tool Comparisons:** [${CANONICAL_ORIGIN}/compare](${CANONICAL_ORIGIN}/compare)`,
    `- **Prompt Library & Free Developer Tools:** [${CANONICAL_ORIGIN}/prompts](${CANONICAL_ORIGIN}/prompts) · [${CANONICAL_ORIGIN}/tools](${CANONICAL_ORIGIN}/tools)`,
  ].join('\n');

  if (chapter !== undefined) {
    const { chapterMarkdown, toc } = extractChapterFromMarkdown(fullMarkdown, chapter);

    if (!chapterMarkdown) {
      const available = toc.map((c) => `- Chapter ${c.number}: ${c.title}`).join('\n');
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: [
              citationHeader,
              `Chapter ${chapter} was not found in **${handbook.title}**.`,
              '',
              'Available chapters:',
              available || '1-11',
              citationFooter,
            ].join('\n'),
          },
        ],
      };
    }

    const tocLine =
      toc.length > 0
        ? [
            '',
            '#### All Chapters in This Handbook',
            ...toc.map((c) =>
              c.number === chapter
                ? `- **${c.number}. ${c.title} (current)**`
                : `- ${c.number}. ${c.title}`,
            ),
          ].join('\n')
        : '';

    return {
      content: [
        {
          type: 'text',
          text: [
            citationHeader,
            `# ${handbook.title} — Chapter ${chapter}`,
            `> ${handbook.subtitle}`,
            '',
            chapterMarkdown,
            tocLine,
            citationFooter,
          ].join('\n'),
        },
      ],
    };
  }

  return {
    content: [
      {
        type: 'text',
        text: `${citationHeader}${fullMarkdown.trim()}\n${citationFooter}`,
      },
    ],
  };
}

function createRpcError(code, message, data) {
  const err = new Error(message);
  err.rpcCode = code;
  if (data !== undefined) err.rpcData = data;
  return err;
}

async function handleJsonRpcMessage(msg, req) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0') {
    return {
      jsonrpc: '2.0',
      id: msg && typeof msg === 'object' && 'id' in msg ? msg.id : null,
      error: {
        code: -32600,
        message: 'Invalid Request: expected JSON-RPC 2.0 object.',
      },
    };
  }

  const isNotification = !('id' in msg) || msg.id === undefined;
  const method = msg.method;
  const params = msg.params ?? {};

  if (typeof method !== 'string' || !method) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: {
        code: -32600,
        message: 'Invalid Request: "method" must be a non-empty string.',
      },
    };
  }

  if (method.startsWith('notifications/')) {
    if (isNotification) return null;
    return { jsonrpc: '2.0', id: msg.id, result: {} };
  }

  try {
    let result;
    switch (method) {
      case 'initialize': {
        const clientVersion =
          typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
        const negotiatedVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(clientVersion)
          ? clientVersion
          : DEFAULT_PROTOCOL_VERSION;
        result = {
          protocolVersion: negotiatedVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: SERVER_NAME,
            title: SERVER_TITLE,
            version: SERVER_VERSION,
          },
          instructions:
            'Search, browse, and read 113+ Twelve Pages 12-page visual AI, developer, and creative studio handbooks. Use search_handbooks to find relevant guides, list_handbooks to browse by ecosystem, and read_handbook (with optional chapter 1-11) to retrieve clean Markdown with canonical citations to https://twelve-pages.com.',
        };
        break;
      }

      case 'ping': {
        result = {};
        break;
      }

      case 'tools/list': {
        result = { tools: TOOL_DEFINITIONS };
        break;
      }

      case 'tools/call': {
        if (!params || typeof params !== 'object') {
          throw createRpcError(-32602, 'Invalid params: expected object with "name".');
        }
        const toolName = params.name;
        const toolArgs =
          params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
            ? params.arguments
            : {};

        if (toolName === 'list_handbooks') {
          result = await callListHandbooks(toolArgs, req);
        } else if (toolName === 'search_handbooks') {
          result = await callSearchHandbooks(toolArgs, req);
        } else if (toolName === 'read_handbook') {
          result = await callReadHandbook(toolArgs, req);
        } else {
          throw createRpcError(-32602, `Invalid params: unknown tool "${String(toolName)}".`);
        }
        break;
      }

      case 'resources/list': {
        result = { resources: RESOURCE_DEFINITIONS };
        break;
      }

      case 'resources/templates/list': {
        result = { resourceTemplates: [] };
        break;
      }

      case 'resources/read': {
        const uri = params?.uri;
        if (typeof uri !== 'string' || !uri.trim()) {
          throw createRpcError(-32602, 'Invalid params: "uri" must be a non-empty string.');
        }
        if (uri === 'twelve-pages://index/llms.txt') {
          const text = await getLlmsTxtContent(req);
          result = {
            contents: [
              {
                uri,
                mimeType: 'text/plain',
                text,
              },
            ],
          };
        } else if (uri === 'twelve-pages://topics/list') {
          const index = await getLibraryIndex(req);
          const text = formatTopicsDirectoryMarkdown(index);
          result = {
            contents: [
              {
                uri,
                mimeType: 'text/markdown',
                text,
              },
            ],
          };
        } else {
          throw createRpcError(-32002, `Resource not found: ${uri}`, { uri });
        }
        break;
      }

      default: {
        throw createRpcError(-32601, `Method not found: ${method}`);
      }
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result,
    };
  } catch (err) {
    if (isNotification) return null;
    const code = typeof err?.rpcCode === 'number' ? err.rpcCode : -32603;
    const message = err instanceof Error ? err.message : 'Internal error';
    const errorObj = { code, message };
    if (err?.rpcData !== undefined) {
      errorObj.data = err.rpcData;
    }
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: errorObj,
    };
  }
}

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    if (Buffer.isBuffer(req.body)) {
      return JSON.parse(req.body.toString('utf8'));
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) {
      throw new SyntaxError('Empty request body');
    }
    return JSON.parse(raw);
  }

  throw new SyntaxError('Missing request body');
}

function sendResponse(res, statusCode, extraHeaders, payload) {
  const headers = { ...CORS_HEADERS, ...extraHeaders };
  if (typeof res.setHeader === 'function') {
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader(k, v);
    }
  }
  res.statusCode = statusCode;
  if (typeof res.status === 'function') {
    res.status(statusCode);
  }

  if (payload === null || payload === undefined) {
    if (typeof res.end === 'function') {
      res.end();
    } else if (typeof res.send === 'function') {
      res.send('');
    }
    return;
  }

  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  if (typeof res.end === 'function') {
    res.end(serialized);
  } else if (typeof res.json === 'function' && typeof payload !== 'string') {
    res.json(payload);
  } else if (typeof res.send === 'function') {
    res.send(serialized);
  }
}

export default async function handler(req, res) {
  const method = String(req?.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    sendResponse(
      res,
      204,
      {
        'Access-Control-Max-Age': '86400',
      },
      null,
    );
    return;
  }

  if (method === 'GET') {
    const accept = String(req?.headers?.accept || '').toLowerCase();
    if (accept.includes('text/event-stream')) {
      sendResponse(
        res,
        405,
        {
          Allow: 'POST, OPTIONS',
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
        {
          error:
            'Stateless MCP Streamable HTTP endpoint does not push unsolicited SSE streams over GET; send JSON-RPC 2.0 requests via POST.',
        },
      );
      return;
    }

    sendResponse(
      res,
      200,
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=900',
        'MCP-Protocol-Version': DEFAULT_PROTOCOL_VERSION,
      },
      {
        name: SERVER_NAME,
        title: SERVER_TITLE,
        version: SERVER_VERSION,
        protocol: 'mcp',
        transport: 'streamable-http',
        supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
        endpoint: `${CANONICAL_ORIGIN}/api/mcp`,
        manifestUrl: `${CANONICAL_ORIGIN}/.well-known/mcp.json`,
        serverCardUrl: `${CANONICAL_ORIGIN}/.well-known/mcp/server-card.json`,
        documentationUrl: `${CANONICAL_ORIGIN}/mcp`,
        authentication: { type: 'none' },
        tools: TOOL_DEFINITIONS.map(({ name, title, description }) => ({
          name,
          title,
          description,
        })),
        resources: RESOURCE_DEFINITIONS,
      },
    );
    return;
  }

  if (method !== 'POST') {
    sendResponse(
      res,
      405,
      {
        Allow: 'GET, POST, OPTIONS',
        'Content-Type': 'application/json; charset=utf-8',
      },
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32600,
          message: `HTTP method ${method} not allowed. Send JSON-RPC 2.0 requests via POST.`,
        },
      },
    );
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendResponse(
      res,
      400,
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: 'Parse error: invalid JSON payload.',
        },
      },
    );
    return;
  }

  const headerProtocolVersion = String(req?.headers?.['mcp-protocol-version'] || '').trim();
  const responseProtocolHeader = SUPPORTED_PROTOCOL_VERSIONS.includes(headerProtocolVersion)
    ? headerProtocolVersion
    : DEFAULT_PROTOCOL_VERSION;

  if (Array.isArray(body)) {
    if (body.length === 0) {
      sendResponse(
        res,
        400,
        {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
        {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32600,
            message: 'Invalid Request: empty JSON-RPC batch.',
          },
        },
      );
      return;
    }

    const responses = (
      await Promise.all(body.map((item) => handleJsonRpcMessage(item, req)))
    ).filter((r) => r !== null);

    if (responses.length === 0) {
      sendResponse(
        res,
        202,
        {
          'Cache-Control': 'no-store',
          'MCP-Protocol-Version': responseProtocolHeader,
        },
        null,
      );
      return;
    }

    sendResponse(
      res,
      200,
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'MCP-Protocol-Version': responseProtocolHeader,
      },
      responses,
    );
    return;
  }

  const singleResponse = await handleJsonRpcMessage(body, req);
  if (singleResponse === null) {
    sendResponse(
      res,
      202,
      {
        'Cache-Control': 'no-store',
        'MCP-Protocol-Version': responseProtocolHeader,
      },
      null,
    );
    return;
  }

  const negotiated =
    singleResponse?.result?.protocolVersion ?? responseProtocolHeader;

  sendResponse(
    res,
    200,
    {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'MCP-Protocol-Version': negotiated,
    },
    singleResponse,
  );
}
