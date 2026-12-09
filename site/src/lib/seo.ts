import type { EnrichedGuide } from '../types/guide';

export const INDEXNOW_KEY = 'd4e8f2a9c1b743069e5a12c8f0b3d7e1';
export const GITHUB_REPO_URL = 'https://github.com/Cwander83/ai-field-guides';

export interface SocialShareUrls {
  x: string;
  linkedin: string;
  reddit: string;
  hn: string;
}

const TITLE_STOP_WORDS = new Set([
  'with',
  'from',
  'guide',
  'guides',
  'agents',
  'agent',
  'using',
  'and',
  'for',
  'that',
  'this',
  'into',
  'your',
  'over',
  'complete',
  'handbook',
  'playbook',
]);

function normalizeTag(tag: string): string {
  return tag.toLowerCase().trim();
}

function extractTitleKeywords(title: string): Set<string> {
  const tokens = title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4 && !TITLE_STOP_WORDS.has(token));
  return new Set(tokens);
}

function getGuideSortDate(guide: EnrichedGuide): string {
  const maybeDated = guide as EnrichedGuide & { updatedDate?: string };
  return maybeDated.updatedDate ?? guide.updated;
}

export function getRelatedGuides(
  current: EnrichedGuide,
  allGuides: EnrichedGuide[],
  limit = 4,
): EnrichedGuide[] {
  if (limit <= 0) return [];

  const currentTags = new Set(current.tags.map(normalizeTag).filter(Boolean));
  const currentGoals = new Set(current.goals);
  const currentKeywords = extractTitleKeywords(current.title);

  interface ScoredCandidate {
    guide: EnrichedGuide;
    score: number;
    tagMatches: number;
  }

  const scored: ScoredCandidate[] = [];

  for (const candidate of allGuides) {
    if (candidate.id === current.id) continue;

    let tagMatches = 0;
    const seenCandidateTags = new Set<string>();
    for (const rawTag of candidate.tags) {
      const normalized = normalizeTag(rawTag);
      if (!normalized || seenCandidateTags.has(normalized)) continue;
      seenCandidateTags.add(normalized);
      if (currentTags.has(normalized)) {
        tagMatches += 1;
      }
    }

    let sharedGoals = 0;
    for (const goal of candidate.goals) {
      if (currentGoals.has(goal)) {
        sharedGoals += 1;
      }
    }

    let sharedKeywords = 0;
    const candidateKeywords = extractTitleKeywords(candidate.title);
    for (const kw of candidateKeywords) {
      if (currentKeywords.has(kw)) {
        sharedKeywords += 1;
      }
    }

    const sameEcosystemBonus = candidate.ecosystem === current.ecosystem ? 3 : 0;
    const score =
      tagMatches * 5 +
      sameEcosystemBonus +
      sharedGoals * 2 +
      sharedKeywords * 1.5;

    scored.push({
      guide: candidate,
      score,
      tagMatches,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const updatedCmp = b.guide.updated.localeCompare(a.guide.updated);
    if (updatedCmp !== 0) return updatedCmp;
    const dateCmp = getGuideSortDate(b.guide).localeCompare(getGuideSortDate(a.guide));
    if (dateCmp !== 0) return dateCmp;
    return a.guide.title.localeCompare(b.guide.title);
  });

  const hasCrossEcosystemTagMatch = scored.some(
    (entry) => entry.guide.ecosystem !== current.ecosystem && entry.tagMatches > 0,
  );
  const maxSameEcosystem = hasCrossEcosystemTagMatch && limit > 3 ? 3 : limit;

  const selected: EnrichedGuide[] = [];
  const deferred: EnrichedGuide[] = [];
  const ecosystemCounts = new Map<string, number>();

  for (const entry of scored) {
    if (selected.length >= limit) break;
    const eco = entry.guide.ecosystem;
    const currentEcoCount = ecosystemCounts.get(eco) ?? 0;

    if (currentEcoCount >= maxSameEcosystem) {
      deferred.push(entry.guide);
      continue;
    }

    selected.push(entry.guide);
    ecosystemCounts.set(eco, currentEcoCount + 1);
  }

  for (const fallback of deferred) {
    if (selected.length >= limit) break;
    selected.push(fallback);
  }

  return selected;
}

export function buildSocialShareUrls(
  title: string,
  canonicalUrl: string,
): SocialShareUrls {
  const encodedTitle = encodeURIComponent(title);
  const encodedUrl = encodeURIComponent(canonicalUrl);

  return {
    x: `https://x.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    reddit: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`,
    hn: `https://news.ycombinator.com/submitlink?u=${encodedUrl}&t=${encodedTitle}`,
  };
}
