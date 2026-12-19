import type { APIRoute } from 'astro';
import catalogData from '../../generated/catalog-enriched.json';
import { TOOL_COMPARISONS, type ToolComparison } from '../../lib/comparisons';
import { formatIsoDate, SITE_ORIGIN } from '../../lib/schema';
import type { EnrichedGuide } from '../../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

function stripEmojis(value: string): string {
  return value.replace(COLOR_EMOJI_STRIP_RE, '');
}

function escapeTableCell(raw: string): string {
  return stripEmojis(raw).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}

export function getStaticPaths() {
  const guides = catalogData.guides as EnrichedGuide[];
  const guidesById = new Map<string, EnrichedGuide>(guides.map((g) => [g.id, g]));

  return TOOL_COMPARISONS.map((comp) => {
    const matchedGuides = comp.guideIds
      .map((id) => guidesById.get(id))
      .filter((g): g is EnrichedGuide => Boolean(g));

    return {
      params: { slug: comp.slug },
      props: { comp, matchedGuides },
    };
  });
}

export const GET: APIRoute = ({ props }) => {
  const { comp, matchedGuides } = props as {
    comp: ToolComparison;
    matchedGuides: EnrichedGuide[];
  };
  const isoDate = formatIsoDate(comp.updatedDate);

  const lines: string[] = [
    `# ${comp.title}`,
    '',
    `> ${comp.seoDescription}`,
    '',
    `- **Category:** ${comp.categoryLabel}`,
    `- **Contenders:** ${comp.contenders.join(' vs. ')}`,
    `- **Updated:** ${isoDate}`,
    `- **Canonical Web Edition:** ${SITE_ORIGIN}/compare/${comp.slug}`,
    `- **Markdown Edition:** ${SITE_ORIGIN}/compare/${comp.slug}.md`,
    `- **All Comparisons:** ${SITE_ORIGIN}/compare (${SITE_ORIGIN}/compare.md)`,
    `- **Authorship:** AI-authored under human editorial direction (${SITE_ORIGIN}/editorial)`,
    '',
    '## Quick Verdict',
    '',
    comp.answerCapsule,
    '',
    '## Side-by-Side Architecture & Workflow Matrix',
    '',
  ];

  const colCount = comp.columns.length;
  const headerCells = comp.columns.map(escapeTableCell);
  const sepCells = Array.from({ length: colCount }, () => '---');
  lines.push(`| ${headerCells.join(' | ')} |`);
  lines.push(`| ${sepCells.join(' | ')} |`);
  for (const row of comp.rows) {
    const cells = [
      escapeTableCell(`**${row.dimension}**`),
      ...Array.from({ length: Math.max(0, colCount - 1) }, (_, idx) =>
        escapeTableCell(row.values[idx] ?? ''),
      ),
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  }
  lines.push('');

  if (comp.whenToChoose.length > 0) {
    lines.push('## When to Choose Each Option', '');
    for (const choice of comp.whenToChoose) {
      lines.push(`### ${choice.tool} — ${choice.tagline}`, '');
      for (const point of choice.points) {
        lines.push(`- ${point}`);
      }
      lines.push('');
    }
  }

  if (comp.faqs.length > 0) {
    lines.push('## Frequently Asked Questions', '');
    for (const faq of comp.faqs) {
      lines.push(`### ${faq.question}`, '');
      lines.push(faq.answer, '');
    }
  }

  if (matchedGuides.length > 0) {
    lines.push('## Source 12-Page Handbooks', '');
    for (const guide of matchedGuides) {
      lines.push(
        `- **[${guide.title}](${SITE_ORIGIN}${guide.url})** ([Markdown](${SITE_ORIGIN}${guide.markdownUrl}) | [PDF](${SITE_ORIGIN}${guide.pdfUrl})): ${guide.subtitle}`,
      );
    }
    lines.push('');
  }

  lines.push(
    '---',
    '',
    '## Edition Note & Attribution',
    '',
    'This technical comparison and its linked 12-page handbooks were generated with AI under human editorial direction. Always verify current pricing tiers, API quotas, and security terms against official vendor documentation before production use.',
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
