import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_DIR = path.resolve(__dirname, '..');
const SITEMAP_PATH = path.join(SITE_DIR, 'dist', 'sitemap.xml');

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const HOST = 'twelve-pages.com';
const KEY = 'd4e8f2a9c1b743069e5a12c8f0b3d7e1';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractSitemapUrls(xml) {
  const urls = [];
  const seen = new Set();
  for (const match of xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)) {
    const url = decodeXmlEntities(match[1].trim());
    if (url && !seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

async function main() {
  const isDryRun = process.argv.includes('--dry-run');

  if (!fs.existsSync(SITEMAP_PATH)) {
    console.error(`Error: Sitemap not found at ${SITEMAP_PATH}. Run "npm run build" first.`);
    process.exit(1);
  }

  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const urlList = extractSitemapUrls(xml);

  if (urlList.length === 0) {
    console.error(`Error: No <loc> URLs found in ${SITEMAP_PATH}.`);
    process.exit(1);
  }

  const payload = {
    host: HOST,
    key: KEY,
    keyLocation: KEY_LOCATION,
    urlList,
  };

  if (isDryRun) {
    console.log(
      `[IndexNow dry-run] Ready to submit ${urlList.length} URLs for host "${HOST}".`,
    );
    console.log(`  Endpoint:    ${INDEXNOW_ENDPOINT}`);
    console.log(`  Key file:    ${KEY_LOCATION}`);
    console.log(`  Sample URLs: ${urlList.slice(0, 5).join(', ')}`);
    return;
  }

  const response = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    console.error(
      `IndexNow submission failed with HTTP ${response.status} ${response.statusText}: ${bodyText}`,
    );
    process.exit(1);
  }

  console.log(
    `IndexNow submission succeeded (HTTP ${response.status}): submitted ${urlList.length} URLs for ${HOST}.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
