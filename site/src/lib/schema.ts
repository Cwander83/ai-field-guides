export const SITE_ORIGIN = 'https://twelve-pages.com';
export const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
export const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
export const EDITORIAL_AUTHOR_ID = `${SITE_ORIGIN}/editorial#editorial-team`;

export function formatIsoDate(updated: string): string {
  const trimmed = String(updated || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}$/.test(trimmed)) return `${trimmed}-01`;
  return '2026-11-01';
}

export function buildOrganizationSchema(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'Twelve Pages',
    alternateName: 'Twelve Pages Visual AI Handbooks',
    url: SITE_ORIGIN,
    email: 'editorial@twelve-pages.com',
    description:
      'Independent editorial library publishing AI-authored, human-directed 12-page visual handbooks, head-to-head AI tool comparisons, interactive developer utilities, and printable magazine PDFs.',
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_ORIGIN}/icon-512.png`,
      width: 512,
      height: 512,
    },
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'editorial and technical support',
      email: 'editorial@twelve-pages.com',
      url: `${SITE_ORIGIN}/contact`,
      availableLanguage: ['English', 'en'],
    },
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'US',
    },
    sameAs: ['https://github.com/Cwander83/ai-field-guides'],
    publishingPrinciples: `${SITE_ORIGIN}/editorial`,
    keywords:
      'Visual 12-Page Handbooks, AI Developer Tools, Model Context Protocol (MCP), AGENTS.md, Generative Engine Optimization',
    knowsAbout: [
      'Artificial Intelligence',
      'AI Agents',
      'Visual 12-Page Handbooks',
      'AI Developer Tools',
      'Model Context Protocol',
      'Model Context Protocol (MCP)',
      'AGENTS.md',
      'Generative Engine Optimization',
      'Developer Workflows',
      'Creative AI Studios',
      'Technical Handbooks',
    ],
  };
}

export function buildEditorialAuthorSchema(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': EDITORIAL_AUTHOR_ID,
    name: 'Twelve Pages Editorial Team',
    url: `${SITE_ORIGIN}/editorial`,
    parentOrganization: {
      '@id': ORGANIZATION_ID,
    },
  };
}

export function buildWebSiteSchema(description: string): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'Twelve Pages',
    alternateName: 'Twelve Pages Visual AI Handbooks',
    url: SITE_ORIGIN,
    description,
    inLanguage: 'en-US',
    keywords:
      'visual 12-page handbooks, AI field guides, MCP server, AGENTS.md generator, AI tool comparisons, prompt library',
    publisher: {
      '@id': ORGANIZATION_ID,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_ORIGIN}/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildChapterPartsSchema(
  canonicalGuideUrl: string,
  chapters: Array<{ number: number; id: string; title: string }>,
): Array<Record<string, unknown>> {
  return chapters.map((ch) => ({
    '@type': 'WebPageElement',
    position: ch.number,
    name: `${ch.number}. ${ch.title}`,
    url: `${canonicalGuideUrl}#${ch.id}`,
  }));
}

export function buildFaqSchema(
  faqs: Array<{ question: string; answer: string }>,
): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function buildWebAppSchema(opts: {
  name: string;
  url: string;
  description: string;
  featureList?: string[];
}): Record<string, unknown> {
  return {
    '@type': 'WebApplication',
    name: opts.name,
    url: opts.url,
    description: opts.description,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'All',
    inLanguage: 'en-US',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    publisher: {
      '@id': ORGANIZATION_ID,
    },
    isPartOf: {
      '@id': WEBSITE_ID,
    },
    ...(opts.featureList && opts.featureList.length > 0
      ? { featureList: opts.featureList }
      : {}),
  };
}

