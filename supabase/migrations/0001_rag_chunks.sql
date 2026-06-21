-- Persistent vector store for the hybrid-RAG sample handbook (Cohere 1024-d).
-- The "vector (semantic)" retriever queries this via pgvector ANN instead of an
-- in-memory cosine loop. chunk_id matches the deterministic chunk() index so it
-- lines up with the BM25 retriever for reciprocal-rank fusion.
create extension if not exists vector;

create table if not exists public.rag_chunks (
  id         bigint generated always as identity primary key,
  doc_key    text not null,
  chunk_id   int  not null,
  text       text not null,
  embedding  vector(1024) not null,
  created_at timestamptz not null default now(),
  unique (doc_key, chunk_id)
);

create index if not exists rag_chunks_embedding_idx
  on public.rag_chunks using hnsw (embedding vector_cosine_ops);

alter table public.rag_chunks enable row level security; -- server-only (service role)

create or replace function public.match_rag_chunks(
  query_embedding vector(1024),
  doc text,
  match_count int default 8
)
returns table (chunk_id int, text text, similarity float)
language sql stable
as $$
  select c.chunk_id, c.text, 1 - (c.embedding <=> query_embedding) as similarity
  from public.rag_chunks c
  where c.doc_key = doc
  order by c.embedding <=> query_embedding
  limit match_count;
$$;
