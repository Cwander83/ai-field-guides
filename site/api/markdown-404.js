/**
 * Vercel Serverless Function — Agent-Friendly Markdown 404 Handler
 *
 * Served with HTTP 404 when an AI agent or Markdown client requests an unknown
 * path on twelve-pages.com with `Accept: text/markdown`.
 */

function sanitizeRequestedPath(rawUrl) {
  const raw = typeof rawUrl === 'string' ? rawUrl : '/';
  const pathnameOnly = raw.split('?')[0].split('#')[0] || '/';
  let decoded = pathnameOnly;
  try {
    decoded = decodeURIComponent(pathnameOnly);
  } catch {
    decoded = pathnameOnly;
  }
  const cleaned = decoded
    .replace(/[^a-zA-Z0-9/_.\-~:@+]/g, '')
    .slice(0, 160);
  if (!cleaned || !cleaned.startsWith('/')) {
    return `/${cleaned}`;
  }
  return cleaned;
}

export default function handler(req, res) {
  const requestedPath = sanitizeRequestedPath(
    req?.headers?.['x-matched-path'] && req.headers['x-matched-path'] !== '/api/markdown-404'
      ? req.headers['x-matched-path']
      : req?.url,
  );

  const markdown = [
    '# 404 — Page Not Found on Twelve Pages',
    '',
    `The requested path \`${requestedPath}\` does not match any published handbook, comparison matrix, topic hub, or interactive tool on **Twelve Pages** (\`https://twelve-pages.com\`).`,
    '',
    '## Machine-Readable Discovery & Recovery Endpoints',
    '',
    '- **Concise LLM Index (`llms.txt`)**: https://twelve-pages.com/llms.txt',
    '- **Full Handbook Corpus (`llms-full.txt`)**: https://twelve-pages.com/llms-full.txt',
    '- **MCP Server & API Docs**: https://twelve-pages.com/mcp (Streamable HTTP endpoint: `https://twelve-pages.com/api/mcp`)',
    '- **MCP Discovery Manifest**: https://twelve-pages.com/.well-known/mcp.json',
    '- **XML Sitemap**: https://twelve-pages.com/sitemap.xml',
    '',
    '## Clean Markdown Directories',
    '',
    '- **14 Ecosystem Topic Hubs**: https://twelve-pages.com/topics.md',
    '- **15 Head-to-Head AI Tool Comparisons**: https://twelve-pages.com/compare.md',
    '- **Curated Prompt, `AGENTS.md` & CLI Recipes**: https://twelve-pages.com/prompts.md',
    '- **Individual Handbooks**: `https://twelve-pages.com/guides/<ecosystem>/<slug>.md` (or send `Accept: text/markdown` to any handbook URL)',
    '',
  ].join('\n');

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Vary', 'Accept');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  res.statusCode = 404;
  if (typeof res.status === 'function') {
    res.status(404);
  }

  if (req?.method === 'HEAD') {
    if (typeof res.end === 'function') {
      return res.end();
    }
    return res.send('');
  }

  if (typeof res.send === 'function') {
    return res.send(markdown);
  }
  return res.end(markdown);
}
