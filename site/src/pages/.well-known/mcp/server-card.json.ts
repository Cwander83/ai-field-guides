import type { APIRoute } from 'astro';
import catalogData from '../../../generated/catalog-enriched.json';
import { SITE_ORIGIN } from '../../../lib/schema';

function buildMcpServerCardPayload() {
  const { totalGuides, totalEcosystems } = catalogData.stats;
  const endpointUrl = `${SITE_ORIGIN}/api/mcp`;

  return {
    name: 'twelve-pages-mcp',
    title: 'Twelve Pages Handbooks MCP Server',
    version: '1.1.0',
    description: `Search, browse, and read ${totalGuides} visual 12-page AI, developer, and creative studio handbooks across ${totalEcosystems} ecosystems from Twelve Pages (${SITE_ORIGIN}) in clean Markdown.`,
    homepage: SITE_ORIGIN,
    documentationUrl: `${SITE_ORIGIN}/mcp`,
    repository: {
      url: 'https://github.com/Cwander83/ai-field-guides',
      subfolder: 'mcp',
    },
    serverInfo: {
      name: 'twelve-pages-mcp',
      title: 'Twelve Pages Handbooks MCP Server',
      version: '1.1.0',
    },
    protocolVersions: ['2025-06-18', '2025-03-26', '2024-11-05'],
    endpoints: [
      {
        type: 'streamable-http',
        url: endpointUrl,
      },
    ],
    remotes: [
      {
        type: 'streamable-http',
        url: endpointUrl,
      },
    ],
    transport: {
      type: 'streamable-http',
      url: endpointUrl,
    },
    authentication: {
      type: 'none',
    },
    capabilities: {
      tools: {
        listChanged: false,
      },
      resources: {
        subscribe: false,
        listChanged: false,
      },
    },
    tools: [
      {
        name: 'list_handbooks',
        title: 'List Twelve Pages Handbooks',
        description:
          'List visual 12-page AI, developer, and creative studio handbooks from Twelve Pages (twelve-pages.com), optionally filtered by ecosystem topic ID.',
        inputSchema: {
          type: 'object',
          properties: {
            topic: {
              type: 'string',
              description:
                'Optional ecosystem ID filter (e.g. "claude", "google", "openai", "vercel", "agent-engineering", "obsidian", "creative-media", "visibility-and-workflows", "open-harnesses", "desktop-and-os", "product-and-design", "cloud-data-and-commerce", "ai-ides", "t3-code").',
            },
            limit: {
              type: 'integer',
              minimum: 1,
              maximum: 150,
              default: 25,
              description: 'Maximum number of handbooks to return (default 25, max 150).',
            },
          },
          additionalProperties: false,
        },
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      {
        name: 'search_handbooks',
        title: 'Search Twelve Pages Handbooks',
        description:
          'Search across Twelve Pages 12-page handbooks by keyword, tool name, architecture pattern, or workflow across titles, subtitles, tags, takeaways, and 11-chapter outlines.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              minLength: 1,
              description:
                'Search query (e.g. "MCP", "T3 Code", "Cursor rules", "Obsidian Second Brain", "LiveKit voice", "Supabase pgvector").',
            },
            topic: {
              type: 'string',
              description:
                'Optional ecosystem ID filter (e.g. "claude", "agent-engineering", "ai-ides", "t3-code").',
            },
            limit: {
              type: 'integer',
              minimum: 1,
              maximum: 50,
              default: 8,
              description: 'Maximum number of top-ranked handbooks to return (default 8, max 50).',
            },
          },
          required: ['query'],
          additionalProperties: false,
        },
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      {
        name: 'read_handbook',
        title: 'Read Twelve Pages Handbook',
        description:
          'Read the clean Markdown edition of a Twelve Pages 12-page handbook (in full or filtered to a single chapter 1-11), complete with canonical Web Edition, Comparisons, and Printable 12-Page PDF citations.',
        inputSchema: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              minLength: 1,
              description:
                'Handbook ID ("<ecosystem>/<slug>", e.g. "claude/claude-meetings") or unique slug (e.g. "claude-meetings").',
            },
            chapter: {
              type: 'integer',
              minimum: 1,
              maximum: 11,
              description:
                'Optional chapter number (1-11) to return only the requested "## <chapter>." section instead of the entire handbook.',
            },
          },
          required: ['id'],
          additionalProperties: false,
        },
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
    ],
    resources: [
      {
        name: 'llms-txt-index',
        uri: 'twelve-pages://index/llms.txt',
        title: 'Twelve Pages Concise LLM Directory (llms.txt)',
        description:
          'Complete concise index of all Twelve Pages visual 12-page handbooks, canonical web links, clean Markdown endpoints, and printable PDFs.',
        mimeType: 'text/plain',
      },
      {
        name: 'topics-directory',
        uri: 'twelve-pages://topics/list',
        title: 'Twelve Pages Ecosystem Topic Hubs (14 Ecosystems)',
        description:
          'All 14 Twelve Pages AI, developer, and creative studio ecosystem topic hubs with handbook counts, descriptions, and canonical URLs.',
        mimeType: 'text/markdown',
      },
    ],
  };
}

export const GET: APIRoute = () => {
  return new Response(`${JSON.stringify(buildMcpServerCardPayload(), null, 2)}\n`, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
