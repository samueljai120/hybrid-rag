import { BM25, reciprocalRankFusion, type Scored } from "./bm25";
import { chunk, SAMPLE_DOC } from "./corpus";
import { cohereReady, embed, cosineSim, rerank } from "./cohere";
import { chat } from "./llm";
import {
  admin,
  vectorStoreConfigured,
  HANDBOOK_KEY,
  toVectorLiteral,
  type RagMatch,
} from "./supabase";

/**
 * Hybrid Search RAG pipeline:
 *   chunk → [BM25 keyword]  +  [vector semantic]  → reciprocal-rank fusion
 *         → Cohere rerank → cited generation.
 *
 * Every stage's output is returned so the UI can show the machinery — the
 * keyword hits, the vector hits, and how fusion + rerank reorder them.
 */

export type RankRow = { id: number; score: number };
export type VectorSource = "pgvector" | "in-memory";
export type RagResult = {
  question: string;
  hybrid: boolean; // vector + rerank actually ran (Cohere key present)
  vectorSource: VectorSource | null; // where the semantic retrieval ran
  chunks: { id: number; text: string }[];
  bm25: RankRow[];
  vector: RankRow[] | null;
  fused: RankRow[];
  reranked: RankRow[] | null;
  usedIds: number[];
  answer: string;
  citations: number[];
  model: string;
  trace: { tokens: number; ms: number };
};

function topVector(queryVec: number[], docVecs: number[][], k: number): Scored[] {
  return docVecs
    .map((v, index) => ({ index, score: cosineSim(queryVec, v) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export async function ragAnswer(text: string, question: string): Promise<RagResult> {
  const t0 = Date.now();
  const chunks = chunk(text);
  const texts = chunks.map((c) => c.text);

  // 1) BM25 keyword retriever
  const bm25 = new BM25(texts).search(question, 8);

  // 2) Vector retriever (Cohere embeddings), if configured.
  //    Sample handbook -> real pgvector ANN over the pre-ingested store.
  //    Pasted custom docs -> in-memory cosine (can't pre-index arbitrary input).
  let vector: Scored[] | null = null;
  let vectorSource: VectorSource | null = null;
  const hybrid = cohereReady();
  if (hybrid) {
    const sb = text === SAMPLE_DOC && vectorStoreConfigured ? admin() : null;
    if (sb) {
      const qVecs = await embed([question], "search_query");
      if (qVecs?.[0]) {
        const { data, error } = await sb.rpc("match_rag_chunks", {
          query_embedding: toVectorLiteral(qVecs[0]),
          doc: HANDBOOK_KEY,
          match_count: 8,
        });
        if (!error && data) {
          vector = (data as RagMatch[]).map((m) => ({ index: m.chunk_id, score: m.similarity }));
          vectorSource = "pgvector";
        }
      }
    }
    if (!vector) {
      const [docVecs, qVecs] = await Promise.all([
        embed(texts, "search_document"),
        embed([question], "search_query"),
      ]);
      if (docVecs && qVecs?.[0]) {
        vector = topVector(qVecs[0], docVecs, 8);
        vectorSource = "in-memory";
      }
    }
  }

  // 3) Reciprocal rank fusion of whatever retrievers we have
  const fused = reciprocalRankFusion(vector ? [bm25, vector] : [bm25]);

  // 4) Rerank the fused candidates with Cohere (else keep fused order)
  const candidateIds = fused.slice(0, 10).map((f) => f.index);
  let reranked: Scored[] | null = null;
  if (hybrid && candidateIds.length) {
    const rr = await rerank(question, candidateIds.map((i) => texts[i]), Math.min(4, candidateIds.length));
    if (rr) reranked = rr.map((r) => ({ index: candidateIds[r.index], score: r.relevance_score }));
  }

  const usedIds = (reranked ?? fused).slice(0, 4).map((r) => r.index);

  // 5) Cited generation — number the used chunks, ask the model to cite [n]
  const numbered = usedIds.map((id, i) => `[${i + 1}] ${texts[id]}`).join("\n\n");
  const gen = await chat(
    [
      {
        role: "system",
        content:
          "Answer the question using ONLY the numbered context. Cite the sources inline like " +
          "[1], [2] after each claim. If the context doesn't answer it, say so. Be concise.",
      },
      { role: "user", content: `Context:\n${numbered}\n\nQuestion: ${question}` },
    ],
    { temperature: 0 },
  );

  // Map cited [n] back to chunk ids
  const citedNums = new Set<number>();
  for (const m of gen.content.matchAll(/\[(\d+)\]/g)) citedNums.add(Number(m[1]));
  const citations = [...citedNums].map((n) => usedIds[n - 1]).filter((v) => v !== undefined);

  const asRows = (s: Scored[] | null): RankRow[] | null =>
    s ? s.map((x) => ({ id: x.index, score: x.score })) : null;

  return {
    question,
    hybrid: Boolean(vector),
    vectorSource,
    chunks,
    bm25: asRows(bm25)!,
    vector: asRows(vector),
    fused: asRows(fused)!.slice(0, 8),
    reranked: asRows(reranked),
    usedIds,
    answer: gen.content,
    citations,
    model: gen.model,
    trace: { tokens: gen.tokens ?? 0, ms: Date.now() - t0 },
  };
}
