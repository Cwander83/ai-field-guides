#!/usr/bin/env node
/**
 * Twelve Pages — LinkedIn / X 12-Page Visual Carousel Exporter
 *
 * Generates ready-to-post visual carousel slides (PNG), a multi-page LinkedIn
 * Document Carousel PDF, and companion social copy (post-copy.md) from any
 * Twelve Pages handbook using zero external dependencies beyond sharp,
 * node-html-parser, and typescript (already installed in site/).
 *
 * Usage:
 *   npm --prefix site run carousel -- <guide-id-or-slug>
 *   npm --prefix site run carousel -- t3-code/t3-code-complete-field-guide
 *   npm --prefix site run carousel -- t3-code-complete-field-guide --slides 8 --format square
 *   npm --prefix site run carousel -- --list
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse as parseHtml } from 'node-html-parser';
import sharp from 'sharp';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_DIR = path.resolve(__dirname, '..');
const SITE_ORIGIN = 'https://twelve-pages.com';

const FORMATS = {
  portrait: { width: 1080, height: 1350, label: '1080x1350 (4:5 LinkedIn/X portrait)' },
  square: { width: 1080, height: 1080, label: '1080x1080 (1:1 square)' },
};

const PALETTE = {
  bgPage: '#FAF8F4',
  bgSurface: '#FFFFFF',
  bgSubtle: '#F3EFE6',
  borderHair: '#E4DED2',
  inkMain: '#181714',
  inkMuted: '#575248',
  accent: '#B45309',
  accentDark: '#92400E',
  accentTint: '#FEF3C7',
  codeBg: '#1C1917',
  codeInk: '#F5F2EB',
};

const COLOR_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

function printUsage() {
  console.log(`
Twelve Pages — Visual Carousel Exporter (LinkedIn PDF + X/Bluesky PNGs)

Usage:
  npm --prefix site run carousel -- <guide-id-or-slug> [options]

Options:
  --slides <12|8>            Number of slides (default: 12)
  --format <portrait|square> Slide aspect ratio (default: portrait 1080x1350)
  --out <dir>                Output directory (default: site/dist-carousels/<ecosystem>-<slug>)
  --no-pdf                   Skip generating the combined LinkedIn carousel PDF
  --list                     List all available guide IDs
  -h, --help                 Show this help message

Examples:
  npm --prefix site run carousel -- t3-code/t3-code-complete-field-guide
  npm --prefix site run carousel -- claude-code --slides 8 --format square
`);
}

function parseCliArgs(argv) {
  const args = {
    query: '',
    slides: 12,
    format: 'portrait',
    outDir: '',
    pdf: true,
    list: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      args.help = true;
    } else if (token === '--list') {
      args.list = true;
    } else if (token === '--no-pdf') {
      args.pdf = false;
    } else if (token === '--slides') {
      const val = Number(argv[++i]);
      if (val !== 8 && val !== 12) {
        throw new Error(`Invalid --slides value "${val}". Supported values: 8 or 12.`);
      }
      args.slides = val;
    } else if (token === '--format') {
      const val = String(argv[++i] || '').toLowerCase();
      if (!FORMATS[val]) {
        throw new Error(`Invalid --format value "${val}". Supported values: portrait, square.`);
      }
      args.format = val;
    } else if (token === '--out') {
      args.outDir = String(argv[++i] || '').trim();
      if (!args.outDir) {
        throw new Error('--out requires a directory path.');
      }
    } else if (token.startsWith('--')) {
      throw new Error(`Unknown option "${token}". Run with --help to see supported options.`);
    } else if (!args.query) {
      args.query = token.trim();
    } else {
      throw new Error(`Unexpected extra argument "${token}".`);
    }
  }
  return args;
}

function loadCatalog() {
  const enrichedPath = path.join(SITE_DIR, 'src', 'generated', 'catalog-enriched.json');
  if (!fs.existsSync(enrichedPath)) {
    throw new Error(
      'site/src/generated/catalog-enriched.json not found. Run `npm --prefix site run sync` first.',
    );
  }
  return JSON.parse(fs.readFileSync(enrichedPath, 'utf8'));
}

async function loadParseGuide() {
  const cacheDir = path.join(SITE_DIR, 'node_modules', '.cache', 'carousel-exporter');
  fs.mkdirSync(cacheDir, { recursive: true });
  const srcPath = path.join(SITE_DIR, 'src', 'lib', 'parseGuide.ts');
  const outPath = path.join(cacheDir, 'parseGuide.mjs');

  const srcStat = fs.statSync(srcPath);
  const needsTranspile =
    !fs.existsSync(outPath) || fs.statSync(outPath).mtimeMs < srcStat.mtimeMs;

  if (needsTranspile) {
    const source = fs.readFileSync(srcPath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
      fileName: srcPath,
    });
    fs.writeFileSync(outPath, outputText, 'utf8');
  }

  const mod = await import(pathToFileURL(outPath).href);
  return mod.parseGuide;
}

function resolveGuide(guides, query) {
  const q = query.toLowerCase().replace(/^\/+|\/+$/g, '').replace(/^guides\//, '');
  const exactId = guides.find((g) => g.id.toLowerCase() === q);
  if (exactId) return exactId;

  const exactSlug = guides.find((g) => g.slug.toLowerCase() === q);
  if (exactSlug) return exactSlug;

  const partials = guides.filter(
    (g) => g.id.toLowerCase().includes(q) || g.title.toLowerCase().includes(q),
  );
  if (partials.length === 1) return partials[0];
  if (partials.length > 1) {
    const matches = partials.slice(0, 8).map((g) => `  - ${g.id} (${g.title})`).join('\n');
    throw new Error(
      `Multiple guides match "${query}":\n${matches}\nPass an exact guide ID (e.g. ${partials[0].id}).`,
    );
  }
  throw new Error(`No guide found matching "${query}". Run with --list to see all ${guides.length} guide IDs.`);
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanText(raw) {
  return String(raw ?? '')
    .replace(COLOR_EMOJI_RE, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapTextLines(text, maxChars, maxLines) {
  const words = cleanText(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
      current = word.length > maxChars ? `${word.slice(0, maxChars - 3)}...` : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const usedWords = lines.join(' ').split(/\s+/).length;
    if (usedWords < words.length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] =
        last.length > maxChars - 3
          ? `${last.slice(0, maxChars - 3).trimEnd()}...`
          : `${last}...`;
    }
  }
  return lines;
}

function extractChapterSlideData(chapter) {
  const leadRoot = parseHtml(chapter.leadHtml || '');
  const bodyRoot = parseHtml(chapter.bodyHtml || '');

  // Strip copy buttons and script/style elements from body before reading text
  for (const el of bodyRoot.querySelectorAll('button, script, style, svg')) {
    el.remove();
  }

  let lead = cleanText(leadRoot.textContent);
  if (!lead) {
    const firstP = bodyRoot.querySelector('p');
    if (firstP) lead = cleanText(firstP.textContent);
  }

  const points = [];
  const seen = new Set();

  function addPoint(title, body) {
    const cleanTitle = cleanText(title).replace(/[:\-–—]+$/, '').trim();
    const cleanBody = cleanText(body);
    const key = (cleanTitle || cleanBody).toLowerCase().slice(0, 48);
    if (!key || seen.has(key)) return;
    if (cleanTitle.length < 3 && cleanBody.length < 8) return;
    seen.add(key);
    points.push({ title: cleanTitle, body: cleanBody });
  }

  // 1. Prefer structured list items (<li>) with bold lead-ins or concise text
  for (const li of bodyRoot.querySelectorAll('li')) {
    if (points.length >= 4) break;
    const strong = li.querySelector('strong, b');
    const fullText = cleanText(li.textContent);
    if (fullText.length < 12) continue;
    if (strong) {
      const label = cleanText(strong.textContent);
      if (label.length >= 3 && fullText.startsWith(label)) {
        const rest = fullText.slice(label.length).replace(/^[\s:—–-]+/, '').trim();
        addPoint(label, rest || fullText);
      } else {
        addPoint('', fullText);
      }
    } else {
      addPoint('', fullText);
    }
  }

  // 2. Fallback / supplement with <h3>/<h4> + adjacent paragraph
  if (points.length < 3) {
    for (const h of bodyRoot.querySelectorAll('h3, h4')) {
      if (points.length >= 4) break;
      const heading = cleanText(h.textContent);
      if (!heading || heading.length < 4) continue;
      let nextP = '';
      let sib = h.nextElementSibling;
      while (sib) {
        const tag = sib.tagName?.toLowerCase();
        if (tag === 'h3' || tag === 'h4') break;
        if (tag === 'p' || tag === 'div') {
          const t = cleanText(sib.textContent);
          if (t.length >= 12) {
            nextP = t;
            break;
          }
        }
        sib = sib.nextElementSibling;
      }
      addPoint(heading, nextP);
    }
  }

  // 3. Supplement with compact table rows (first 2 columns)
  if (points.length < 3) {
    for (const tr of bodyRoot.querySelectorAll('tbody tr, tr')) {
      if (points.length >= 4) break;
      const cells = tr.querySelectorAll('td');
      if (cells.length >= 2) {
        const c0 = cleanText(cells[0].textContent);
        const c1 = cleanText(cells[1].textContent);
        if (c0 && c1) addPoint(c0, c1);
      }
    }
  }

  // 4. Final fallback: body paragraphs
  if (points.length < 2) {
    for (const p of bodyRoot.querySelectorAll('p')) {
      if (points.length >= 3) break;
      const t = cleanText(p.textContent);
      if (t.length >= 20 && t !== lead) {
        addPoint('', t);
      }
    }
  }

  // Optional crisp single-line command/code highlight
  let codeLine = '';
  for (const pre of bodyRoot.querySelectorAll('pre, code')) {
    const raw = String(pre.textContent || '')
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length >= 8 && l.length <= 64 && !l.startsWith('//') && !l.startsWith('#'));
    if (raw) {
      codeLine = raw;
      break;
    }
  }

  return {
    number: chapter.number,
    sectionTag: cleanText(chapter.sectionTag) || `Chapter ${chapter.number}`,
    title: cleanText(chapter.title),
    lead,
    points: points.slice(0, 4),
    codeLine,
  };
}

function selectChapters(chapters, targetCount) {
  if (chapters.length <= targetCount) return chapters;
  // Evenly sample across the guide so the carousel tells the full arc
  const selected = [];
  for (let i = 0; i < targetCount; i++) {
    const idx = Math.round((i * (chapters.length - 1)) / (targetCount - 1));
    selected.push(chapters[idx]);
  }
  return selected;
}

function brandMarkSvg(x, y, scale = 1) {
  return `<g transform="translate(${x}, ${y}) scale(${scale})">
    <rect x="6.5" y="3.5" width="21.5" height="25.5" rx="4.5" fill="${PALETTE.accent}" />
    <rect x="3" y="3" width="21.5" height="25.5" rx="4.5" fill="${PALETTE.bgPage}" stroke="${PALETTE.inkMain}" stroke-width="1.5" />
    <rect x="6.5" y="6.5" width="14.5" height="2" rx="1" fill="${PALETTE.accent}" />
    <path d="M7.6 14.4 L9.6 12.8 V23.4 M7.6 23.4 H11.6" stroke="${PALETTE.inkMain}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none" />
    <path d="M14.1 15.2 C14.1 13.4 15.5 12.6 17.3 12.6 C19.1 12.6 20.4 13.7 20.4 15.3 C20.4 16.9 19.1 18.1 17.1 19.8 L14.0 22.5 V23.4 H20.6" stroke="${PALETTE.inkMain}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none" />
  </g>`;
}

function footerProgressSvg({ width, height, slideIndex, totalSlides, rightLabel }) {
  const padX = 72;
  const barY = height - 92;
  const barWidth = width - padX * 2;
  const progressW = Math.max(24, Math.round((barWidth * slideIndex) / totalSlides));
  const numStr = `${String(slideIndex).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;

  return `
  <rect x="${padX}" y="${barY}" width="${barWidth}" height="4" rx="2" fill="${PALETTE.borderHair}" />
  <rect x="${padX}" y="${barY}" width="${progressW}" height="4" rx="2" fill="${PALETTE.accent}" />
  <text x="${padX}" y="${height - 54}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600" fill="${PALETTE.inkMuted}">twelve-pages.com</text>
  <text x="${width - padX}" y="${height - 54}" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="700" fill="${PALETTE.accentDark}">${escapeXml(rightLabel || numStr)}</text>`;
}

async function renderCoverSlide({ guide, width, height, totalSlides, coverBuf }) {
  const isSquare = width === height;
  const cardPad = 44;
  const innerX = 72;

  const titleLines = wrapTextLines(guide.title, 22, 3);
  const titleFontSize = titleLines.length >= 3 ? 58 : 66;
  const titleLineHeight = Math.round(titleFontSize * 1.14);
  const titleY = isSquare ? 226 : 254;

  const subLines = wrapTextLines(guide.subtitle, 66, isSquare ? 2 : 3);
  const subY = titleY + titleLines.length * titleLineHeight + 20;

  // Cover preview box placement
  const coverW = isSquare ? 240 : 320;
  const coverH = Math.round(coverW * 1.294);
  const coverX = Math.round((width - coverW) / 2);
  const coverY = isSquare
    ? Math.max(subY + subLines.length * 34 + 34, 490)
    : Math.max(subY + subLines.length * 36 + 44, 596);

  const metaY = Math.min(coverY + coverH + 54, height - 132);
  const ecoPillText = cleanText(guide.ecosystemShort || guide.ecosystemTitle).slice(0, 32);
  const pillW = Math.min(460, Math.max(170, ecoPillText.length * 13 + 44));

  const titleTspans = titleLines
    .map((line, i) => `<tspan x="${innerX}" dy="${i === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`)
    .join('\n    ');
  const subTspans = subLines
    .map((line, i) => `<tspan x="${innerX}" dy="${i === 0 ? 0 : 36}">${escapeXml(line)}</tspan>`)
    .join('\n    ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${PALETTE.bgPage}" />
  <rect x="${cardPad}" y="${cardPad}" width="${width - cardPad * 2}" height="${height - cardPad * 2}" rx="24" fill="${PALETTE.bgSurface}" stroke="${PALETTE.borderHair}" stroke-width="2" />

  ${brandMarkSvg(innerX, 78, 1.3)}
  <text x="${innerX + 54}" y="109" font-family="Georgia, 'Times New Roman', serif" font-size="28" font-weight="700" fill="${PALETTE.inkMain}">Twelve Pages</text>

  <rect x="${width - innerX - pillW}" y="80" width="${pillW}" height="40" rx="20" fill="${PALETTE.bgSubtle}" stroke="${PALETTE.borderHair}" stroke-width="1.5" />
  <text x="${width - innerX - pillW / 2}" y="107" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="20" font-weight="600" fill="${PALETTE.accentDark}">${escapeXml(ecoPillText)}</text>

  <rect x="${innerX}" y="158" width="64" height="5" rx="2.5" fill="${PALETTE.accent}" />

  <text x="${innerX}" y="${titleY}" font-family="Georgia, 'Times New Roman', serif" font-size="${titleFontSize}" font-weight="700" fill="${PALETTE.inkMain}">
    ${titleTspans}
  </text>

  <text x="${innerX}" y="${subY}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="25" font-weight="400" fill="${PALETTE.inkMuted}">
    ${subTspans}
  </text>

  <rect x="${coverX - 24}" y="${coverY - 22}" width="${coverW + 48}" height="${coverH + 44}" rx="18" fill="${PALETTE.bgPage}" stroke="${PALETTE.borderHair}" stroke-width="1.5" />
  <rect x="${coverX + 10}" y="${coverY + 12}" width="${coverW}" height="${coverH}" rx="8" fill="${PALETTE.inkMain}" fill-opacity="0.14" />
  <rect x="${coverX - 2}" y="${coverY - 2}" width="${coverW + 4}" height="${coverH + 4}" rx="7" fill="${PALETTE.bgSurface}" stroke="${PALETTE.borderHair}" stroke-width="2" />

  <text x="${width / 2}" y="${metaY}" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600" fill="${PALETTE.inkMuted}">12-Page Visual Handbook  &#8226;  Verified ${escapeXml(guide.updatedDate || guide.updated)}  &#8226;  Free Web &amp; PDF</text>

  ${footerProgressSvg({ width, height, slideIndex: 1, totalSlides, rightLabel: `Swipe  01 / ${String(totalSlides).padStart(2, '0')}` })}
</svg>`;

  const overlays = [];
  if (coverBuf) {
    const resized = await sharp(coverBuf).resize(coverW, coverH, { fit: 'cover' }).png().toBuffer();
    overlays.push({ input: resized, left: coverX, top: coverY });
  }

  return sharp(Buffer.from(svg, 'utf8')).composite(overlays).png({ compressionLevel: 9 }).toBuffer();
}

async function renderChapterSlide({ guide, chapterData, slideIndex, totalSlides, width, height }) {
  const isSquare = width === height;
  const cardPad = 44;
  const innerX = 72;
  const contentW = width - innerX * 2;

  const badgeText = `${chapterData.sectionTag}  •  Part ${String(chapterData.number).padStart(2, '0')}`;
  const badgeW = Math.min(540, Math.max(200, badgeText.length * 12.2 + 44));

  const titleLines = wrapTextLines(chapterData.title, 28, 2);
  const titleFontSize = 46;
  const titleLineHeight = 56;
  const titleY = 204;

  const leadLines = wrapTextLines(chapterData.lead, 68, isSquare ? 2 : 3);
  const leadY = titleY + titleLines.length * titleLineHeight + 16;

  const maxPoints = isSquare ? 3 : 4;
  const visiblePoints = chapterData.points.slice(0, maxPoints);

  const cardsStartY = leadY + Math.max(1, leadLines.length) * 34 + 34;
  const footerReserved = chapterData.codeLine ? 205 : 135;
  const availableH = Math.max(240, height - footerReserved - cardsStartY);
  const gap = 18;
  const cardCount = Math.max(1, visiblePoints.length);
  const cardH = Math.min(isSquare ? 148 : 168, Math.floor((availableH - gap * (cardCount - 1)) / cardCount));

  const pointCardsSvg = visiblePoints
    .map((pt, idx) => {
      const cy = cardsStartY + idx * (cardH + gap);
      const numLabel = String(idx + 1).padStart(2, '0');
      const textX = innerX + 76;
      const maxTextChars = 64;

      let innerTextSvg = '';
      if (pt.title && pt.body && pt.body !== pt.title) {
        const headingLines = wrapTextLines(pt.title, 56, 1);
        const bodyMaxLines = cardH >= 140 ? 2 : 1;
        const bodyLines = wrapTextLines(pt.body, maxTextChars, bodyMaxLines);
        const hY = cy + (bodyLines.length === 1 ? 48 : 42);
        const bY = hY + 32;
        innerTextSvg = `
        <text x="${textX}" y="${hY}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="24" font-weight="700" fill="${PALETTE.inkMain}">${escapeXml(headingLines[0] || '')}</text>
        <text x="${textX}" y="${bY}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="400" fill="${PALETTE.inkMuted}">
          ${bodyLines.map((l, i) => `<tspan x="${textX}" dy="${i === 0 ? 0 : 28}">${escapeXml(l)}</tspan>`).join('')}
        </text>`;
      } else {
        const combined = pt.title || pt.body;
        const lines = wrapTextLines(combined, maxTextChars, cardH >= 140 ? 3 : 2);
        const startY = cy + Math.max(44, Math.round((cardH - (lines.length - 1) * 30) / 2) + 6);
        innerTextSvg = `
        <text x="${textX}" y="${startY}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="23" font-weight="500" fill="${PALETTE.inkMain}">
          ${lines.map((l, i) => `<tspan x="${textX}" dy="${i === 0 ? 0 : 30}">${escapeXml(l)}</tspan>`).join('')}
        </text>`;
      }

      return `
      <rect x="${innerX}" y="${cy}" width="${contentW}" height="${cardH}" rx="14" fill="${PALETTE.bgPage}" stroke="${PALETTE.borderHair}" stroke-width="1.5" />
      <rect x="${innerX + 18}" y="${cy + Math.round((cardH - 42) / 2)}" width="42" height="42" rx="10" fill="${PALETTE.accentTint}" stroke="${PALETTE.borderHair}" stroke-width="1" />
      <text x="${innerX + 39}" y="${cy + Math.round(cardH / 2) + 8}" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="20" font-weight="700" fill="${PALETTE.accentDark}">${numLabel}</text>
      ${innerTextSvg}`;
    })
    .join('\n');

  const codeStripSvg = chapterData.codeLine
    ? `
    <rect x="${innerX}" y="${height - 178}" width="${contentW}" height="62" rx="12" fill="${PALETTE.codeBg}" />
    <text x="${innerX + 24}" y="${height - 140}" font-family="'Courier New', monospace" font-size="22" font-weight="600" fill="${PALETTE.codeInk}">${escapeXml(chapterData.codeLine)}</text>`
    : '';

  const titleTspans = titleLines
    .map((line, i) => `<tspan x="${innerX}" dy="${i === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`)
    .join('\n    ');
  const leadTspans = leadLines
    .map((line, i) => `<tspan x="${innerX}" dy="${i === 0 ? 0 : 34}">${escapeXml(line)}</tspan>`)
    .join('\n    ');

  const shortGuideTitle = cleanText(guide.title).slice(0, 38);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${PALETTE.bgPage}" />
  <rect x="${cardPad}" y="${cardPad}" width="${width - cardPad * 2}" height="${height - cardPad * 2}" rx="24" fill="${PALETTE.bgSurface}" stroke="${PALETTE.borderHair}" stroke-width="2" />

  <rect x="${innerX}" y="82" width="${badgeW}" height="40" rx="20" fill="${PALETTE.bgSubtle}" stroke="${PALETTE.borderHair}" stroke-width="1.5" />
  <text x="${innerX + 22}" y="109" font-family="'Helvetica Neue', Arial, sans-serif" font-size="19" font-weight="700" fill="${PALETTE.accentDark}">${escapeXml(badgeText)}</text>

  <text x="${width - innerX}" y="109" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="19" font-weight="500" fill="${PALETTE.inkMuted}">${escapeXml(shortGuideTitle)}</text>

  <rect x="${innerX}" y="144" width="52" height="4" rx="2" fill="${PALETTE.accent}" />

  <text x="${innerX}" y="${titleY}" font-family="Georgia, 'Times New Roman', serif" font-size="${titleFontSize}" font-weight="700" fill="${PALETTE.inkMain}">
    ${titleTspans}
  </text>

  <text x="${innerX}" y="${leadY}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="24" font-weight="400" fill="${PALETTE.inkMuted}">
    ${leadTspans}
  </text>

  ${pointCardsSvg}
  ${codeStripSvg}

  ${footerProgressSvg({ width, height, slideIndex, totalSlides })}
</svg>`;

  return sharp(Buffer.from(svg, 'utf8')).png({ compressionLevel: 9 }).toBuffer();
}

async function renderCtaSlide({ guide, pillars, width, height, totalSlides, coverBuf }) {
  const isSquare = width === height;
  const cardPad = 44;
  const innerX = 72;
  const contentW = width - innerX * 2;

  const coverW = isSquare ? 186 : 220;
  const coverH = Math.round(coverW * 1.294);
  const coverX = width - innerX - coverW;
  const coverY = 186;

  const headingLines = wrapTextLines(`Read the Full 12-Page ${guide.title} Handbook`, 22, 3);
  const headingY = 228;
  const headingTspans = headingLines
    .map((line, i) => `<tspan x="${innerX}" dy="${i === 0 ? 0 : 54}">${escapeXml(line)}</tspan>`)
    .join('\n    ');

  const highlights = (pillars && pillars.length > 0
    ? pillars.slice(0, 3).map((p) => ({ title: p.title, body: p.description }))
    : [
        { title: 'Interactive Web Edition', body: 'Read every chapter, diagram, and copyable command in your browser.' },
        { title: 'Printable 12-Page PDF', body: `Download the crisp ${guide.pdfSizeLabel || 'magazine'} PDF — zero signup or paywall.` },
        { title: 'Clean Markdown Twin', body: 'Append .md to any guide URL for instant agent or notes ingestion.' },
      ]
  ).slice(0, 3);

  const listStartY = isSquare ? 490 : 548;
  const rowH = isSquare ? 112 : 138;
  const rowGap = 18;

  const highlightsSvg = highlights
    .map((h, i) => {
      const ry = listStartY + i * (rowH + rowGap);
      const tLine = wrapTextLines(h.title, 56, 1)[0] || '';
      const bLines = wrapTextLines(h.body, 68, isSquare ? 1 : 2);
      return `
      <rect x="${innerX}" y="${ry}" width="${contentW}" height="${rowH}" rx="14" fill="${PALETTE.bgPage}" stroke="${PALETTE.borderHair}" stroke-width="1.5" />
      <rect x="${innerX + 20}" y="${ry + 26}" width="10" height="${rowH - 52}" rx="5" fill="${PALETTE.accent}" />
      <text x="${innerX + 48}" y="${ry + 48}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="24" font-weight="700" fill="${PALETTE.inkMain}">${escapeXml(tLine)}</text>
      <text x="${innerX + 48}" y="${ry + 82}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="400" fill="${PALETTE.inkMuted}">
        ${bLines.map((l, j) => `<tspan x="${innerX + 48}" dy="${j === 0 ? 0 : 28}">${escapeXml(l)}</tspan>`).join('')}
      </text>`;
    })
    .join('\n');

  const urlBoxY = height - 210;
  const canonicalDisplay = `twelve-pages.com${guide.url}`;
  const urlFontSize = canonicalDisplay.length > 48 ? 22 : 26;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${PALETTE.bgPage}" />
  <rect x="${cardPad}" y="${cardPad}" width="${width - cardPad * 2}" height="${height - cardPad * 2}" rx="24" fill="${PALETTE.bgSurface}" stroke="${PALETTE.borderHair}" stroke-width="2" />

  ${brandMarkSvg(innerX, 78, 1.3)}
  <text x="${innerX + 54}" y="109" font-family="Georgia, 'Times New Roman', serif" font-size="28" font-weight="700" fill="${PALETTE.inkMain}">Twelve Pages</text>
  <text x="${width - innerX}" y="109" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="20" font-weight="600" fill="${PALETTE.accentDark}">Free &amp; Open Reference</text>

  <rect x="${innerX}" y="154" width="64" height="5" rx="2.5" fill="${PALETTE.accent}" />

  <text x="${innerX}" y="${headingY}" font-family="Georgia, 'Times New Roman', serif" font-size="44" font-weight="700" fill="${PALETTE.inkMain}">
    ${headingTspans}
  </text>

  <text x="${innerX}" y="${headingY + headingLines.length * 54 + 14}" font-family="'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="500" fill="${PALETTE.inkMuted}">Web Edition  &#8226;  Printable PDF  &#8226;  Markdown</text>

  <rect x="${coverX + 8}" y="${coverY + 10}" width="${coverW}" height="${coverH}" rx="8" fill="${PALETTE.inkMain}" fill-opacity="0.14" />
  <rect x="${coverX - 2}" y="${coverY - 2}" width="${coverW + 4}" height="${coverH + 4}" rx="7" fill="${PALETTE.bgSurface}" stroke="${PALETTE.borderHair}" stroke-width="2" />

  ${highlightsSvg}

  <rect x="${innerX}" y="${urlBoxY}" width="${contentW}" height="86" rx="16" fill="${PALETTE.inkMain}" />
  <text x="${width / 2}" y="${urlBoxY + 52}" text-anchor="middle" font-family="'Courier New', monospace" font-size="${urlFontSize}" font-weight="700" fill="${PALETTE.bgPage}">${escapeXml(canonicalDisplay)}</text>

  ${footerProgressSvg({ width, height, slideIndex: totalSlides, totalSlides, rightLabel: 'Bookmark & Share' })}
</svg>`;

  const overlays = [];
  if (coverBuf) {
    const resized = await sharp(coverBuf).resize(coverW, coverH, { fit: 'cover' }).png().toBuffer();
    overlays.push({ input: resized, left: coverX, top: coverY });
  }

  return sharp(Buffer.from(svg, 'utf8')).composite(overlays).png({ compressionLevel: 9 }).toBuffer();
}

/**
 * Pure-Node zero-dependency PDF 1.4 writer embedding JPEG slides at 144 DPI
 * (1080x1350 px -> 540x675 pt) so LinkedIn Document Carousels render cleanly.
 */
