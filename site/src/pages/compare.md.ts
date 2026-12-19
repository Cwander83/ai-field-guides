import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import { TOOL_COMPARISONS } from '../lib/comparisons';
import { formatIsoDate, SITE_ORIGIN } from '../lib/schema';
import type { EnrichedGuide } from '../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

function stripEmojis(value: string): string {
  return value.replace(COLOR_EMOJI_STRIP_RE, '');
}

export const GET: APIRoute = () => {
  const guides = catalogData.guides as EnrichedGuide[];
  const guidesById = new Map<string, EnrichedGuide>(guides.map((g) => [g.id, g]));

  const lines: string[] = [
    '# AI Tool & Agent Framework Comparisons — Twelve Pages',
    '',
    `> ${TOOL_COMPARISONS.length} side-by-side architectural decision matrices comparing AI code editors, terminal harnesses, agent SDKs, video studios, scraping pipelines, and meeting assistants — backed by ${guides.length} visual 12-page handbooks.`,
    '',
    `- **Canonical Web Directory:** ${SITE_ORIGIN}/compare`,
    `- **Markdown Directory:** ${SITE_ORIGIN}/compare.md`,
    `- **Concise LLM Index:** ${SITE_ORIGIN}/llms.txt`,
    `- **Remote MCP Endpoint:** ${SITE_ORIGIN}/api/mcp (${SITE_ORIGIN}/mcp)`,
    `- **Authorship:** AI-authored under human editorial direction (${SITE_ORIGIN}/editorial)`,
    '',
  ];

  for (const comp of TOOL_COMPARISONS) {
    const isoDate = formatIsoDate(comp.updatedDate);
    const sourceGuides = comp.guideIds
      .map((id) => guidesById.get(id))
      .filter((g): g is EnrichedGuide => Boolean(g));

    lines.push(`## ${comp.title}`, '');
    lines.push(`- **Category:** ${comp.categoryLabel}`);
    lines.push(`- **Contenders:** ${comp.contenders.join(' vs. ')}`);
    lines.push(`- **Updated:** ${isoDate}`);
    lines.push(`- **Canonical Web Matrix:** ${SITE_ORIGIN}/compare/${comp.slug}`);
    lines.push(`- **Full Markdown Matrix:** ${SITE_ORIGIN}/compare/${comp.slug}.md`);
    lines.push(`- **Quick Verdict:** ${comp.answerCapsule}`);
    if (sourceGuides.length > 0) {
      const guideLinks = sourceGuides
        .map((g) => `[${g.title}](${SITE_ORIGIN}${g.markdownUrl})`)
        .join(', ');
      lines.push(`- **Source Handbooks:** ${guideLinks}`);
    }
    lines.push('');
  }

  lines.push(
    '---',
    '',
    '## Edition Note & Attribution',
    '',
    'All comparisons and source handbooks on Twelve Pages are AI-authored under human editorial direction. Verify vendor pricing, model availability, and security controls against official vendor documentation before production deployment.',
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
