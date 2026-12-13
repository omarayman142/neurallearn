import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const common = new Set('a an and are as at be can could describe do does explain for from how i in is it of on or please show should tell me that the their them there these this to was were what when where which who why will with would you about define give difference between example examples work يعمل ما هو هي في من عن على اشرح يعني ايه إيه'.split(' '));
function words(text) {
  return (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(word => word.length > 1 && !common.has(word))
    .map(word => /^[a-z]{5,}s$/.test(word) ? word.slice(0, -1) : word);
}

export async function openLibrary(directory) {
  const filenames = (await readdir(directory)).filter(name => name.endsWith('.json')).sort();
  const sources = new Map();
  const passages = [];
  const index = new Map();
  for (const name of filenames) {
    const chunks = JSON.parse(await readFile(join(directory, name), 'utf8'));
    if (!Array.isArray(chunks)) throw new Error('Invalid processed JSON: ' + name);
    for (const { content, metadata } of chunks) {
      if (typeof content !== 'string' || !content.trim() || typeof metadata?.source !== 'string') continue;
      const id = passages.length;
      const source = metadata.source;
      passages.push({ content, source, pageStart: metadata.page_start, pageEnd: metadata.page_end });
      sources.set(source, (sources.get(source) || 0) + 1);
      const counts = new Map();
      for (const term of words(content)) counts.set(term, (counts.get(term) || 0) + 1);
      const titleTerms = new Set(words(source));
      for (const term of new Set([...counts.keys(), ...titleTerms])) {
        if (!index.has(term)) index.set(term, []);
        index.get(term).push([id, Math.log1p(counts.get(term) || 0) + (titleTerms.has(term) ? 1.8 : 0)]);
      }
    }
  }
  return {
    sources: [...sources].map(([source, count]) => ({ source, count })),
    search(query, source) {
      const scores = new Map();
      const terms = [...new Set(words(query))];
      for (const term of terms) {
        const matches = index.get(term) || [];
        const weight = Math.log1p(passages.length / (1 + matches.length));
        for (const [id, frequency] of matches) {
          if (source && passages[id].source !== source) continue;
          const score = scores.get(id) || { total: 0, terms: 0 };
          score.total += frequency * weight;
          score.terms++;
          scores.set(id, score);
        }
      }
      return [...scores].sort((a, b) => b[1].terms - a[1].terms || b[1].total - a[1].total)
        .slice(0, 8).map(([id, score]) => ({
          ...passages[id],
          matchedTerms: score.terms,
          queryTerms: terms.length,
        }));
    },
  };
}
