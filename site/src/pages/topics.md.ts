import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import {
  ECOSYSTEM_PLAIN_SUMMARIES,
  getApproachabilityRank,
} from '../lib/goals';
import { SITE_ORIGIN } from '../lib/schema';
import type { EcosystemCategory, EnrichedGuide } from '../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

function stripEmojis(value: string): string {
  return value.replace(COLOR_EMOJI_STRIP_RE, '');
}

export const GET: APIRoute = () => {
  const categories = catalogData.categories as EcosystemCategory[];
  const guides = catalogData.guides as EnrichedGuide[];
  const { totalGuides, totalPages, totalEcosystems } = catalogData.stats;

  const guidesByEco = new Map<string, EnrichedGuide[]>();
  for (const cat of categories) {
    guidesByEco.set(cat.id, []);
  }
  for (const g of guides) {
    const list = guidesByEco.get(g.ecosystem) ?? [];
    list.push(g);
    guidesByEco.set(g.ecosystem, list);
  }
  for (const [eco, list] of guidesByEco.entries()) {
    list.sort((a, b) => getApproachabilityRank(a) - getApproachabilityRank(b));
    guidesByEco.set(eco, list);
  }

  const lines: string[] = [
    `# All ${totalEcosystems} Handbook Topic Collections — Twelve Pages`,
    '',
    `> Explore ${totalGuides} illustrated 12-page visual handbooks (${totalPages} pages) organized across ${totalEcosystems} ecosystem topic hubs.`,
    '',
    `- **Canonical Web Directory:** ${SITE_ORIGIN}/topics`,
    `- **Markdown Directory:** ${SITE_ORIGIN}/topics.md`,
    `- **Concise LLM Index:** ${SITE_ORIGIN}/llms.txt`,
    `- **Full Corpus Index:** ${SITE_ORIGIN}/llms-full.txt`,
    `- **Remote MCP Endpoint:** ${SITE_ORIGIN}/api/mcp (${SITE_ORIGIN}/mcp)`,
    `- **Authorship:** AI-authored under human editorial direction & print QA (${SITE_ORIGIN}/editorial)`,
    '',
  ];

  for (const cat of categories) {
    const ecoGuides = guidesByEco.get(cat.id) ?? [];
    const ecoPages = ecoGuides.reduce((sum, g) => sum + g.pages, 0);
    const overview = ECOSYSTEM_PLAIN_SUMMARIES[cat.id] || cat.description;

    lines.push(`## ${cat.title} (${ecoGuides.length} Handbooks, ${ecoPages} Pages)`, '');
    lines.push(`- **Topic Hub (Web):** ${SITE_ORIGIN}/topics/${cat.id}`);
    lines.push(`- **Topic Hub (Markdown):** ${SITE_ORIGIN}/topics/${cat.id}.md`);
    if (overview) {
      lines.push(`- **Overview:** ${overview}`);
    }
    lines.push('');

    for (const guide of ecoGuides) {
      lines.push(
        `- **[${guide.title}](${SITE_ORIGIN}${guide.markdownUrl})** ([Web](${SITE_ORIGIN}${guide.url}) | [PDF](${SITE_ORIGIN}${guide.pdfUrl})): ${guide.subtitle}`,
      );
    }
    lines.push('');
  }

  lines.push(
    '---',
    '',
    '## Edition Note & Attribution',
    '',
    'Every topic collection and 12-page handbook on Twelve Pages is AI-authored under human editorial direction and print-layout QA.',
    '',
    `- AI & Editorial Disclosure: ${SITE_ORIGIN}/editorial`,
    `- Terms & Licensing: ${SITE_ORIGIN}/terms`,
    `- Privacy & Cookie Notice: ${SITE_ORIGIN}/privacy`,
    '',
  );

  const body = `${stripEmojis(lines.join('\n')).replace(/\n{3,}/g, '\n\n').trim()}\n`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  });
};