function buildPdfFromJpegs(jpegSlides, widthPx, heightPx) {
  const ptW = Math.round((widthPx * 72) / 144);
  const ptH = Math.round((heightPx * 72) / 144);
  const objects = [];

  // Object 1: Catalog, Object 2: Pages
  objects.push(null); // placeholder 1
  objects.push(null); // placeholder 2

  const pageIds = [];
  for (let i = 0; i < jpegSlides.length; i++) {
    const imgBuf = jpegSlides[i];
    const imgObjId = objects.length + 1;
    objects.push(
      Buffer.concat([
        Buffer.from(
          `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBuf.length} >>\nstream\n`,
          'ascii',
        ),
        imgBuf,
        Buffer.from('\nendstream\nendobj\n', 'ascii'),
      ]),
    );

    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentObjId = objects.length + 1;
    objects.push(
      Buffer.from(
        `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'ascii')} >>\nstream\n${contentStream}endstream\nendobj\n`,
        'ascii',
      ),
    );

    const pageObjId = objects.length + 1;
    pageIds.push(pageObjId);
    objects.push(
      Buffer.from(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
        'ascii',
      ),
    );
  }

  objects[0] = Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'ascii');
  objects[1] = Buffer.from(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`,
    'ascii',
  );

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets = [0];
  let byteOffset = chunks[0].length;

  for (const objBuf of objects) {
    offsets.push(byteOffset);
    chunks.push(objBuf);
    byteOffset += objBuf.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'ascii'));

  return Buffer.concat(chunks);
}

function buildPostCopyMarkdown({ guide, chapterSlides, totalSlides, formatKey, pdfFilename }) {
  const fullUrl = `${SITE_ORIGIN}${guide.url}`;
  const mdUrl = `${SITE_ORIGIN}${guide.markdownUrl}`;
  const topBullets = chapterSlides
    .slice(0, 4)
    .map((c) => `- ${c.title}: ${c.lead || c.points[0]?.title || c.points[0]?.body || ''}`.trim())
    .join('\n');

  const hashtags = [
    '#AI',
    '#DeveloperTools',
    ...guide.tags
      .slice(0, 3)
      .map((t) => `#${cleanText(t).replace(/[^a-zA-Z0-9]/g, '')}`)
      .filter((t) => t.length > 2),
  ]
    .filter((v, i, a) => a.indexOf(v) === i)
    .slice(0, 5)
    .join(' ');

  const altTextRows = [
    `1. **slide-01.png (Cover):** ${guide.title} — 12-Page Visual Handbook by Twelve Pages. ${guide.subtitle}`,
    ...chapterSlides.map(
      (c, i) =>
        `${i + 2}. **slide-${String(i + 2).padStart(2, '0')}.png (${c.sectionTag}):** ${c.title}. ${c.lead}`,
    ),
    `${totalSlides}. **slide-${String(totalSlides).padStart(2, '0')}.png (CTA):** Read the full 12-page ${guide.title} handbook free at ${fullUrl}.`,
  ].join('\n');

  return `# Social Launch Copy — ${guide.title}

- **Canonical URL:** ${fullUrl}
- **Markdown Twin:** ${mdUrl}
- **Format:** ${FORMATS[formatKey].label} (${totalSlides} slides)
${pdfFilename ? `- **LinkedIn Document PDF:** \`${pdfFilename}\`` : ''}

