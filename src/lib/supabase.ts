/**
 * Server-only Supabase admin client for the persistent RAG vector store.
 *
 * The sample handbook is pre-embedded into public.rag_chunks (one row per chunk,
 * Cohere 1024-d). The "vector (semantic)" retriever then runs a real pgvector
 * ANN query (match_rag_chunks) instead of an in-memory cosine loop. Pasted
 * custom docs can't be pre-indexed, so those still embed + match in-process.
 *
 * Env: SUPABASE_URL + SUPABASE_SECRET_KEY (Keychain vault in dev via
 * scripts/vault-guard.sh; Vercel project env vars in prod).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const HANDBOOK_KEY = "handbook";

export const vectorStoreConfigured = Boolean(
  process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY,
);

let _admin: SupabaseClient | null = null;

export function admin(): SupabaseClient | null {
  if (!vectorStoreConfigured) return null;
  if (_admin) return _admin;
  _admin = createClient(
    process.env.SUPABASE_URL as string,
    process.env.SUPABASE_SECRET_KEY as string,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return _admin;
}

export type RagMatch = { chunk_id: number; text: string; similarity: number };

// pgvector over PostgREST wants the vector as a bracketed string literal.
export const toVectorLiteral = (v: number[]) => JSON.stringify(v);
