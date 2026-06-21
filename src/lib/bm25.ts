/**
 * BM25 keyword retriever — the lexical half of hybrid search.
 *
 * Real Okapi BM25 (k1/b tunable). This catches exact terms, IDs, and rare
 * tokens that dense embeddings often blur — which is exactly why you run it
 * alongside a vector retriever and fuse the rankings.
 */

const STOP = new Set(
  "a an the of to in is are and or for on with as at by be this that it from your you we our".split(" "),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export type Scored = { index: number; score: number };

export class BM25 {
  private docs: string[][] = [];
  private df = new Map<string, number>();
  private avgdl = 0;
  constructor(
    private corpus: string[],
    private k1 = 1.5,
    private b = 0.75,
  ) {
    this.docs = corpus.map(tokenize);
    let total = 0;
    for (const doc of this.docs) {
      total += doc.length;
      for (const term of new Set(doc)) this.df.set(term, (this.df.get(term) ?? 0) + 1);
    }
    this.avgdl = total / Math.max(1, this.docs.length);
  }

  private idf(term: string): number {
    const n = this.docs.length;
    const df = this.df.get(term) ?? 0;
    // BM25 idf with +1 to stay positive
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  search(query: string, topK = 8): Scored[] {
    const qTerms = tokenize(query);
    const scores: Scored[] = this.docs.map((doc, index) => {
      const dl = doc.length;
      const tf = new Map<string, number>();
      for (const t of doc) tf.set(t, (tf.get(t) ?? 0) + 1);
      let score = 0;
      for (const term of qTerms) {
        const f = tf.get(term);
        if (!f) continue;
        const denom = f + this.k1 * (1 - this.b + (this.b * dl) / this.avgdl);
        score += this.idf(term) * ((f * (this.k1 + 1)) / denom);
      }
      return { index, score };
    });
    return scores
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}

/**
 * Reciprocal Rank Fusion — merges several ranked lists into one without needing
 * the scores to be on the same scale. rank-based, robust, the standard way to
 * combine a keyword list and a vector list.
 */
export function reciprocalRankFusion(lists: Scored[][], k = 60): Scored[] {
  const fused = new Map<number, number>();
  for (const list of lists) {
    list.forEach((item, rank) => {
      fused.set(item.index, (fused.get(item.index) ?? 0) + 1 / (k + rank + 1));
    });
  }
  return [...fused.entries()]
    .map(([index, score]) => ({ index, score }))
    .sort((a, b) => b.score - a.score);
}
