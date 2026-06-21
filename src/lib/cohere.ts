/**
 * Cohere — the dense (vector) half + the reranker. Same provider the reel uses.
 * One key covers embeddings (embed-english-v3) and rerank (rerank-english-v3).
 *
 * If COHERE_API_KEY is absent the functions return null and the pipeline falls
 * back to BM25-only, so the demo still runs (it just isn't "hybrid" yet).
 */

export const cohereReady = () => Boolean(process.env.COHERE_API_KEY);

async function cohere(path: string, body: unknown): Promise<unknown | null> {
  const key = process.env.COHERE_API_KEY;
  if (!key) return null;
  const res = await fetch(`https://api.cohere.com/v2/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Cohere ${path} ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return res.json();
}

export async function embed(
  texts: string[],
  inputType: "search_document" | "search_query",
): Promise<number[][] | null> {
  const data = (await cohere("embed", {
    model: "embed-english-v3.0",
    texts,
    input_type: inputType,
    embedding_types: ["float"],
  })) as { embeddings?: { float?: number[][] } } | null;
  return data?.embeddings?.float ?? null;
}

export function cosineSim(a: number[], b: number[]): number {
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

export type RerankResult = { index: number; relevance_score: number };

export async function rerank(
  query: string,
  documents: string[],
  topN: number,
): Promise<RerankResult[] | null> {
  const data = (await cohere("rerank", {
    model: "rerank-english-v3.0",
    query,
    documents,
    top_n: topN,
  })) as { results?: RerankResult[] } | null;
  return data?.results ?? null;
}
