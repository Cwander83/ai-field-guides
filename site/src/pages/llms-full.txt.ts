import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import { extractLeadText } from '../lib/guideToMarkdown';
import { parseGuide } from '../lib/parseGuide';
import { SITE_ORIGIN } from '../lib/schema';
import type { EcosystemCategory, EnrichedGuide } from '../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

export const GET: APIRoute = () => {
  const categories = catalogData.categories as EcosystemCategory[];
  const guides = catalogData.guides as EnrichedGuide[];

  const byCategory = new Map<string, EnrichedGuide[]>();
  for (const cat of categories) {
    byCategory.set(cat.id, []);
  }
  for (const guide of guides) {
    const list = byCategory.get(guide.ecosystem) ?? [];
    list.push(guide);
    byCategory.set(guide.ecosystem, list);
  }

  const lines: string[] = [
    '# Twelve Pages — Full Handbook Corpus Index',
    '',
    `> Complete structured index of all ${guides.length} visual 12-page handbooks (${catalogData.stats.totalPages} illustrated pages across ${categories.length} ecosystems) published at ${SITE_ORIGIN}.`,
    '',
    'All handbooks, topics, diagrams, and illustrations are AI-authored under human editorial direction and print QA. Always verify critical commands, security policies, and vendor pricing against official documentation.',
    '',
    `- Concise Directory: ${SITE_ORIGIN}/llms.txt`,
    `- MCP Setup & Documentation: ${SITE_ORIGIN}/mcp`,
    `- Remote Streamable HTTP MCP Endpoint: ${SITE_ORIGIN}/api/mcp`,
    `- MCP Discovery Manifest: ${SITE_ORIGIN}/.well-known/mcp.json`,
    `- Head-to-Head AI Tool Comparisons: ${SITE_ORIGIN}/compare (${SITE_ORIGIN}/compare.md)`,
    `- Copy-Paste Prompt & Config Library: ${SITE_ORIGIN}/prompts (${SITE_ORIGIN}/prompts.md)`,
    `- Free Interactive AI Developer Tools: ${SITE_ORIGIN}/tools`,
    `- About Twelve Pages: ${SITE_ORIGIN}/about`,
    `- Contact & Corrections: ${SITE_ORIGIN}/contact`,
    `- AI & Editorial Disclosure: ${SITE_ORIGIN}/editorial`,
    `- Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    `- RSS Feed: ${SITE_ORIGIN}/rss.xml`,
    `- JSON Feed: ${SITE_ORIGIN}/feed.json`,
    '',
  ];

  for (const cat of categories) {
    const catGuides = byCategory.get(cat.id) ?? [];
    if (catGuides.length === 0) continue;

    lines.push(`## ${cat.title} (${catGuides.length} Handbooks)`);
    lines.push('');
    lines.push(`Topic Hub: ${SITE_ORIGIN}/topics/${cat.id} (${SITE_ORIGIN}/topics/${cat.id}.md)`);
    if (cat.description) {
      lines.push('');
      lines.push(cat.description);
    }
    lines.push('');

    for (const guide of catGuides) {
      const parsed = parseGuide(guide);
      lines.push(`### ${guide.title}`);
      lines.push('');
      lines.push(`> ${guide.subtitle}`);
      lines.push('');
      lines.push(`- Web: ${SITE_ORIGIN}${guide.url}`);
      lines.push(`- Markdown: ${SITE_ORIGIN}${guide.markdownUrl}`);
      lines.push(`- PDF: ${SITE_ORIGIN}${guide.pdfUrl} (${guide.pdfSizeLabel})`);
      lines.push(`- Version: v${guide.version} | Updated: ${guide.updated} | Pages: ${guide.pages}`);
      if (parsed.badges.length > 0) {
        lines.push(`- Tags: ${parsed.badges.join(', ')}`);
      }

      if (parsed.pillars.length > 0) {
        lines.push('- Core Takeaways:');
        for (const p of parsed.pillars) {
          lines.push(`  - ${p.title}: ${p.description}`);
        }
      }

      lines.push('- Chapters:');
      for (const ch of parsed.chapters) {
        const lead = extractLeadText(ch.leadHtml);
        lines.push(lead ? `  ${ch.number}. ${ch.title} — ${lead}` : `  ${ch.number}. ${ch.title}`);
      }
      lines.push('');
    }
  }

  const body = `${lines.join('\n').replace(COLOR_EMOJI_STRIP_RE, '').trim()}\n`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  });
};
