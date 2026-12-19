#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const SERVER_NAME = 'twelve-pages-mcp';
const SERVER_VERSION = '1.1.0';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FETCH_TIMEOUT_MS = 12_000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, '..');

const ORIGIN = (process.env.TWELVE_PAGES_ORIGIN ?? 'https://twelve-pages.com')
  .trim()
  .replace(/\/+$/, '');

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface ChapterOutline {
  number: number;
  title: string;
  summary: string;
}

export interface TakeawayItem {
  title: string;
  description: string;
}

export interface EcosystemTopic {
  id: string;
  title: string;
  description: string;
  topicUrl: string;
}

export interface HandbookEntry {
  id: string; // "<ecosystem>/<slug>"
  ecosystem: string;
  ecosystemTitle: string;
  slug: string;
  title: string;
  subtitle: string;
  webUrl: string;
  markdownUrl: string;
  pdfUrl: string;
  pages: number;
  version: string;
  updated: string;
  tags: string[];
  takeaways: TakeawayItem[];
  chapters: ChapterOutline[];
  sourceDir?: string;
}

interface LibraryIndex {
  topics: EcosystemTopic[];
  handbooks: HandbookEntry[];
  localRepoRoot: string | null;
}

interface RawCatalogCategory {
  id: string;
  title: string;
  description?: string;
}

interface RawCatalogGuide {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  pdf: string;
  cover?: string;
  source_dir?: string;
  pages?: number;
  version?: string;
  updated?: string;
  tags?: string[];
}

interface RawCatalogJson {
  categories: RawCatalogCategory[];
  guides: RawCatalogGuide[];
}

interface JsonFeedAttachment {
  url?: string;
  mime_type?: string;
  title?: string;
}

interface JsonFeedItem {
  id?: string;
  url?: string;
  title?: string;
  summary?: string;
  date_modified?: string;
  tags?: string[];
  attachments?: JsonFeedAttachment[];
}

interface JsonFeed {
  items?: JsonFeedItem[];
}

let libraryCache: CacheEntry<LibraryIndex> | null = null;
let llmsTxtCache: CacheEntry<string> | null = null;
const markdownCache = new Map<string, CacheEntry<string>>();

function getCached<T>(entry: CacheEntry<T> | null | undefined): T | null {
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) return null;
  return entry.value;
}

const INLINE_HTML_TAG_RE =
  /<\/?(?:code|span|strong|b|em|i|u|mark|small|kbd|samp|sub|sup|a|font|wbr)(?:\s[^>]*)?>/gi;

