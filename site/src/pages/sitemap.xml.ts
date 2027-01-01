import type { APIRoute } from 'astro';
import catalogData from '../generated/catalog-enriched.json';
import { TOOL_COMPARISONS } from '../lib/comparisons';
import { parseGuide } from '../lib/parseGuide';
import { formatIsoDate, SITE_ORIGIN } from '../lib/schema';
import type { EcosystemCategory, EnrichedGuide } from '../types/guide';

interface SitemapImage {
  loc: string;
  title?: string;
  caption?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function imageNode(img: SitemapImage): string {
  const lines = ['    <image:image>', `      <image:loc>${escapeXml(img.loc)}</image:loc>`];
  if (img.title) {
    lines.push(`      <image:title>${escapeXml(img.title)}</image:title>`);
  }
  if (img.caption) {
    lines.push(`      <image:caption>${escapeXml(img.caption)}</image:caption>`);
  }
  lines.push('    </image:image>');
  return lines.join('\n');
}

function urlNode(
  loc: string,
  lastmod: string,
  changefreq: string,
  priority: string,
  images: SitemapImage[] = [],
): string {
  const lines = [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`,
    `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
    `    <changefreq>${escapeXml(changefreq)}</changefreq>`,
    `    <priority>${escapeXml(priority)}</priority>`,
    ...images.map(imageNode),
    '  </url>',
  ];
  return lines.join('\n');
}

function toAbsoluteAssetUrl(assetPath: string): string {
  if (assetPath.startsWith('http://') || assetPath.startsWith('https://')) {
    return assetPath;
  }
  return `${SITE_ORIGIN}${assetPath.startsWith('/') ? assetPath : `/${assetPath}`}`;
}

export const GET: APIRoute = () => {
  const categories = catalogData.categories as EcosystemCategory[];
  const guides = catalogData.guides as EnrichedGuide[];

  const latestByEco = new Map<string, string>();
  const latestMod = guides.reduce((latest, g) => {
    const mod = g.updatedDate || formatIsoDate(g.updated);
    const curEco = latestByEco.get(g.ecosystem);
    if (!curEco || mod > curEco) latestByEco.set(g.ecosystem, mod);
    return mod > latest ? mod : latest;
  }, '2026-11-01');

  const urls = [
    urlNode(`${SITE_ORIGIN}/`, latestMod, 'weekly', '1.0'),
    urlNode(`${SITE_ORIGIN}/topics`, latestMod, 'weekly', '0.9'),
    urlNode(`${SITE_ORIGIN}/compare`, latestMod, 'weekly', '0.9'),
    urlNode(`${SITE_ORIGIN}/prompts`, latestMod, 'weekly', '0.9'),
    urlNode(`${SITE_ORIGIN}/tools`, latestMod, 'weekly', '0.9'),
    urlNode(`${SITE_ORIGIN}/updates`, latestMod, 'daily', '0.9'),
    urlNode(`${SITE_ORIGIN}/tools/agents-md-generator`, latestMod, 'monthly', '0.85'),
    urlNode(`${SITE_ORIGIN}/tools/ai-robots-txt-generator`, latestMod, 'monthly', '0.85'),
    urlNode(`${SITE_ORIGIN}/tools/local-llm-vram-calculator`, latestMod, 'monthly', '0.85'),
    urlNode(`${SITE_ORIGIN}/tools/llm-cost-calculator`, latestMod, 'monthly', '0.85'),
    ...categories.map((cat) =>
      urlNode(
        `${SITE_ORIGIN}/topics/${cat.id}`,
        latestByEco.get(cat.id) ?? latestMod,
        'weekly',
        '0.9',
      ),
    ),
    ...TOOL_COMPARISONS.map((comp) =>
      urlNode(
        `${SITE_ORIGIN}/compare/${comp.slug}`,
        comp.updatedDate,
        'monthly',
        '0.85',
        [
          {
            loc: `${SITE_ORIGIN}/compare/${comp.slug}/og.png`,
            title: `${comp.title} — Technical Architecture Comparison`,
          },
        ],
      ),
    ),
    ...guides.map((guide) => {
      const parsed = parseGuide(guide);
      const images: SitemapImage[] = [
        {
          loc: `${SITE_ORIGIN}${guide.ogImageUrl}`,
          title: `${guide.title} — 12-Page Visual Handbook`,
        },
      ];

      if (guide.diagramPngUrl) {
        images.push({
          loc: toAbsoluteAssetUrl(guide.diagramPngUrl),
          title: `${guide.title} Architecture Diagram`,
          caption: guide.diagramAlt || `${guide.title} workflow and architecture diagram`,
        });
      }

      if (parsed.heroImageUrl && !parsed.heroImageUrl.startsWith('data:')) {
        images.push({
          loc: toAbsoluteAssetUrl(parsed.heroImageUrl),
          title: `${guide.title} Cover Illustration`,
          caption: parsed.heroImageAlt || `${guide.title} cover illustration`,
        });
      }

      return urlNode(
        `${SITE_ORIGIN}${guide.url}`,
        guide.updatedDate || formatIsoDate(guide.updated),
        'monthly',
        '0.8',
        images,
      );
    }),
    urlNode(`${SITE_ORIGIN}/about`, latestMod, 'monthly', '0.6'),
    urlNode(`${SITE_ORIGIN}/contact`, latestMod, 'monthly', '0.5'),
    urlNode(`${SITE_ORIGIN}/editorial`, latestMod, 'monthly', '0.5'),
    urlNode(`${SITE_ORIGIN}/privacy`, latestMod, 'monthly', '0.4'),
    urlNode(`${SITE_ORIGIN}/terms`, latestMod, 'monthly', '0.4'),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
