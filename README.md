# Hybrid Search RAG

Two retrievers — BM25 keyword + pgvector semantic — fused with reciprocal-rank fusion, Cohere-reranked, and answered with inline citations.

**Live demo:** https://hybrid-rag-woad.vercel.app
**Part of:** [LeumaStudio.com](https://leumastudio.com) portfolio

---

## Why this exists

Single-retriever RAG quietly drops answers. A pure vector store blurs exact tokens — command names, rate limits, IDs — and a pure keyword index misses paraphrase. This demo runs both retrievers, fuses their rankings, reranks the survivors, and only then asks an LLM to answer with citations that are verified back to real chunk IDs. Every stage's output is returned to the UI so you can watch the machinery reorder candidates, not just read the final answer.

The sample handbook (`src/lib/corpus.ts`) is deliberately written so some answers hinge on exact tokens (BM25 wins) and others on intent (the vector side wins) — making the value of fusion visible rather than asserted.

| Concern | How it's handled | Where |
|---------|------------------|-------|
| Hybrid retrieval | Okapi BM25 (tunable k1/b) keyword search run alongside Cohere dense embeddings | [`src/lib/bm25.ts`](src/lib/bm25.ts), [`src/lib/cohere.ts`](src/lib/cohere.ts), [`src/lib/rag.ts`](src/lib/rag.ts) |
| Reciprocal-rank fusion | Rank-based merge (`1/(k+rank)`, k=60) so keyword and vector scores don't need a shared scale | `reciprocalRankFusion` in [`src/lib/bm25.ts`](src/lib/bm25.ts) |
| Cohere rerank | `rerank-english-v3.0` reorders the top fused candidates down to the final 4 | `rerank` in [`src/lib/cohere.ts`](src/lib/cohere.ts), step 4 of [`src/lib/rag.ts`](src/lib/rag.ts) |
| Real pgvector ANN | Sample handbook is pre-embedded into `rag_chunks` (Cohere 1024-d, HNSW cosine) and queried via the `match_rag_chunks` RPC. Pasted custom docs can't be pre-indexed, so they fall back to in-memory cosine | [`supabase/migrations/0001_rag_chunks.sql`](supabase/migrations/0001_rag_chunks.sql), [`src/lib/supabase.ts`](src/lib/supabase.ts), [`scripts/ingest-handbook.ts`](scripts/ingest-handbook.ts) |
| Cited generation | Used chunks are numbered `[n]`; the model is told to cite inline, and cited `[n]` are parsed and mapped back to chunk IDs — uncited or out-of-range numbers are dropped | step 5 of [`src/lib/rag.ts`](src/lib/rag.ts) |
| Graceful degradation | No `COHERE_API_KEY` → the vector + rerank halves return `null` and the pipeline runs BM25-only instead of failing | [`src/lib/cohere.ts`](src/lib/cohere.ts), [`src/lib/rag.ts`](src/lib/rag.ts) |

## Architecture

```
                 ┌──────────────────────┐
   document  →   │  chunk()             │   blank-line / sentence split, ≤320 chars
                 └──────────┬───────────┘
                            │  chunk_id is deterministic →
                            │  the BM25 index and the pre-ingested
                            │  pgvector rows line up for fusion
              ┌─────────────┴─────────────┐
              ▼                            ▼
      ┌───────────────┐          ┌──────────────────────┐
      │ BM25 keyword  │          │ vector semantic       │
      │ (in-memory)   │          │ pgvector ANN (sample) │
      │               │          │ in-memory cosine      │
      │               │          │   (pasted docs)       │
      └───────┬───────┘          └──────────┬───────────┘
              └─────────────┬───────────────┘
                            ▼
                  ┌───────────────────┐
                  │ reciprocal-rank   │   merge ranked lists, no shared scale
                  │ fusion (RRF)      │
                  └─────────┬─────────┘
                            ▼
                  ┌───────────────────┐
                  │ Cohere rerank     │   top fused → final 4
                  └─────────┬─────────┘
                            ▼
                  ┌───────────────────┐
                  │ cited generation  │   model cites [n]; citations
                  │ (OpenRouter LLM)  │   verified back to chunk IDs
                  └───────────────────┘
```

Without a Cohere key the vector and rerank stages are skipped: RRF degenerates to passing the single BM25 list through, and the LLM answers from those candidates.

## Run locally

```bash
pnpm install
cp .env.example .env.local      # add OPENROUTER_API_KEY (required)
pnpm dev
```

- **`OPENROUTER_API_KEY`** is required — it drives cited generation. With only this set, the app runs **BM25-only**.
- **`COHERE_API_KEY`** enables the *vector half*: dense embeddings (`embed-english-v3.0`) + rerank (`rerank-english-v3.0`). Add it to make retrieval actually hybrid.
- **`SUPABASE_URL` + `SUPABASE_SECRET_KEY`** enable the **real pgvector path** for the sample handbook. Apply `supabase/migrations/0001_rag_chunks.sql`, then ingest:

  ```bash
  pnpm dlx tsx scripts/ingest-handbook.ts
  ```

  Without Supabase configured, the vector half still works via in-memory cosine — you just don't get the real ANN query over `rag_chunks`.

> Note: `pnpm dev/build/start` wrap Next.js in `scripts/vault-guard.sh`, which loads secrets from a local Keychain vault in this author's setup. `.env.local` works the same — the secrets just need to be present in the environment.

## Tech

- **Next.js 16** (App Router) + **React 19**, route handler at `src/app/api/ask/route.ts` (Node runtime)
- **TypeScript** throughout
- **Cohere** — `embed-english-v3.0` (1024-d) embeddings + `rerank-english-v3.0`
- **Supabase Postgres + pgvector** — HNSW cosine index, `match_rag_chunks` SQL RPC
- **OpenRouter** — generation with a fast model first and free fallbacks
- **Tailwind CSS v4**
