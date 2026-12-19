import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(SITE_DIR, 'dist');
const VERCEL_JSON_PATH = path.join(SITE_DIR, 'vercel.json');

function sha256Base64(content) {
  return crypto.createHash('sha256').update(content).digest('base64');
}

function walkHtmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkHtmlFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

function processDistHtml() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error(`Missing build output directory: ${DIST_DIR}`);
  }

  const htmlFiles = walkHtmlFiles(DIST_DIR);
  const hashSet = new Set();
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

  for (const htmlFile of htmlFiles) {
    let html = fs.readFileSync(htmlFile, 'utf8');
    let modified = false;

    html = html.replace(scriptRegex, (fullMatch, attrs, body) => {
      const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
      const scriptType = typeMatch ? typeMatch[1].trim().toLowerCase() : '';
      if (scriptType === 'application/ld+json') {
        return fullMatch;
      }

      const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
      if (srcMatch) {
        const src = srcMatch[1].trim();
        if (src.startsWith('/')) {
          const assetPath = path.join(DIST_DIR, src.replace(/^\/+/, ''));
          if (fs.existsSync(assetPath)) {
            const fileBuf = fs.readFileSync(assetPath);
            const hash = `sha256-${sha256Base64(fileBuf)}`;
            hashSet.add(`'${hash}'`);
            if (!/\bintegrity\s*=/i.test(attrs)) {
              modified = true;
              return `<script${attrs} integrity="${hash}">${body}</script>`;
            }
          }
        }
        return fullMatch;
      }

      const hash = `sha256-${sha256Base64(Buffer.from(body, 'utf8'))}`;
      hashSet.add(`'${hash}'`);
      return fullMatch;
    });

    if (modified) {
      fs.writeFileSync(htmlFile, html, 'utf8');
    }
  }

  return Array.from(hashSet).sort();
}

function buildVercelConfig(scriptHashes) {
  const gaDomains = [
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
    'https://region1.google-analytics.com',
    'https://*.g.doubleclick.net',
  ].join(' ');

  const csp = [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')} 'strict-dynamic' https: 'unsafe-inline' 'report-sample'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${gaDomains}`,
    `connect-src 'self' ${gaDomains}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');

  const markdownAcceptCondition = [
    {
      type: 'header',
      key: 'accept',
      value: '.*text/markdown.*',
    },
  ];

  const markdownHeaders = [
    { key: 'Content-Type', value: 'text/markdown; charset=utf-8' },
    { key: 'Cache-Control', value: 'public, max-age=3600' },
    { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
    { key: 'X-Robots-Tag', value: 'noindex, follow' },
    { key: 'Vary', value: 'Accept' },
  ];

  return {
    cleanUrls: true,
    trailingSlash: false,
    rewrites: [
      {
        source: '/',
        has: markdownAcceptCondition,
        destination: '/llms.txt',
      },
      {
        source: '/guides/:ecosystem/:slug',
        has: markdownAcceptCondition,
        destination: '/guides/:ecosystem/:slug.md',
      },
      {
        source: '/compare',
        has: markdownAcceptCondition,
        destination: '/compare.md',
      },
      {
        source: '/compare/:slug',
        has: markdownAcceptCondition,
        destination: '/compare/:slug.md',
      },
      {
        source: '/topics',
        has: markdownAcceptCondition,
        destination: '/topics.md',
      },
      {
        source: '/topics/:ecosystem',
        has: markdownAcceptCondition,
        destination: '/topics/:ecosystem.md',
      },
      {
        source: '/prompts',
        has: markdownAcceptCondition,
        destination: '/prompts.md',
      },
      {
        source:
          '/((?!$|guides/|compare$|compare/|topics$|topics/|prompts$|tools$|tools/|mcp$|about$|contact$|editorial$|privacy$|terms$|404$|api/|\\.well-known/|_astro/|d4e8f2a9c1b743069e5a12c8f0b3d7e1\\.txt$|.*\\.(?:md|txt|xml|json|png|webp|svg|ico|pdf|webmanifest|css|js)$).*)',
        has: markdownAcceptCondition,
        destination: '/api/markdown-404',
      },
    ],
    headers: [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=(), focus-without-user-activation=()',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'same-origin',
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
      {
        source: '/.well-known/security.txt',
        headers: [
          { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/.well-known/mcp.json',
        headers: [
          { key: 'Content-Type', value: 'application/json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
        ],
      },
      {
        source: '/.well-known/mcp/server-card.json',
        headers: [
          { key: 'Content-Type', value: 'application/json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
        ],
      },
      {
        source: '/robots.txt',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/sitemap.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/guides/([^./]+/[^./]+)',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/compare',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/compare/([^./]+)',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/topics',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/topics/([^./]+)',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/prompts',
        headers: [{ key: 'Vary', value: 'Accept' }],
      },
      {
        source: '/d4e8f2a9c1b743069e5a12c8f0b3d7e1.txt',
        headers: [
          { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/compare\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/compare/(.*)\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/topics\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/topics/(.*)\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/prompts\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/404\\.md',
        headers: markdownHeaders,
      },
      {
        source: '/llms.txt',
        headers: markdownHeaders,
      },
      {
        source: '/llms-full.txt',
        headers: markdownHeaders,
      },
      {
        source: '/rss.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/feed.json',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)\\.pdf',
        headers: [
          { key: 'Content-Disposition', value: 'inline' },
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)\\.webp',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)/og\\.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/compare/(.*)/og\\.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)/cover\\.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)/diagram\\.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/guides/(.*)/assets/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/og-default.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/favicon.svg',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/favicon.ico',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/favicon-32x32.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/icon-192.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/icon-512.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
      {
        source: '/apple-touch-icon.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
    ],
  };
}

const hashes = processDistHtml();
if (hashes.length === 0) {
  throw new Error('Expected at least 1 executable script hash in dist HTML.');
}

const config = buildVercelConfig(hashes);
fs.writeFileSync(
  VERCEL_JSON_PATH,
  `${JSON.stringify(config, null, 2)}\n`,
  'utf8',
);

console.log(`Synced CSP (${hashes.length} unique script hashes) into vercel.json.`);
