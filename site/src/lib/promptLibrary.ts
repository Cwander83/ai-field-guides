import { parse, type HTMLElement } from 'node-html-parser';
import { parseGuide } from './parseGuide';
import type { EnrichedGuide, GoalId, GuideChapter } from '../types/guide';

export type PromptRecipeKind =
  | 'Prompt Formula'
  | 'Agent Config'
  | 'CLI & Automation';

export interface PromptRecipe {
  id: string;
  title: string;
  category: string;
  kind: PromptRecipeKind;
  code: string;
  summary: string;
  guideId: string;
  guideTitle: string;
  guideUrl: string;
  chapterUrl: string;
  ecosystem: string;
  ecosystemShort: string;
  goals: GoalId[];
}

const CHAPTER_PRIORITY_ORDER = [7, 8, 5, 6, 9, 4, 10, 3, 2, 11, 1, 12];
const CHAPTER_RANK = new Map<number, number>(
  CHAPTER_PRIORITY_ORDER.map((num, idx) => [num, idx]),
);

const EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

const INLINE_HTML_TAG_RE =
  /<\/?(?:code|span|strong|b|em|i|u|mark|small|kbd|samp|sub|sup|a|font|wbr)(?:\s[^>]*)?>/gi;

const GENERIC_TITLE_RE =
  /^(?:snippet(?:\s*#?\d+)?|code(?:\s+block|\s+example)?|example(?:\s*#?\d+)?|prompt(?:\s*#?\d+)?|copy(?:\s+snippet)?|template|sample|output|input|command|commands|configuration|config|bash|shell|json|yaml|toml|python|typescript)$/i;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&mdash;/gi, '--')
    .replace(/&ndash;/gi, '-')
    .replace(/&hellip;/gi, '...')
    .replace(/&bull;/gi, '*')
    .replace(/&middot;/gi, '·')
    .replace(/&rarr;/gi, '->')
    .replace(/&larr;/gi, '<-')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/gi, '&');
}

function stripEmojis(value: string): string {
  return value.replace(EMOJI_STRIP_RE, '');
}

function cleanPlainText(raw: string): string {
  return stripEmojis(decodeHtmlEntities(raw))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCleanPreCode(pre: HTMLElement): string {
  const rawInner = pre.innerHTML
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(INLINE_HTML_TAG_RE, '');

  const decoded = stripEmojis(decodeHtmlEntities(rawInner))
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return decoded;
}

function isPureAsciiDiagramOrTree(code: string): boolean {
  const boxChars = (code.match(/[┌┐└┘├┤┬┴┼─│═║╔╗╚╝]/g) ?? []).length;
  if (boxChars > 12 && boxChars / code.length > 0.05) {
    return true;
  }
  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 4) {
    const treeLines = lines.filter((l) => /^(?:[├└│]|--|\+--)/.test(l)).length;
    if (treeLines / lines.length >= 0.6) {
      return true;
    }
  }
  return false;
}

