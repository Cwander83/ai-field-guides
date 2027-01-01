import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import { ECOSYSTEM_SHORT_NAMES } from '../lib/goals';
import { formatIsoDate, SITE_ORIGIN } from '../lib/schema';
import type { EnrichedGuide } from '../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
const MS_PER_DAY = 86_400_000;

function stripEmojis(value: string): string {
  return value.replace(COLOR_EMOJI_STRIP_RE, '');
}

function getGuideIsoDate(guide: EnrichedGuide): string {
  return guide.updatedDate || formatIsoDate(guide.updated);
}

function toUtcMidnightMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  return Date.UTC(y || 2026, (m || 1) - 1, d || 1);
}

export const GET: APIRoute = () => {
  const guides = catalogData.guides as EnrichedGuide[];
  const { totalGuides, totalEcosystems } = catalogData.stats;

  const sortedGuides = [...guides].sort((a, b) => {
    const da = getGuideIsoDate(a);
    const db = getGuideIsoDate(b);
    if (da !== db) return db.localeCompare(da);
    return a.title.localeCompare(b.title);
  });

  const latestIsoDate = sortedGuides.length > 0 ? getGuideIsoDate(sortedGuides[0]) : '2026-12-27';
  const latestMs = toUtcMidnightMs(latestIsoDate);

  const byDate = new Map<string, EnrichedGuide[]>();
  let count7d = 0;
  let count30d = 0;

  for (const guide of sortedGuides) {
    const isoDate = getGuideIsoDate(guide);
    const daysAgo = Math.max(0, Math.round((latestMs - toUtcMidnightMs(isoDate)) / MS_PER_DAY));
    if (daysAgo <= 7) count7d += 1;
    if (daysAgo <= 30) count30d += 1;

    const bucket = byDate.get(isoDate) ?? [];
    bucket.push(guide);
    byDate.set(isoDate, bucket);
  }

  const lines: string[] = [
    '# Recently Verified Handbooks & Daily Updates — Twelve Pages',
    '',
    `> Chronological verification changelog for all ${totalGuides} visual 12-page handbooks across ${totalEcosystems} ecosystems on Twelve Pages.`,
    '',
    `- **Canonical Web Page:** ${SITE_ORIGIN}/updates`,
    `- **Markdown Twin:** ${SITE_ORIGIN}/updates.md`,
    `- **RSS 2.0 Feed:** ${SITE_ORIGIN}/rss.xml`,
    `- **JSON Feed 1.1:** ${SITE_ORIGIN}/feed.json`,
    `- **Concise LLM Index:** ${SITE_ORIGIN}/llms.txt`,
    `- **Latest Verification Date:** ${latestIsoDate}`,
    `- **Refreshed in Last 7 Days:** ${count7d}`,
    `- **Refreshed in Last 30 Days:** ${count30d}`,
    `- **Total Handbooks:** ${totalGuides}`,
    '',
  ];

  for (const [isoDate, dayGuides] of byDate.entries()) {
    const noun = dayGuides.length === 1 ? 'handbook' : 'handbooks';
    lines.push(`## ${isoDate} (${dayGuides.length} ${noun} verified)`);
    lines.push('');
    for (const guide of dayGuides) {
      const ecoName = ECOSYSTEM_SHORT_NAMES[guide.ecosystem] || guide.ecosystemShort;
      const cleanTitle = stripEmojis(guide.title);
      const cleanSub = stripEmojis(guide.subtitle).replace(/\s+/g, ' ').trim();
      lines.push(
        `- **[${cleanTitle}](${SITE_ORIGIN}${guide.url})** (\`v${guide.version}\`, ${ecoName}) — ${cleanSub} ([Markdown](${SITE_ORIGIN}${guide.markdownUrl}) | [PDF](${SITE_ORIGIN}${guide.pdfUrl}))`,
      );
    }
    lines.push('');
  }

  const body = `${lines.join('\n').trim()}\n`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  });
};
