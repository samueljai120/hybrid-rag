/**
 * One-off ingest: chunk the sample handbook, embed each chunk with Cohere
 * (search_document), and upsert into public.rag_chunks under doc_key="handbook".
 *
 * chunk_id == the deterministic chunk() index, so the stored rows line up with
 * the in-memory BM25 retriever for reciprocal-rank fusion at query time.
 *
 * Run (loads secrets from the Keychain vault):
 *   ./scripts/vault-guard.sh pnpm dlx tsx scripts/ingest-handbook.ts
 */
import { createClient } from "@supabase/supabase-js";
import { chunk, SAMPLE_DOC } from "../src/lib/corpus";
import { embed } from "../src/lib/cohere";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY not set (vault-guard).");

const sb = createClient(url, key, { auth: { persistSession: false } });
const HANDBOOK_KEY = "handbook";

async function main() {
  const chunks = chunk(SAMPLE_DOC);
  console.log(`chunked handbook into ${chunks.length} chunks`);

  const vecs = await embed(chunks.map((c) => c.text), "search_document");
  if (!vecs) throw new Error("Cohere embed failed (COHERE_API_KEY?).");
  console.log(`embedded ${vecs.length} chunks @ ${vecs[0]?.length}-d`);

  // Idempotent: clear prior handbook rows, then insert fresh.
  await sb.from("rag_chunks").delete().eq("doc_key", HANDBOOK_KEY);
  const rows = chunks.map((c, i) => ({
    doc_key: HANDBOOK_KEY,
    chunk_id: c.id,
    text: c.text,
    embedding: JSON.stringify(vecs[i]),
  }));
  const { error } = await sb.from("rag_chunks").insert(rows);
  if (error) throw new Error(error.message);
  console.log(`✓ ingested ${rows.length} chunks into rag_chunks (doc_key=${HANDBOOK_KEY})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