function classifyRecipeKind(
  code: string,
  titleHint: string,
  chapterTitle: string,
): PromptRecipeKind {
  const trimmed = code.trim();
  const contextMeta = `${titleHint} ${chapterTitle}`;

  // 1. Check for Agent Config (JSON, YAML, TOML, AGENTS.md, CLAUDE.md, SKILL.md, Modelfile, rules)
  const strippedLeadingComments = trimmed
    .replace(/^(?:\s*(?:\/\/|#|--|\/\*[\s\S]*?\*\/)[^\n]*\n)+/, '')
    .trim();

  if (
    (strippedLeadingComments.startsWith('{') &&
      strippedLeadingComments.endsWith('}')) ||
    (strippedLeadingComments.startsWith('[') &&
      strippedLeadingComments.endsWith(']') &&
      strippedLeadingComments.includes(':'))
  ) {
    return 'Agent Config';
  }

  if (
    /^FROM\s+\S+/m.test(trimmed) &&
    /^(?:PARAMETER|SYSTEM|TEMPLATE|ADAPTER)\s+/m.test(trimmed)
  ) {
    return 'Agent Config';
  }

  if (
    /^---\s*\n[\s\S]+?\n---/m.test(trimmed) ||
    /^\[[a-zA-Z0-9_."-]+\]\s*$/m.test(strippedLeadingComments)
  ) {
    return 'Agent Config';
  }

  if (
    /\b(?:AGENTS\.md|CLAUDE\.md|SKILL\.md|Modelfile|mcp\.json|opencode\.json|hooks\.json|plugin\.json|settings\.json|config\.toml|claude_desktop_config|\.cursor\/rules|\.mdc|\.windsurfrules|\.clinerules|\.aider\.conf|mcpServers)\b/i.test(
      `${trimmed.split('\n')[0]} ${titleHint}`,
    ) &&
    !/^(?:\$\s*)?(?:claude|codex|opencode|aider|goose|ollama|npx|npm|curl|git)\s+/m.test(
      strippedLeadingComments,
    )
  ) {
    return 'Agent Config';
  }

  // 2. Check for CLI & Automation before loose YAML key heuristics so JS object literals in code classify accurately
  const cliCommandRe =
    /^(?:\$\s*)?(?:npm|npx|pnpm|yarn|bun|pip3?|pipx|uv|uvx|python3?|node|tsx|ts-node|curl|wget|git|gh|docker|docker-compose|kubectl|brew|sudo|apt|apt-get|cargo|go|rustc|claude|codex|opencode|aider|goose|ollama|agy|firebase|android|vercel|wrangler|supabase|stripe|linear|ffmpeg|playwright|duckdb|psql|sqlite3|jq|rg|grep|find|chmod|mkdir|export|env|cat\s+<<|ssh|tailscale)\b/m;

  const codeSyntaxRe =
    /\b(?:import\s+[\s\S]{1,80}?\s+from\s+['"]|from\s+[a-zA-Z0-9_.]+\s+import\s+|require\(['"][^'"]+['"]\)|export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class|interface|type)\b|(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=|await\s+[A-Za-z_$][\w$.]*\s*\(|async\s+def\s+\w+\s*\(|def\s+\w+\s*\(|function\s+\w+\s*\(|SELECT\s+[\s\S]+\s+FROM\s+|CREATE\s+(?:TABLE|INDEX|POLICY|FUNCTION|TRIGGER|EXTENSION)\b|ALTER\s+TABLE\b|Firebase\.initialize|dependencies\s*\{)\b/;

  if (cliCommandRe.test(strippedLeadingComments) || codeSyntaxRe.test(trimmed)) {
    return 'CLI & Automation';
  }

  const yamlKeyLines = strippedLeadingComments
    .split('\n')
    .filter((line) => /^[a-z_][a-z0-9_-]{1,28}:\s*(?:\S|$)/i.test(line.trim()));
  const looksLikeNaturalPromptYaml =
    /^(?:Role|Task|Goal|Objective|Context|Audience|Constraints|Output(?:\s+Format)?|Instructions|Persona|Style|Tone|Scene|Subject|Camera|Lighting):/im.test(
      strippedLeadingComments,
    );
  if (yamlKeyLines.length >= 3 && !looksLikeNaturalPromptYaml) {
    return 'Agent Config';
  }

  if (
    /\b(?:CLI|SDK|Bash|Shell|Terminal|Python|TypeScript|GitHub Actions|Cron|SQL)\b/i.test(
      contextMeta,
    ) &&
    /[{};()=$]/.test(trimmed) &&
    !looksLikeNaturalPromptYaml
  ) {
    return 'CLI & Automation';
  }

  // 3. Otherwise Prompt Formula
  return 'Prompt Formula';
}

function normalizeCandidateTitle(raw: string): string {
  let text = cleanPlainText(raw);
  if (!text) return '';

  // Remove bracketed or numbered prefixes like "[1. Named Hook & Event] ..." or "1. Foo" or "1 Foo"
  const bracketMatch = text.match(/^\[(?:\d+[.)]?\s*)?([^\]]{4,70})\]/);
  if (bracketMatch) {
    text = bracketMatch[1].trim();
  }

  text = text
    .replace(/^(?:Step|Recipe|Pattern|Formula|Prompt|Phase|Part)\s*\d+\s*[:.—–•·*|-]\s*/i, '')
    .replace(/^\d{1,2}(?:[.)]|\s+-|\s+—|\s+[•·*]|\s+)\s*(?=[A-Z@/.`a-z])/, '')
    .replace(/\s*[•·*|]\s*(?:pip|npm|npx|pnpm|uv|brew|cargo)\s+install\b.*$/i, '')
    .replace(/[:.—–-]+$/, '')
    .trim();

  if (text.length > 82) {
    const cut = text.slice(0, 79);
    const spaceIdx = cut.lastIndexOf(' ');
    text = `${(spaceIdx > 40 ? cut.slice(0, spaceIdx) : cut).trim()}...`;
  }

  if (text.length < 4 || GENERIC_TITLE_RE.test(text)) {
    return '';
  }
  return text;
}

function isHeadingLikeElement(el: HTMLElement): boolean {
  const tag = el.tagName?.toUpperCase() ?? '';
  if (tag === 'H3' || tag === 'H4' || tag === 'H5') return true;
  const cls = el.getAttribute('class') ?? '';
  if (/\b(?:card|callout|grid-2|grid-3|guide-auto-grid-2|guide-auto-grid-3|table-scroll-wrap)\b/.test(cls)) {
    return false;
  }
  if (/\b(?:card-title|callout-title|pillar-title)\b/.test(cls)) return true;
  if (tag === 'DIV' || tag === 'P' || tag === 'STRONG') {
    const text = cleanPlainText(el.text);
    if (text.length >= 5 && text.length <= 78 && !/[.?!]$/.test(text)) {
      return true;
    }
    const firstChild = el.childNodes.find((n) => n.nodeType === 1) as
      | HTMLElement
      | undefined;
    if (
      firstChild &&
      (firstChild.tagName?.toUpperCase() === 'STRONG' ||
        firstChild.tagName?.toUpperCase() === 'B')
    ) {
      const strongText = cleanPlainText(firstChild.text);
      if (strongText.length >= 5 && strongText.length <= 75) {
        return true;
      }
    }
  }
  return false;
}

function extractHeadingTextFromElement(el: HTMLElement): string {
  const tag = el.tagName?.toUpperCase() ?? '';
  if (tag === 'H3' || tag === 'H4' || tag === 'H5') {
    return normalizeCandidateTitle(el.text);
  }
  const cls = el.getAttribute('class') ?? '';
  if (/\b(?:card-title|callout-title)\b/.test(cls)) {
    return normalizeCandidateTitle(el.text);
  }
  const plain = cleanPlainText(el.text);
  if (plain.length >= 5 && plain.length <= 78 && !/[.?!]$/.test(plain)) {
    return normalizeCandidateTitle(plain);
  }
  const strong = el.querySelector('strong, b');
  if (strong) {
    const sText = normalizeCandidateTitle(strong.text);
    if (sText) return sText;
  }
  return '';
}

function findPrecedingTitle(
  block: HTMLElement,
  code: string,
  chapter: GuideChapter,
  guide: EnrichedGuide,
): string {
  // 1. Walk immediate preceding siblings inside the block's own card/container first
  let cursor: HTMLElement | null = block;
  let depth = 0;
  while (cursor && depth < 4) {
    let prev = cursor.previousElementSibling;
    let steps = 0;
    while (prev && steps < 4) {
      if (isHeadingLikeElement(prev)) {
        const candidate = extractHeadingTextFromElement(prev);
        if (candidate) return candidate;
      }
      prev = prev.previousElementSibling;
      steps += 1;
    }

    const parent = cursor.parentNode as HTMLElement | null;
    if (!parent || parent.tagName === undefined) break;
    const parentCls = parent.getAttribute('class') ?? '';
    const parentHeading = parent.querySelector(
      ':scope > h3, :scope > h4, :scope > .card-title, :scope > .callout-title',
    );
    if (parentHeading && parentHeading !== cursor) {
      // Only accept a chapter-root h3/h4 if it actually appears BEFORE cursor in DOM order
      const children = parent.childNodes.filter((n) => n.nodeType === 1) as HTMLElement[];
      const cursorIdx = children.indexOf(cursor);
      const headingCandidates = children
        .slice(0, cursorIdx >= 0 ? cursorIdx : children.length)
        .filter((el) => isHeadingLikeElement(el));
      const nearestBefore = headingCandidates[headingCandidates.length - 1];
      if (nearestBefore) {
        const candidate = extractHeadingTextFromElement(nearestBefore);
        if (candidate) return candidate;
      }
    }

    // If we hit a card/callout boundary without a heading inside it, check leading code comment before crossing out of the card
    if (/\b(?:card|callout|guide-inset-box)\b/.test(parentCls)) {
      const firstLine = code.split('\n')[0]?.trim() ?? '';
      const commentMatch = firstLine.match(/^(?:#|\/\/|--)\s*(.+)$/);
      if (commentMatch) {
        const fromComment = normalizeCandidateTitle(commentMatch[1]);
        if (fromComment && fromComment.length >= 10) {
          return fromComment;
        }
      }
    }

    if (parentCls.includes('chapter-root')) break;
    cursor = parent;
    depth += 1;
  }

  // 2. Fallback: check leading comment in code
  const firstLine = code.split('\n')[0]?.trim() ?? '';
  const commentMatch = firstLine.match(/^(?:#|\/\/|--)\s*(.+)$/);
  if (commentMatch) {
    const fromComment = normalizeCandidateTitle(commentMatch[1]);
    if (fromComment && fromComment.length >= 10) {
      return fromComment;
    }
  }

  // 3. Fallback: Chapter title
  const fromChapter = normalizeCandidateTitle(chapter.title);
  if (fromChapter) {
    return fromChapter;
  }

  return `${guide.title} Workflow Recipe`;
}

function extractContextSummary(
  block: HTMLElement,
  rawTitle: string,
  chapter: GuideChapter,
  guide: EnrichedGuide,
): string {
  const candidates: string[] = [];
  const normTitleLower = rawTitle.toLowerCase();

  const isUsefulProse = (txt: string): boolean => {
    if (txt.length < 42) return false;
    const lower = txt.toLowerCase();
    if (lower === normTitleLower || normTitleLower.includes(lower)) return false;
    if (/^\d+[.)]\s+\S+/.test(txt) && txt.length < 65 && !/[.?!]$/.test(txt)) return false;
    return true;
  };

  let prev = block.previousElementSibling;
  let steps = 0;
  while (prev && steps < 3) {
    if (prev.tagName?.toUpperCase() === 'P') {
      const txt = cleanPlainText(prev.text);
      if (isUsefulProse(txt)) candidates.push(txt);
    }
    prev = prev.previousElementSibling;
    steps += 1;
  }

  const container = block.closest('.card, .callout, .guide-inset-box');
  if (container) {
    for (const p of container.querySelectorAll('p')) {
      const txt = cleanPlainText(p.text);
      if (isUsefulProse(txt)) candidates.push(txt);
    }
  }

  if (chapter.leadHtml) {
    const leadDoc = parse(`<div>${chapter.leadHtml}</div>`);
    const leadTxt = cleanPlainText(leadDoc.text);
    if (isUsefulProse(leadTxt)) candidates.push(leadTxt);
  }

  candidates.push(cleanPlainText(guide.subtitle));

  const chosen = candidates[0] ?? cleanPlainText(guide.subtitle);
  if (chosen.length <= 165) return chosen;

  const truncated = chosen.slice(0, 162);
  const lastSpace = truncated.lastIndexOf(' ');
  return `${(lastSpace > 100 ? truncated.slice(0, lastSpace) : truncated).replace(/[.,;:—–-]+$/, '')}...`;
}

function detectLanguageSuffix(code: string): string {
  if (/\bfrom\s+\S+\s+import\b|\bimport\s+asyncio\b|\bdef\s+\w+\(/.test(code)) {
    return 'Python';
  }
  if (/\bimport\s+\{[^}]+\}\s+from\b|\bexport\s+(?:async\s+)?function\b/.test(code)) {
    return 'TypeScript';
  }
  if (/^\s*\{[\s\S]*\}\s*$/.test(code)) {
    return 'JSON';
  }
  if (/^(?:\$\s*)?(?:npx|npm|curl|claude|codex|opencode|aider|goose|ollama|git|docker)\b/m.test(code)) {
    return 'CLI';
  }
  return '';
}

function contextualizeTitle(
  rawTitle: string,
  guide: EnrichedGuide,
  code: string,
  usedTitlesInGuide: Set<string>,
): string {
  let title = rawTitle;

  // Contextualize very short titles with guide title so cards stand alone in global search
  if (title.length < 16 && !title.toLowerCase().includes(guide.title.toLowerCase().slice(0, 8))) {
    title = `${guide.title}: ${title}`;
  }

  if (usedTitlesInGuide.has(title.toLowerCase())) {
    const suffix = detectLanguageSuffix(code);
    if (suffix && !title.toLowerCase().includes(suffix.toLowerCase())) {
      title = `${title} (${suffix})`;
    } else {
      title = `${guide.title}: ${title}`;
    }
  }

  let deduped = title;
  let seq = 2;
  while (usedTitlesInGuide.has(deduped.toLowerCase())) {
    deduped = `${title} (${seq})`;
    seq += 1;
  }
  usedTitlesInGuide.add(deduped.toLowerCase());
  return deduped;
}

export function extractPromptLibrary(
  guides: EnrichedGuide[],
  perGuideCap = 2,
): PromptRecipe[] {
  if (perGuideCap <= 0) return [];

  const recipes: PromptRecipe[] = [];
  const globalSeenCode = new Set<string>();

  for (const guide of guides) {
    const parsed = parseGuide(guide);
    const orderedChapters = [...parsed.chapters].sort((a, b) => {
      const rankA = CHAPTER_RANK.get(a.number) ?? 99 + a.number;
      const rankB = CHAPTER_RANK.get(b.number) ?? 99 + b.number;
      return rankA - rankB;
    });

    interface CandidateRecipe {
      chapter: GuideChapter;
      rawTitle: string;
      kind: PromptRecipeKind;
      code: string;
      summary: string;
    }

    const guideCandidates: CandidateRecipe[] = [];

    for (const chapter of orderedChapters) {
      const doc = parse(`<div class="chapter-root">${chapter.bodyHtml}</div>`);
      const copyableBlocks = doc.querySelectorAll('.copyable-block');

      for (const block of copyableBlocks) {
        const pre = block.querySelector('pre');
        if (!pre) continue;

        const code = extractCleanPreCode(pre);
        if (code.length < 60 || code.length > 950) continue;
        if (isPureAsciiDiagramOrTree(code)) continue;

        const codeFingerprint = code.replace(/\s+/g, ' ').toLowerCase();
        if (globalSeenCode.has(codeFingerprint)) continue;

        const rawTitle = findPrecedingTitle(block, code, chapter, guide);
        const kind = classifyRecipeKind(code, rawTitle, chapter.title);
        const summary = extractContextSummary(block, rawTitle, chapter, guide);

        guideCandidates.push({
          chapter,
          rawTitle,
          kind,
          code,
          summary,
        });
      }
    }

    if (guideCandidates.length === 0) continue;

    // Select up to perGuideCap candidates, preferring Prompt Formula / Agent Config diversity when available
    const selectedForGuide: CandidateRecipe[] = [];
    const usedKinds = new Set<PromptRecipeKind>();

    // First pass: pick highest-priority candidate of distinct kinds
    for (const cand of guideCandidates) {
      if (selectedForGuide.length >= perGuideCap) break;
      const fp = cand.code.replace(/\s+/g, ' ').toLowerCase();
      if (globalSeenCode.has(fp)) continue;
      if (!usedKinds.has(cand.kind)) {
        selectedForGuide.push(cand);
        usedKinds.add(cand.kind);
        globalSeenCode.add(fp);
      }
    }

    // Second pass: fill remaining slots in chapter priority order
    for (const cand of guideCandidates) {
      if (selectedForGuide.length >= perGuideCap) break;
      if (selectedForGuide.includes(cand)) continue;
      const fp = cand.code.replace(/\s+/g, ' ').toLowerCase();
      if (globalSeenCode.has(fp)) continue;
      selectedForGuide.push(cand);
      globalSeenCode.add(fp);
    }

    const usedTitlesInGuide = new Set<string>();
    selectedForGuide.forEach((cand, idx) => {
      const finalTitle = contextualizeTitle(
        cand.rawTitle,
        guide,
        cand.code,
        usedTitlesInGuide,
      );
      const category = cleanPlainText(cand.chapter.sectionTag) || guide.ecosystemShort;

      recipes.push({
        id: `${guide.ecosystem}-${guide.slug}-ch${cand.chapter.number}-${idx + 1}`,
        title: finalTitle,
        category,
        kind: cand.kind,
        code: cand.code,
        summary: cand.summary,
        guideId: guide.id,
        guideTitle: guide.title,
        guideUrl: guide.url,
        chapterUrl: `${guide.url}#${cand.chapter.id}`,
        ecosystem: guide.ecosystem,
        ecosystemShort: guide.ecosystemShort,
        goals: guide.goals,
      });
    });
  }

  return recipes;
}