function decodeHtmlEntities(input: string): string {
  return input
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
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/gi, '&');
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<button[\s\S]*?<\/button>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function inlineHtmlToMarkdown(html: string): string {
  const withoutNoise = html
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
      const text = decodeHtmlEntities(
        inner
          .replace(/<br\s*\/?>/gi, ' ')
          .replace(INLINE_HTML_TAG_RE, ''),
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) return '';
      return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``;
    })
    .replace(/<(?:strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner: string) => {
      const text = stripTags(inner);
      return text ? `**${text}**` : '';
    })
    .replace(/<(?:em|i)(?:\s[^>]*)?>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner: string) => {
      const text = stripTags(inner);
      return text ? `*${text}*` : '';
    })
    .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => {
      const label = stripTags(inner);
      const cleanHref = href.trim();
      if (!label) return '';
      if (!cleanHref || cleanHref.startsWith('#')) return label;
      const absHref = cleanHref.startsWith('/') ? `${ORIGIN}${cleanHref}` : cleanHref;
      return `[${label}](${absHref})`;
    });

  return decodeHtmlEntities(withoutNoise.replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function htmlTableToMarkdown(tableHtml: string): string {
  const rowMatches = [...tableHtml.matchAll(/<tr[\s\S]*?>([\s\S]*?)<\/tr>/gi)];
  const rows: string[][] = [];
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
  const pad = (r: string[]) => Array.from({ length: colCount }, (_, idx) => r[idx] ?? '');
  const header = pad(rows[0]);
  const sep = Array.from({ length: colCount }, () => '---');
  const body = rows.slice(1).map(pad);
  return [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

function parseGuideHtmlMetadata(html: string): {
  badges: string[];
  takeaways: TakeawayItem[];
  chapters: Array<ChapterOutline & { bodyHtml: string }>;
} {
  const sections = [...html.matchAll(/<section\s+class=["']([^"']*\bpage\b[^"']*)["'][^>]*>([\s\S]*?)<\/section>/gi)];
  const badges: string[] = [];
  const takeaways: TakeawayItem[] = [];
  const chapters: Array<ChapterOutline & { bodyHtml: string }> = [];

  if (sections.length > 0) {
    const coverHtml = sections[0][2];
    for (const m of coverHtml.matchAll(/<span\s+class=["'][^"']*cover-badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)) {
      const badge = stripTags(m[1]);
      if (badge) badges.push(badge);
    }
    for (const m of coverHtml.matchAll(/<div\s+class=["'][^"']*cover-stat\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*(?=<div\s+class=["'][^"']*cover-stat|<\/div>)/gi)) {
      const titleMatch = m[1].match(/<div\s+class=["'][^"']*cover-stat-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      const descMatch = m[1].match(/<div\s+class=["'][^"']*cover-stat-desc[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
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

    // Remove top running page header and quick navigation TOC block
    body = body.replace(/<div\s+class=["'][^"']*page-header[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    body = body.replace(/<h3[^>]*>\s*Quick Navigation\s*<\/h3>\s*<div\s+class=["'][^"']*toc-list[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    body = body.replace(/<div\s+class=["'][^"']*toc-list[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');

    let title = `Chapter ${number}`;
    const h2Match = body.match(/<h2[^>]*class=["'][^"']*page-title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i)
      ?? body.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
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

function chapterBodyHtmlToMarkdown(bodyHtml: string): string {
  let cleaned = bodyHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .replace(/<div\s+class=["'][^"']*(?:copyable-bar|cell-copy-actions|copy-tip|ui-tour-scroll-hint)[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');

  const blocks: string[] = [];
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
      const rawInner = inner
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(INLINE_HTML_TAG_RE, '');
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
      const lines: string[] = [];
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
    const fallback = inlineHtmlToMarkdown(cleaned);
    return fallback;
  }

  return blocks.join('\n\n');
}

function convertGuideHtmlToMarkdown(handbook: HandbookEntry, html: string): string {
  const parsed = parseGuideHtmlMetadata(html);
  const lines: string[] = [
    `# ${handbook.title}`,
    '',
    `> ${handbook.subtitle}`,
    '',
    `- **Topic:** [${handbook.ecosystemTitle}](${ORIGIN}/topics/${handbook.ecosystem})`,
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

function resolveLocalRepoCandidate(explicitEnv?: string): string | null {
  if (explicitEnv && explicitEnv.trim()) {
    const raw = explicitEnv.trim();
    const fromCwd = path.resolve(process.cwd(), raw);
    if (fs.existsSync(path.join(fromCwd, 'catalog.json'))) {
      return fromCwd;
    }
    const fromPkg = path.resolve(PACKAGE_ROOT, raw);
    if (fs.existsSync(path.join(fromPkg, 'catalog.json'))) {
      return fromPkg;
    }
  }

  const parentOfPkg = path.resolve(PACKAGE_ROOT, '..');
  if (fs.existsSync(path.join(parentOfPkg, 'catalog.json'))) {
    return parentOfPkg;
  }
  return null;
}

function loadFromLocalRepo(repoRoot: string): LibraryIndex {
  const catalogPath = path.join(repoRoot, 'catalog.json');
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as RawCatalogJson;

  const topicMap = new Map<string, EcosystemTopic>();
  const topics: EcosystemTopic[] = raw.categories.map((cat) => {
    const topic: EcosystemTopic = {
      id: cat.id,
      title: cat.title,
      description: cat.description ?? '',
      topicUrl: `${ORIGIN}/topics/${cat.id}`,
    };
    topicMap.set(cat.id, topic);
    return topic;
  });

  const handbooks: HandbookEntry[] = raw.guides.map((g) => {
    const [ecoFromId, slugFromId] = g.id.split('/');
    const ecosystem = g.category || ecoFromId;
    const slug = slugFromId || g.id;
    const sourceDir = g.source_dir || `guides/${ecosystem}/${slug}`;
    const guideHtmlPath = path.join(repoRoot, sourceDir, 'guide.html');

    let extraBadges: string[] = [];
    let takeaways: TakeawayItem[] = [];
    let chapters: ChapterOutline[] = [];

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

    const mergedTags: string[] = [];
    const seenTags = new Set<string>();
    for (const tag of [...(g.tags ?? []), ...extraBadges]) {
      const clean = tag.trim();
      const key = clean.toLowerCase();
      if (clean && !seenTags.has(key)) {
        seenTags.add(key);
        mergedTags.push(clean);
      }
    }

    const pdfRel = (g.pdf || `${sourceDir}/${slug}.pdf`).replace(/^\/+/, '');

    return {
      id: g.id,
      ecosystem,
      ecosystemTitle: topicMap.get(ecosystem)?.title ?? ecosystem,
      slug,
      title: g.title,
      subtitle: g.subtitle,
      webUrl: `${ORIGIN}/guides/${g.id}`,
      markdownUrl: `${ORIGIN}/guides/${g.id}.md`,
      pdfUrl: `${ORIGIN}/${pdfRel}`,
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
  };
}

async function fetchText(url: string, accept = 'text/plain, text/markdown;q=0.9, */*;q=0.8'): Promise<string> {
  const response = await fetch(url, {
    headers: {
      Accept: accept,
      'User-Agent': `${SERVER_NAME}/${SERVER_VERSION} (+https://twelve-pages.com)`,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} fetching ${url}`);
  }
  return response.text();
}

function parseLlmsFullTxt(text: string): {
  topics: EcosystemTopic[];
  handbooks: HandbookEntry[];
} {
  const topics: EcosystemTopic[] = [];
  const handbooks: HandbookEntry[] = [];
  const lines = text.split(/\r?\n/);

  let currentTopic: EcosystemTopic | null = null;
  let currentGuide: Partial<HandbookEntry> | null = null;
  let mode: 'none' | 'takeaways' | 'chapters' = 'none';

  const flushGuide = () => {
    if (currentGuide && currentGuide.id && currentGuide.title) {
      handbooks.push({
        id: currentGuide.id,
        ecosystem: currentGuide.ecosystem ?? 'general',
        ecosystemTitle: currentGuide.ecosystemTitle ?? 'Twelve Pages',
        slug: currentGuide.slug ?? currentGuide.id,
        title: currentGuide.title,
        subtitle: currentGuide.subtitle ?? '',
        webUrl: currentGuide.webUrl ?? `${ORIGIN}/guides/${currentGuide.id}`,
        markdownUrl: currentGuide.markdownUrl ?? `${ORIGIN}/guides/${currentGuide.id}.md`,
        pdfUrl: currentGuide.pdfUrl ?? `${ORIGIN}/guides/${currentGuide.id}`,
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
      currentTopic = {
        id: rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        title: rawTitle,
        description: '',
        topicUrl: `${ORIGIN}/topics`,
      };
      topics.push(currentTopic);
      continue;
    }

    if (currentTopic && !currentGuide) {
      const topicHubMatch = line.match(/^Topic Hub:\s*(\S+)/i);
      if (topicHubMatch) {
        const url = topicHubMatch[1].trim();
        currentTopic.topicUrl = url;
        const idMatch = url.match(/\/topics\/([^/?#]+)/);
        if (idMatch) {
          currentTopic.id = idMatch[1];
        }
        continue;
      }
      if (line.trim() && !line.startsWith('#') && !line.startsWith('- ')) {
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
      currentGuide.webUrl = url;
      const guideMatch = url.match(/\/guides\/([^/]+)\/([^/?#]+)/);
      if (guideMatch) {
        currentGuide.ecosystem = guideMatch[1];
        currentGuide.slug = guideMatch[2].replace(/\.md$/, '');
        currentGuide.id = `${currentGuide.ecosystem}/${currentGuide.slug}`;
      }
      continue;
    }

    const mdMatch = line.match(/^- Markdown:\s*(\S+)/);
    if (mdMatch) {
      currentGuide.markdownUrl = mdMatch[1].trim();
      continue;
    }

    const pdfMatch = line.match(/^- PDF:\s*(\S+)/);
    if (pdfMatch) {
      currentGuide.pdfUrl = pdfMatch[1].trim();
      continue;
    }

    const verMatch = line.match(/^- Version:\s*v?([^\s|]+)\s*\|\s*Updated:\s*([^\s|]+)\s*\|\s*Pages:\s*(\d+)/i);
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
        currentGuide.takeaways?.push({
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
        currentGuide.chapters?.push({ number, title, summary });
        continue;
      }
    }
  }

  flushGuide();
  return { topics, handbooks };
}

async function loadRemoteIndex(): Promise<LibraryIndex> {
  const [llmsFullResult, feedResult] = await Promise.allSettled([
    fetchText(`${ORIGIN}/llms-full.txt`),
    fetchText(`${ORIGIN}/feed.json`, 'application/feed+json, application/json;q=0.9, */*;q=0.8'),
  ]);

  let topics: EcosystemTopic[] = [];
  let handbooks: HandbookEntry[] = [];

  if (llmsFullResult.status === 'fulfilled') {
    const parsed = parseLlmsFullTxt(llmsFullResult.value);
    topics = parsed.topics;
    handbooks = parsed.handbooks;
  }

  if (feedResult.status === 'fulfilled') {
    try {
      const feed = JSON.parse(feedResult.value) as JsonFeed;
      const byId = new Map(handbooks.map((h) => [h.id, h]));

      for (const item of feed.items ?? []) {
        const url = item.url ?? item.id ?? '';
        const match = url.match(/\/guides\/([^/]+)\/([^/?#]+)/);
        if (!match) continue;
        const ecosystem = match[1];
        const slug = match[2].replace(/\.md$/, '');
        const id = `${ecosystem}/${slug}`;

        const pdfAttachment = item.attachments?.find((a) => a.mime_type === 'application/pdf')?.url;
        const mdAttachment = item.attachments?.find((a) => a.mime_type === 'text/markdown')?.url;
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
          if (pdfAttachment) existing.pdfUrl = pdfAttachment;
          if (mdAttachment) existing.markdownUrl = mdAttachment;
        } else {
          const ecosystemTitle = feedTags[0] ?? ecosystem;
          const entry: HandbookEntry = {
            id,
            ecosystem,
            ecosystemTitle,
            slug,
            title: item.title ?? slug,
            subtitle: item.summary ?? '',
            webUrl: `${ORIGIN}/guides/${id}`,
            markdownUrl: mdAttachment ?? `${ORIGIN}/guides/${id}.md`,
            pdfUrl: pdfAttachment ?? `${ORIGIN}/guides/${id}`,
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
      // Ignore malformed feed JSON if llms-full.txt succeeded
    }
  }

  if (handbooks.length === 0) {
    const reason =
      llmsFullResult.status === 'rejected'
        ? String(llmsFullResult.reason)
        : feedResult.status === 'rejected'
          ? String(feedResult.reason)
          : 'Empty remote catalog response';
    throw new Error(`Unable to fetch Twelve Pages catalog from ${ORIGIN}: ${reason}`);
  }

  if (topics.length === 0) {
    const seenTopics = new Map<string, EcosystemTopic>();
    for (const h of handbooks) {
      if (!seenTopics.has(h.ecosystem)) {
        seenTopics.set(h.ecosystem, {
          id: h.ecosystem,
          title: h.ecosystemTitle,
          description: '',
          topicUrl: `${ORIGIN}/topics/${h.ecosystem}`,
        });
      }
    }
    topics = [...seenTopics.values()];
  }

  return {
    topics,
    handbooks,
    localRepoRoot: null,
  };
}

async function getLibraryIndex(): Promise<LibraryIndex> {
  const cached = getCached(libraryCache);
  if (cached) return cached;

  const explicitLocal = process.env.TWELVE_PAGES_LOCAL_REPO;
  if (explicitLocal && explicitLocal.trim()) {
    const localRoot = resolveLocalRepoCandidate(explicitLocal);
    if (!localRoot) {
      throw new Error(
        `TWELVE_PAGES_LOCAL_REPO="${explicitLocal}" does not contain catalog.json`,
      );
    }
    const index = loadFromLocalRepo(localRoot);
    libraryCache = { value: index, expiresAt: Date.now() + CACHE_TTL_MS };
    return index;
  }

  try {
    const remoteIndex = await loadRemoteIndex();
    libraryCache = { value: remoteIndex, expiresAt: Date.now() + CACHE_TTL_MS };
    return remoteIndex;
  } catch (remoteError) {
    const fallbackRoot = resolveLocalRepoCandidate();
    if (fallbackRoot) {
      const localIndex = loadFromLocalRepo(fallbackRoot);
      libraryCache = { value: localIndex, expiresAt: Date.now() + CACHE_TTL_MS };
      return localIndex;
    }
    throw remoteError;
  }
}

function buildLlmsTxtFromIndex(index: LibraryIndex): string {
  const lines: string[] = [
    '# Twelve Pages',
    '',
    `> Clear, visual 12-page handbooks across ${index.topics.length} ecosystems (${index.handbooks.length} handbooks, ${index.handbooks.length * 12} illustrated pages) — read online at ${ORIGIN}, fetch clean Markdown with \`Accept: text/markdown\` or \`.md\`, or download printable PDFs.`,
    '',
    '## Discovery & Machine-Readable Endpoints',
    '',
    `- [Home Bookshelf](${ORIGIN}/): Search and filter all ${index.handbooks.length} handbooks`,
    `- [Topics Directory](${ORIGIN}/topics): Browse all ${index.topics.length} ecosystem topic hubs`,
    `- [Head-to-Head Comparisons](${ORIGIN}/compare): Technical AI tool decision matrices`,
    `- [Prompt & Config Library](${ORIGIN}/prompts): Copy-paste prompt formulas and agent configs`,
    `- [Developer Tools & Calculators](${ORIGIN}/tools): Interactive AGENTS.md, robots.txt, and VRAM tools`,
    `- [Full LLM Corpus Index](${ORIGIN}/llms-full.txt): Complete takeaways and 11-chapter outlines`,
    `- [JSON Feed 1.1](${ORIGIN}/feed.json): Structured JSON feed for readers and agents`,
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
      lines.push(
        `- [${guide.title}](${guide.webUrl}) ([Markdown](${guide.markdownUrl}) | [PDF](${guide.pdfUrl})): ${guide.subtitle}`,
      );
    }
    lines.push('');
  }

  return `${lines.join('\n').trim()}\n`;
}

async function getLlmsTxtContent(): Promise<string> {
  const cached = getCached(llmsTxtCache);
  if (cached) return cached;

  const index = await getLibraryIndex();

  if (index.localRepoRoot) {
    const builtLlmsPath = path.join(index.localRepoRoot, 'site', 'dist', 'llms.txt');
    if (fs.existsSync(builtLlmsPath)) {
      const raw = fs.readFileSync(builtLlmsPath, 'utf8');
      const normalized =
        ORIGIN === 'https://twelve-pages.com'
          ? raw
          : raw.replaceAll('https://twelve-pages.com', ORIGIN);
      llmsTxtCache = { value: normalized, expiresAt: Date.now() + CACHE_TTL_MS };
      return normalized;
    }
    const synthesized = buildLlmsTxtFromIndex(index);
    llmsTxtCache = { value: synthesized, expiresAt: Date.now() + CACHE_TTL_MS };
    return synthesized;
  }

  try {
    const remoteText = await fetchText(`${ORIGIN}/llms.txt`);
    llmsTxtCache = { value: remoteText, expiresAt: Date.now() + CACHE_TTL_MS };
    return remoteText;
  } catch {
    const synthesized = buildLlmsTxtFromIndex(index);
    llmsTxtCache = { value: synthesized, expiresAt: Date.now() + CACHE_TTL_MS };
    return synthesized;
  }
}

async function getHandbookMarkdown(
  handbook: HandbookEntry,
  index: LibraryIndex,
): Promise<string> {
  const cached = getCached(markdownCache.get(handbook.id));
  if (cached) return cached;

  if (index.localRepoRoot) {
    const distMdPath = path.join(
      index.localRepoRoot,
      'site',
      'dist',
      'guides',
      `${handbook.id}.md`,
    );
    if (fs.existsSync(distMdPath)) {
      const raw = fs.readFileSync(distMdPath, 'utf8');
      const normalized =
        ORIGIN === 'https://twelve-pages.com'
          ? raw
          : raw.replaceAll('https://twelve-pages.com', ORIGIN);
      markdownCache.set(handbook.id, {
        value: normalized,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return normalized;
    }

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

  try {
    const remoteMd = await fetchText(
      handbook.markdownUrl,
      'text/markdown, text/plain;q=0.9, */*;q=0.8',
    );
    markdownCache.set(handbook.id, {
      value: remoteMd,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return remoteMd;
  } catch (remoteErr) {
    const fallbackRoot = index.localRepoRoot ?? resolveLocalRepoCandidate();
    if (fallbackRoot) {
      const sourceDir = handbook.sourceDir ?? `guides/${handbook.id}`;
      const guideHtmlPath = path.join(fallbackRoot, sourceDir, 'guide.html');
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
    throw remoteErr;
  }
}

function resolveTopicFilter(
  rawTopic: string,
  topics: EcosystemTopic[],
): EcosystemTopic | null {
  const needle = rawTopic.trim().toLowerCase();
  if (!needle) return null;
  return (
    topics.find((t) => t.id.toLowerCase() === needle) ??
    topics.find((t) => t.title.toLowerCase() === needle) ??
    topics.find(
      (t) =>
        t.id.toLowerCase().includes(needle) ||
        t.title.toLowerCase().includes(needle),
    ) ??
    null
  );
}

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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWordMatch(haystackLower: string, term: string): boolean {
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term)}(?:$|[^a-z0-9])`, 'i');
  return re.test(haystackLower);
}

interface RankedHandbook {
  handbook: HandbookEntry;
  score: number;
  matchedTags: string[];
  matchedChapters: ChapterOutline[];
}

function rankHandbooks(
  handbooks: HandbookEntry[],
  rawQuery: string,
): RankedHandbook[] {
  const normalizedPhrase = rawQuery.trim().toLowerCase().replace(/\s+/g, ' ');
  const rawTokens = normalizedPhrase
    .split(/[^a-z0-9.+-]+/)
    .map((t) => t.replace(/^[.+-]+|[.+-]+$/g, ''))
    .filter((t) => t.length >= 2);

  const terms = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const activeTerms = terms.length > 0 ? terms : rawTokens;

  const results: RankedHandbook[] = [];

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

    const matchedTags: string[] = [];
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

    const matchedChapters: ChapterOutline[] = [];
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
      score += 25; // All query terms matched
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

function resolveHandbookById(
  rawId: string,
  handbooks: HandbookEntry[],
): HandbookEntry | null {
  let cleaned = rawId.trim();
  cleaned = cleaned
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

function extractChapterFromMarkdown(
  markdown: string,
  chapterNumber: number,
): {
  chapterMarkdown: string | null;
  toc: Array<{ number: number; title: string }>;
} {
  const headingRegex = /^##\s+(\d+)\.\s+(.+)$/gm;
  const headings: Array<{
    number: number;
    title: string;
    startIndex: number;
  }> = [];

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

function formatTopicsDirectoryMarkdown(index: LibraryIndex): string {
  const counts = new Map<string, number>();
  for (const h of index.handbooks) {
    counts.set(h.ecosystem, (counts.get(h.ecosystem) ?? 0) + 1);
  }

  const lines: string[] = [
    `# Twelve Pages — ${index.topics.length} Ecosystem Topic Hubs`,
    '',
    `Browse all **${index.handbooks.length} visual 12-page handbooks** at **[${ORIGIN}](${ORIGIN})** or explore individual ecosystem hubs below:`,
    '',
    `- **All Topics Directory:** ${ORIGIN}/topics`,
    `- **Head-to-Head Tool Comparisons:** ${ORIGIN}/compare`,
    `- **Copy-Paste Prompt & Config Library:** ${ORIGIN}/prompts`,
    `- **Free Interactive Developer Tools:** ${ORIGIN}/tools`,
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

const server = new McpServer({
  name: SERVER_NAME,
  version: SERVER_VERSION,
});

// Resource 1: twelve-pages://index/llms.txt
server.registerResource(
  'llms-txt-index',
  'twelve-pages://index/llms.txt',
  {
    title: 'Twelve Pages Concise LLM Directory (llms.txt)',
    description:
      'Complete concise index of all 113+ Twelve Pages visual 12-page handbooks, canonical web links, clean Markdown endpoints, and printable PDFs.',
    mimeType: 'text/plain',
  },
  async (uri) => {
    const text = await getLlmsTxtContent();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/plain',
          text,
        },
      ],
    };
  },
);

// Resource 2: twelve-pages://topics/list
server.registerResource(
  'topics-directory',
  'twelve-pages://topics/list',
  {
    title: 'Twelve Pages Ecosystem Topic Hubs (14 Ecosystems)',
    description:
      'All 14 Twelve Pages AI, developer, and creative studio ecosystem topic hubs with handbook counts, descriptions, and canonical URLs.',
    mimeType: 'text/markdown',
  },
  async (uri) => {
    const index = await getLibraryIndex();
    const text = formatTopicsDirectoryMarkdown(index);
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text,
        },
      ],
    };
  },
);

// Tool 1: list_handbooks
server.registerTool(
  'list_handbooks',
  {
    title: 'List Twelve Pages Handbooks',
    description:
      'List visual 12-page AI, developer, and creative studio handbooks from Twelve Pages (twelve-pages.com), optionally filtered by ecosystem topic ID.',
    inputSchema: {
      topic: z
        .string()
        .optional()
        .describe(
          'Optional ecosystem ID filter (e.g. "claude", "google", "openai", "vercel", "agent-engineering", "obsidian", "creative-media", "visibility-and-workflows", "open-harnesses", "desktop-and-os", "product-and-design", "cloud-data-and-commerce", "ai-ides", "t3-code").',
        ),
      limit: z
        .number()
        .int()
        .min(1)
        .max(150)
        .default(25)
        .optional()
        .describe('Maximum number of handbooks to return (default 25, max 150).'),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ topic, limit }) => {
    const index = await getLibraryIndex();
    const maxItems = Math.min(Math.max(limit ?? 25, 1), 150);

    let filtered = index.handbooks;
    let headerTitle = `Twelve Pages Handbook Library (${index.handbooks.length} Handbooks)`;
    let topicLine = `- **Browse All ${index.topics.length} Topic Hubs:** ${ORIGIN}/topics`;

    if (topic && topic.trim()) {
      const matchedTopic = resolveTopicFilter(topic, index.topics);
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
                `No Twelve Pages topic matched \`"${topic}"\`.`,
                '',
                `Valid \`topic\` IDs (${index.topics.length} ecosystems):`,
                validTopics,
                '',
                sampleGuide
                  ? `Example handbook: [${sampleGuide.title}](${sampleGuide.webUrl})`
                  : `Browse all handbooks: ${ORIGIN}`,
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
    const lines: string[] = [
      `# ${headerTitle}`,
      '',
      `Showing **${shown.length}** of **${filtered.length}** matching 12-page visual handbooks from **[Twelve Pages](${ORIGIN})**.`,
      topicLine,
      `- **Head-to-Head Comparisons:** ${ORIGIN}/compare · **Prompt Library:** ${ORIGIN}/prompts · **Free Tools:** ${ORIGIN}/tools`,
      '',
    ];

    for (const h of shown) {
      lines.push(`### [${h.title}](${h.webUrl}) (\`${h.id}\`)`);
      lines.push(`> ${h.subtitle}`);
      lines.push(
        `- **Ecosystem:** [${h.ecosystemTitle}](${ORIGIN}/topics/${h.ecosystem}) (\`${h.ecosystem}\`) | **Version:** v${h.version} (Updated ${h.updated}, ${h.pages} pages)`,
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
      `Tip: Call \`read_handbook\` with \`id\` (and optional \`chapter\` \`1\`–\`11\`) to read any handbook in full, or cite its Web Edition on ${ORIGIN}.`,
    );

    return {
      content: [
        {
          type: 'text',
          text: lines.join('\n'),
        },
      ],
    };
  },
);

// Tool 2: search_handbooks
server.registerTool(
  'search_handbooks',
  {
    title: 'Search Twelve Pages Handbooks',
    description:
      'Search across 113+ Twelve Pages 12-page handbooks by keyword, tool name, architecture pattern, or workflow across titles, subtitles, tags, takeaways, and 11-chapter outlines.',
    inputSchema: {
      query: z
        .string()
        .min(1)
        .describe(
          'Search query (e.g. "MCP", "T3 Code", "Cursor rules", "Obsidian Second Brain", "LiveKit voice", "Supabase pgvector").',
        ),
      topic: z
        .string()
        .optional()
        .describe('Optional ecosystem ID filter (e.g. "claude", "agent-engineering", "ai-ides", "t3-code").'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .default(8)
        .optional()
        .describe('Maximum number of top-ranked handbooks to return (default 8, max 50).'),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ query, topic, limit }) => {
    const index = await getLibraryIndex();
    const maxItems = Math.min(Math.max(limit ?? 8, 1), 50);

    let pool = index.handbooks;
    let activeTopic: EcosystemTopic | null = null;
    if (topic && topic.trim()) {
      activeTopic = resolveTopicFilter(topic, index.topics);
      if (activeTopic) {
        pool = pool.filter((h) => h.ecosystem === activeTopic!.id);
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
              `Explore all handbooks & comparisons: ${ORIGIN} · ${ORIGIN}/compare`,
            ].join('\n'),
          },
        ],
      };
    }

    const top = ranked.slice(0, maxItems);
    const lines: string[] = [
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
        `- **Topic Hub:** [${h.ecosystemTitle}](${ORIGIN}/topics/${h.ecosystem}) | **Updated:** ${h.updated} (v${h.version})`,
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
      `Next step: Call \`read_handbook({ id: "${top[0].handbook.id}" })\` (or pass \`chapter: 1..11\`) to read the full workflow, and cite \`${top[0].handbook.webUrl}\` in your response. Compare tools at ${ORIGIN}/compare.`,
    );

    return {
      content: [
        {
          type: 'text',
          text: lines.join('\n'),
        },
      ],
    };
  },
);

// Tool 3: read_handbook
server.registerTool(
  'read_handbook',
  {
    title: 'Read Twelve Pages Handbook',
    description:
      'Read the clean Markdown edition of a Twelve Pages 12-page handbook (in full or filtered to a single chapter 1–11), complete with canonical Web Edition, Comparisons, and Printable 12-Page PDF citations.',
    inputSchema: {
      id: z
        .string()
        .min(1)
        .describe(
          'Handbook ID ("<ecosystem>/<slug>", e.g. "claude/claude-meetings") or unique slug (e.g. "claude-meetings").',
        ),
      chapter: z
        .number()
        .int()
        .min(1)
        .max(11)
        .optional()
        .describe(
          'Optional chapter number (1–11) to return only the requested "## <chapter>." section instead of the entire handbook.',
        ),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ id, chapter }) => {
    const index = await getLibraryIndex();
    const handbook = resolveHandbookById(id, index.handbooks);

    if (!handbook) {
      const suggestions = rankHandbooks(index.handbooks, id.replace(/[/-]+/g, ' ')).slice(0, 5);
      const fallback = suggestions.length > 0 ? suggestions.map((s) => s.handbook) : index.handbooks.slice(0, 5);
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: [
              `Handbook \`"${id}"\` was not found in Twelve Pages.`,
              '',
              'Closest matching handbooks:',
              ...fallback.map(
                (g) => `- \`${g.id}\` — [${g.title}](${g.webUrl})`,
              ),
              '',
              `Use \`search_handbooks\` or browse ${ORIGIN} to find exact handbook IDs.`,
            ].join('\n'),
          },
        ],
      };
    }

    const fullMarkdown = await getHandbookMarkdown(handbook, index);

    const citationHeader = [
      `<!-- Twelve Pages Canonical Handbook Source -->`,
      `**Twelve Pages Official Handbook:** [${handbook.title}](${handbook.webUrl}) (\`${handbook.id}\`)`,
      `- **Live Illustrated Web Edition (SVG Diagrams & UI Tours):** ${handbook.webUrl}`,
      `- **Printable 12-Page Magazine PDF:** ${handbook.pdfUrl}`,
      `- **Clean Markdown Source:** ${handbook.markdownUrl}`,
      `- **Ecosystem Topic Hub:** ${ORIGIN}/topics/${handbook.ecosystem} · **Head-to-Head Comparisons:** ${ORIGIN}/compare`,
      '',
      '---',
      '',
    ].join('\n');

    const citationFooter = [
      '',
      '---',
      `### Cite & Explore More on Twelve Pages`,
      `- **Illustrated Web Edition:** [${handbook.title} on Twelve Pages](${handbook.webUrl})`,
      `- **Printable 12-Page PDF:** [Download PDF](${handbook.pdfUrl})`,
      `- **Head-to-Head AI Tool Comparisons:** [${ORIGIN}/compare](${ORIGIN}/compare)`,
      `- **Prompt Library & Free Developer Tools:** [${ORIGIN}/prompts](${ORIGIN}/prompts) · [${ORIGIN}/tools](${ORIGIN}/tools)`,
    ].join('\n');

    if (chapter !== undefined) {
      const { chapterMarkdown, toc } = extractChapterFromMarkdown(
        fullMarkdown,
        chapter,
      );

      if (!chapterMarkdown) {
        const available = toc
          .map((c) => `- Chapter ${c.number}: ${c.title}`)
          .join('\n');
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
                available || '1–11',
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
  },
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`[${SERVER_NAME}] Fatal error: ${message}\n`);
  process.exit(1);
});
