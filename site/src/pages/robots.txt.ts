import type { APIRoute } from 'astro';
import { SITE_ORIGIN } from '../lib/schema';

export const GET: APIRoute = () => {
  const allowedAgents = [
    '*',
    'Googlebot',
    'Bingbot',
    'Applebot',
    'Applebot-Extended',
    'OAI-SearchBot',
    'ChatGPT-User',
    'GPTBot',
    'Claude-SearchBot',
    'Claude-User',
    'ClaudeBot',
    'PerplexityBot',
    'Perplexity-User',
    'Google-Extended',
    'Google-NotebookLM',
    'Meta-ExternalAgent',
    'Meta-ExternalFetcher',
    'MistralAI-User',
    'YouBot',
    'DuckAssistBot',
    'Amazonbot',
  ];

  const disallowedAgents = ['Bytespider', 'CCBot'];

  const blocks = [
    ...allowedAgents.map((ua) => `User-agent: ${ua}\nAllow: /`),
    ...disallowedAgents.map((ua) => `User-agent: ${ua}\nDisallow: /`),
  ];

  const footer = [
    `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    `# LLMs: ${SITE_ORIGIN}/llms.txt`,
    `# LLMs Full: ${SITE_ORIGIN}/llms-full.txt`,
    `# RSS: ${SITE_ORIGIN}/rss.xml`,
    `# JSON Feed: ${SITE_ORIGIN}/feed.json`,
    `# MCP Docs: ${SITE_ORIGIN}/mcp`,
    `# MCP Manifest: ${SITE_ORIGIN}/.well-known/mcp.json`,
  ].join('\n');

  const body = `${blocks.join('\n\n')}\n\n${footer}\n`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
