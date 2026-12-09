import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mcpRoot = path.resolve(__dirname, '..');

function extractTextContent(result) {
  assert.ok(result && Array.isArray(result.content), 'Expected tool result with content array');
  assert.ok(!result.isError, `Expected non-error tool response, received error: ${JSON.stringify(result.content)}`);
  const textBlocks = result.content
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text);
  assert.ok(textBlocks.length > 0, 'Expected at least one text block in tool response');
  return textBlocks.join('\n');
}

async function run() {
  const cleanEnv = {};
  for (const [key, val] of Object.entries(process.env)) {
    if (typeof val === 'string') {
      cleanEnv[key] = val;
    }
  }
  cleanEnv.TWELVE_PAGES_LOCAL_REPO = '..';

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(mcpRoot, 'dist', 'index.js')],
    cwd: mcpRoot,
    env: cleanEnv,
  });

  const client = new Client(
    {
      name: 'twelve-pages-mcp-smoke-test',
      version: '1.0.0',
    },
    {
      capabilities: {},
    },
  );

  try {
    await client.connect(transport);

    // 1. Verify tools list
    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name).sort();
    assert.deepEqual(
      toolNames,
      ['list_handbooks', 'read_handbook', 'search_handbooks'],
      `Expected 3 MCP tools, got: ${toolNames.join(', ')}`,
    );
    console.log(`[1/5] listTools verified (${toolNames.join(', ')})`);

    // 2. Verify list_handbooks
    const listResult = await client.callTool({
      name: 'list_handbooks',
      arguments: { topic: 'claude', limit: 10 },
    });
    const listText = extractTextContent(listResult);
    assert.ok(
      listText.includes('https://twelve-pages.com/guides/'),
      'list_handbooks response must cite https://twelve-pages.com/guides/',
    );
    assert.ok(
      listText.includes('claude/claude-meetings'),
      'list_handbooks(topic="claude") must include claude/claude-meetings',
    );
    console.log('[2/5] list_handbooks verified');

    // 3. Verify search_handbooks (query: "MCP")
    const searchResult = await client.callTool({
      name: 'search_handbooks',
      arguments: { query: 'MCP', limit: 5 },
    });
    const searchText = extractTextContent(searchResult);
    assert.ok(
      searchText.includes('https://twelve-pages.com/guides/'),
      'search_handbooks response must cite https://twelve-pages.com/guides/',
    );
    console.log('[3/5] search_handbooks(query="MCP") verified');

    // 4. Verify read_handbook (id: "claude/claude-meetings", chapter: 1)
    const readResult = await client.callTool({
      name: 'read_handbook',
      arguments: { id: 'claude/claude-meetings', chapter: 1 },
    });
    const readText = extractTextContent(readResult);
    assert.ok(
      readText.includes('https://twelve-pages.com/guides/claude/claude-meetings'),
      'read_handbook response must cite https://twelve-pages.com/guides/claude/claude-meetings',
    );
    assert.ok(
      readText.includes('https://twelve-pages.com/compare'),
      'read_handbook response must cite https://twelve-pages.com/compare',
    );
    assert.ok(
      readText.includes('.pdf'),
      'read_handbook response must cite Printable 12-Page PDF URL',
    );
    assert.ok(
      /##\s+1\.\s+/.test(readText),
      'read_handbook(chapter=1) must contain "## 1." chapter heading',
    );
    assert.ok(
      !/##\s+2\.\s+/.test(readText),
      'read_handbook(chapter=1) must filter out subsequent "## 2." chapter section',
    );
    console.log('[4/5] read_handbook(id="claude/claude-meetings", chapter=1) verified');

    // 5. Verify resources
    const { resources } = await client.listResources();
    const resourceUris = resources.map((r) => r.uri).sort();
    assert.deepEqual(
      resourceUris,
      ['twelve-pages://index/llms.txt', 'twelve-pages://topics/list'],
      `Expected 2 MCP resources, got: ${resourceUris.join(', ')}`,
    );

    const llmsResource = await client.readResource({
      uri: 'twelve-pages://index/llms.txt',
    });
    assert.ok(
      llmsResource.contents[0]?.text?.includes('https://twelve-pages.com/guides/'),
      'llms.txt resource must contain https://twelve-pages.com/guides/',
    );

    const topicsResource = await client.readResource({
      uri: 'twelve-pages://topics/list',
    });
    assert.ok(
      topicsResource.contents[0]?.text?.includes('https://twelve-pages.com/topics/'),
      'topics/list resource must contain https://twelve-pages.com/topics/',
    );
    console.log('[5/5] listResources & readResource verified');

    console.log('PASS: twelve-pages-mcp passed all tool and resource checks.');
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
