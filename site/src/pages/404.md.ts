import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import { SITE_ORIGIN } from '../lib/schema';

export const GET: APIRoute = () => {
  const { totalGuides, totalEcosystems } = catalogData.stats;

  const lines: string[] = [
    '# 404 — Page Not Found | Twelve Pages',
    '',
    '> The requested path or handbook URL could not be found on Twelve Pages. It may have moved, been renamed, or been mistyped.',
    '',
    '## Machine-Readable Discovery & Recovery Links',
    '',
    `- **Concise LLM & Agent Directory:** ${SITE_ORIGIN}/llms.txt`,
    `- **Full Handbook Corpus Index:** ${SITE_ORIGIN}/llms-full.txt`,
    `- **MCP Server Setup & Remote HTTP Endpoint:** ${SITE_ORIGIN}/mcp (Streamable HTTP: \`${SITE_ORIGIN}/api/mcp\`, Manifest: \`${SITE_ORIGIN}/.well-known/mcp.json\`)`,
    `- **Canonical XML Sitemap:** ${SITE_ORIGIN}/sitemap.xml`,
    `- **Home Bookshelf (${totalGuides} Handbooks):** ${SITE_ORIGIN}/`,
    `- **All ${totalEcosystems} Topic Hubs (Markdown):** ${SITE_ORIGIN}/topics.md`,
    `- **Head-to-Head AI Tool Comparisons (Markdown):** ${SITE_ORIGIN}/compare.md`,
    `- **Copy-Paste Prompt & Config Library (Markdown):** ${SITE_ORIGIN}/prompts.md`,
    '',
  ];

  return new Response(`${lines.join('\n').trim()}\n`, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  });
};
