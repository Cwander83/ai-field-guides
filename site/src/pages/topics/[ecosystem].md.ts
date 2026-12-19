import type { APIRoute } from 'astro';
import catalogData from '../../generated/catalog-enriched.json';
import {
  ECOSYSTEM_PLAIN_SUMMARIES,
  ECOSYSTEM_SHORT_NAMES,
  getApproachabilityRank,
} from '../../lib/goals';
import { SITE_ORIGIN } from '../../lib/schema';
import type { EcosystemCategory, EnrichedGuide } from '../../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

function stripEmojis(value: string): string {
  return value.replace(COLOR_EMOJI_STRIP_RE, '');
}

export function getStaticPaths() {
  const categories = catalogData.categories as EcosystemCategory[];
  const guides = catalogData.guides as EnrichedGuide[];

  return categories.map((cat) => {
    const ecoGuides = guides
      .filter((g) => g.ecosystem === cat.id)
      .sort((a, b) => getApproachabilityRank(a) - getApproachabilityRank(b));
    const otherCategories = categories.filter((c) => c.id !== cat.id);

    return {
      params: { ecosystem: cat.id },
      props: { cat, ecoGuides, otherCategories },
    };
  });
}

export const GET: APIRoute = ({ props }) => {
  const { cat, ecoGuides, otherCategories } = props as {
    cat: EcosystemCategory;
    ecoGuides: EnrichedGuide[];
    otherCategories: EcosystemCategory[];
  };

  const shortName = ECOSYSTEM_SHORT_NAMES[cat.id] || cat.shortTitle || cat.title;
  const plainSummary = ECOSYSTEM_PLAIN_SUMMARIES[cat.id] || cat.description;
  const ecoPages = ecoGuides.reduce((sum, g) => sum + g.pages, 0);

  const lines: string[] = [
    `# ${cat.title}`,
    '',
    `> ${plainSummary}`,
    '',
  ];

  if (cat.description && cat.description !== plainSummary) {
    lines.push(cat.description, '');
  }

  lines.push(
    `- **Topic Hub (Web):** ${SITE_ORIGIN}/topics/${cat.id}`,
    `- **Topic Hub (Markdown):** ${SITE_ORIGIN}/topics/${cat.id}.md`,
    `- **All Topics Directory:** ${SITE_ORIGIN}/topics (${SITE_ORIGIN}/topics.md)`,
    `- **Collection Size:** ${ecoGuides.length} visual 12-page handbooks (${ecoPages} illustrated pages)`,
    `- **Authorship:** AI-authored under human editorial direction & print QA (${SITE_ORIGIN}/editorial)`,
    '',
    `## Handbooks in ${shortName}`,
    '',
  );

  for (const guide of ecoGuides) {
    lines.push(`### ${guide.title}`, '');
    lines.push(`> ${guide.subtitle}`, '');
    lines.push(`- **Web Edition:** ${SITE_ORIGIN}${guide.url}`);
    lines.push(`- **Markdown Twin:** ${SITE_ORIGIN}${guide.markdownUrl}`);
    lines.push(`- **Printable 12-Page PDF:** ${SITE_ORIGIN}${guide.pdfUrl} (${guide.pdfSizeLabel})`);
    lines.push(
      `- **Version:** v${guide.version} (Updated ${guide.updated}) · ${guide.readingMinutes} min read (${guide.pages} pages)`,
    );
    if (guide.tags.length > 0) {
      lines.push(`- **Tags:** ${guide.tags.join(' · ')}`);
    }
    lines.push('');
  }

  if (otherCategories.length > 0) {
    lines.push('## Other Ecosystem Topic Hubs', '');
    for (const other of otherCategories) {
      const otherLabel = ECOSYSTEM_SHORT_NAMES[other.id] || other.shortTitle || other.title;
      lines.push(
        `- [${otherLabel}](${SITE_ORIGIN}/topics/${other.id}.md) ([Web](${SITE_ORIGIN}/topics/${other.id}))`,
      );
    }
    lines.push('');
  }

  lines.push(
    '---',
    '',
    '## Edition Note & Attribution',
    '',
    'All handbooks in this topic collection were generated with AI under human editorial direction and 12-page print QA. Verify commands, pricing tiers, and security settings against official vendor documentation before production use.',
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
