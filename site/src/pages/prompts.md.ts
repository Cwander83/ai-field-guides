import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import { extractPromptLibrary, type PromptRecipe } from '../lib/promptLibrary';
import { SITE_ORIGIN } from '../lib/schema';
import type { EcosystemCategory, EnrichedGuide } from '../types/guide';

const COLOR_EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

function stripEmojis(value: string): string {
  return value.replace(COLOR_EMOJI_STRIP_RE, '');
}

export const GET: APIRoute = () => {
  const categories = catalogData.categories as EcosystemCategory[];
  const guides = catalogData.guides as EnrichedGuide[];
  const recipes = extractPromptLibrary(guides, 2);

  const recipesByEco = new Map<string, PromptRecipe[]>();
  for (const cat of categories) {
    recipesByEco.set(cat.id, []);
  }
  for (const recipe of recipes) {
    const list = recipesByEco.get(recipe.ecosystem) ?? [];
    list.push(recipe);
    recipesByEco.set(recipe.ecosystem, list);
  }

  const lines: string[] = [
    '# AI Prompt Formulas, AGENTS.md & CLI Recipes — Twelve Pages',
    '',
    `> Copy-paste verified AI prompt templates, portable \`AGENTS.md\` and MCP server configurations, and terminal automation commands curated from ${guides.length} visual 12-page handbooks.`,
    '',
    `- **Canonical Web Library:** ${SITE_ORIGIN}/prompts`,
    `- **Markdown Library:** ${SITE_ORIGIN}/prompts.md`,
    `- **Total Curated Recipes:** ${recipes.length} across ${categories.length} ecosystems`,
    `- **Concise LLM Index:** ${SITE_ORIGIN}/llms.txt`,
    `- **Remote MCP Endpoint:** ${SITE_ORIGIN}/api/mcp (${SITE_ORIGIN}/mcp)`,
    `- **Authorship:** AI-authored under human editorial direction (${SITE_ORIGIN}/editorial)`,
    '',
  ];

  for (const cat of categories) {
    const catRecipes = recipesByEco.get(cat.id) ?? [];
    if (catRecipes.length === 0) continue;

    lines.push(`## ${cat.title} (${catRecipes.length} Recipes)`, '');
    lines.push(
      `- **Topic Hub:** ${SITE_ORIGIN}/topics/${cat.id} ([Markdown](${SITE_ORIGIN}/topics/${cat.id}.md))`,
      '',
    );

    for (const recipe of catRecipes) {
      const cleanCode = stripEmojis(recipe.code).trim();
      const fence = cleanCode.includes('```') ? '````' : '```';

      lines.push(`### ${recipe.title}`, '');
      lines.push(`- **Kind:** ${recipe.kind} · **Category:** ${recipe.category}`);
      lines.push(
        `- **Source Handbook:** [${recipe.guideTitle}](${SITE_ORIGIN}${recipe.guideUrl}) ([Markdown](${SITE_ORIGIN}${recipe.guideUrl}.md))`,
      );
      lines.push(`- **Chapter Deep Link:** ${SITE_ORIGIN}${recipe.chapterUrl}`);
      lines.push('', recipe.summary, '');
      lines.push(`${fence}\n${cleanCode}\n${fence}`, '');
    }
  }

  lines.push(
    '---',
    '',
    '## Edition Note & Attribution',
    '',
    'All prompt formulas, agent rule templates, and CLI snippets on Twelve Pages are curated from AI-authored 12-page handbooks reviewed under human editorial direction. Always inspect commands, paths, and credentials before executing in production environments.',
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