---

## LinkedIn Carousel Post

We distilled **${guide.title}** into a visual 12-page field guide — swipe through the key workflows below.

What's inside this edition:
${topBullets}

Read the full interactive handbook or grab the printable 12-page PDF (free, no signup):
${fullUrl}

${hashtags}

---

## X / Twitter Post (Attach Slides 01–04 or Thread)

Just published our visual 12-page handbook on **${guide.title}**.

Covers ${chapterSlides.slice(0, 3).map((c) => c.title).join(', ')} — with copyable commands and a printable PDF.

Free online (no paywall, no signup):
${fullUrl}

---

## Slide Alt Text (for X / Bluesky / LinkedIn Accessibility)

${altTextRows}
`;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const catalog = loadCatalog();
  if (args.list) {
    const byEco = new Map();
    for (const g of catalog.guides) {
      if (!byEco.has(g.ecosystem)) byEco.set(g.ecosystem, []);
      byEco.get(g.ecosystem).push(g);
    }
    console.log(`Available Twelve Pages guides (${catalog.guides.length} total):\n`);
    for (const [eco, list] of byEco.entries()) {
      console.log(`[${eco}] (${list.length})`);
      for (const g of list) {
        console.log(`  ${g.id}  —  ${g.title}`);
      }
      console.log('');
    }
    return;
  }

  if (!args.query) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const guide = resolveGuide(catalog.guides, args.query);
  const parseGuide = await loadParseGuide();
  const parsed = parseGuide(guide);

  const { width, height, label } = FORMATS[args.format];
  const chapterCount = args.slides - 2; // Slide 1 = Cover, Slide N = CTA
  const chosenChapters = selectChapters(parsed.chapters, chapterCount);
  const chapterSlides = chosenChapters.map(extractChapterSlideData);
  const totalSlides = chapterSlides.length + 2;

  const outDir = args.outDir
    ? path.resolve(process.cwd(), args.outDir)
    : path.join(SITE_DIR, 'dist-carousels', `${guide.ecosystem}-${guide.slug}`);
  fs.mkdirSync(outDir, { recursive: true });

  const coverPath = path.join(SITE_DIR, 'public', guide.coverPngUrl);
  const coverBuf = fs.existsSync(coverPath) ? fs.readFileSync(coverPath) : null;

  const pngBuffers = [];

  // Slide 01: Cover
  pngBuffers.push(
    await renderCoverSlide({ guide, width, height, totalSlides, coverBuf }),
  );

  // Slides 02..(N-1): Chapter Takeaways
  for (let i = 0; i < chapterSlides.length; i++) {
    pngBuffers.push(
      await renderChapterSlide({
        guide,
        chapterData: chapterSlides[i],
        slideIndex: i + 2,
        totalSlides,
        width,
        height,
      }),
    );
  }

  // Slide N: CTA
  pngBuffers.push(
    await renderCtaSlide({
      guide,
      pillars: parsed.pillars,
      width,
      height,
      totalSlides,
      coverBuf,
    }),
  );

  // Write PNG slides
  for (let i = 0; i < pngBuffers.length; i++) {
    const filename = `slide-${String(i + 1).padStart(2, '0')}.png`;
    fs.writeFileSync(path.join(outDir, filename), pngBuffers[i]);
  }

  // Write LinkedIn multi-page PDF
  let pdfFilename = '';
  if (args.pdf) {
    pdfFilename = `${guide.slug}-carousel.pdf`;
    const jpegSlides = await Promise.all(
      pngBuffers.map((buf) => sharp(buf).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()),
    );
    const pdfBuf = buildPdfFromJpegs(jpegSlides, width, height);
    fs.writeFileSync(path.join(outDir, pdfFilename), pdfBuf);
  }

  // Write social copy companion
  const postCopy = buildPostCopyMarkdown({
    guide,
    chapterSlides,
    totalSlides,
    formatKey: args.format,
    pdfFilename,
  });
  fs.writeFileSync(path.join(outDir, 'post-copy.md'), postCopy, 'utf8');

  console.log(`Exported ${totalSlides}-slide carousel for "${guide.title}" (${guide.id})`);
  console.log(`  Format: ${label}`);
  console.log(`  Output: ${outDir}`);
  console.log(`  Files:  slide-01.png .. slide-${String(totalSlides).padStart(2, '0')}.png${pdfFilename ? `, ${pdfFilename}` : ''}, post-copy.md`);
}

main().catch((err) => {
  console.error(`Carousel export failed: ${err.message}`);
  process.exit(1);
});
