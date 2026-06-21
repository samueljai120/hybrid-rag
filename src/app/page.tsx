"use client";

import { useState } from "react";

type RankRow = { id: number; score: number };
type Result = {
  question: string;
  hybrid: boolean;
  vectorSource: "pgvector" | "in-memory" | null;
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

const SAMPLES = [
  "What's the command to deploy to production?",
  "How do I undo a bad release?",
  "What happens if I go over the API rate limit?",
  "How long is customer data kept after I cancel?",
];

function renderAnswer(answer: string) {
  return answer.split(/(\[\d+\])/g).map((part, i) =>
    /^\[\d+\]$/.test(part) ? (
      <sup key={i} className="mx-0.5 rounded bg-[#eef2e9] px-1 text-[0.65em] text-[#5b7a3f]">
        {part.replace(/[[\]]/g, "")}
      </sup>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export default function Home() {
  const [question, setQuestion] = useState("");
  const [doc, setDoc] = useState("");
  const [showDoc, setShowDoc] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(q = question) {
    if (!q.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, doc: doc || null }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Something went wrong.");
      else setResult(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const chunkText = (id: number) => result?.chunks.find((c) => c.id === id)?.text ?? "";

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-8 px-6 py-16">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#8a8276]">
          LeumaStudio · AI Engineering demo
        </p>
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          Hybrid search <span className="gold-mark">RAG.</span>
        </h1>
        <p className="max-w-2xl text-[#5b554d]">
          Two retrievers, one answer. A <span className="text-[#171411]">BM25 keyword</span>{" "}
          search and a <span className="text-[#171411]">vector semantic</span> search run over
          the same docs, get merged with reciprocal-rank fusion, reranked, then answered with
          inline citations. You can watch each stage below.
        </p>
        <p className="pt-1 text-xs text-[#8a8276]">
          <span className="font-medium uppercase tracking-widest text-[#9a8868]">Demonstrates</span>{" "}
          BM25 + pgvector ANN retrieval · reciprocal-rank fusion · Cohere rerank · cited generation
        </p>
      </header>

      <section className="space-y-3">
        <div className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run()}
            placeholder="Ask the docs something…"
            className="flex-1 rounded-lg border border-[#e6e0d6] bg-white px-4 py-3 text-sm outline-none focus:border-[#9a8868]"
          />
          <button
            onClick={() => run()}
            disabled={loading}
            className="rounded-lg bg-[#171411] px-5 py-3 text-sm font-medium text-[#FAF8F3] transition hover:bg-[#2a241e] disabled:opacity-50"
          >
            {loading ? "Retrieving…" : "Ask"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {SAMPLES.map((s) => (
            <button
              key={s}
              onClick={() => {
                setQuestion(s);
                run(s);
              }}
              className="rounded-full border border-[#e6e0d6] px-3 py-1 text-xs text-[#5b554d] transition hover:border-[#9a8868] hover:text-[#171411]"
            >
              {s}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowDoc((s) => !s)}
          className="text-xs text-[#8a8276] underline-offset-2 hover:text-[#3a352e] hover:underline"
        >
          {showDoc ? "Hide" : "Querying a sample handbook —"} paste your own docs instead
        </button>
        {showDoc && (
          <textarea
            value={doc}
            onChange={(e) => setDoc(e.target.value)}
            rows={5}
            placeholder="Paste any text/docs here to query them instead of the sample…"
            className="w-full rounded-lg border border-[#e6e0d6] bg-white p-3 text-xs outline-none focus:border-[#9a8868]"
          />
        )}
      </section>

      {error && (
        <div className="rounded-lg border border-[#e2b4a4] bg-[#faece7] p-4 text-sm text-[#993c1d]">
          {error}
        </div>
      )}

      {result && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-[#eef2e9] px-2 py-1 text-[#5b7a3f]">{result.model}</span>
            {result.hybrid ? (
              <span className="rounded-full bg-[#e6f1fb] px-2 py-1 text-[#185fa5]">
                hybrid: BM25 + vector + rerank
              </span>
            ) : (
              <span className="rounded-full bg-[#faeeda] px-2 py-1 text-[#854f0b]">
                BM25-only (add COHERE_API_KEY for vector + rerank)
              </span>
            )}
            {result.vectorSource === "pgvector" && (
              <span className="rounded-full bg-[#eef2e9] px-2 py-1 font-mono text-[#5b7a3f]">
                vector = Postgres pgvector ANN (HNSW)
              </span>
            )}
            {result.vectorSource === "in-memory" && (
              <span className="rounded-full bg-[#f3eee4] px-2 py-1 font-mono text-[#5b554d]">
                vector = in-memory cosine (your doc)
              </span>
            )}
            {result.trace && (
              <span className="rounded-full bg-[#f3eee4] px-2 py-1 font-mono text-[#5b554d]">
                {result.trace.tokens.toLocaleString()} tok · {result.trace.ms}ms · ~$
                {((result.trace.tokens / 1_000_000) * 0.45).toFixed(5)}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-[#ece6db] bg-white p-5">
            <p className="mb-2 text-xs font-medium uppercase tracking-widest text-[#8a8276]">Answer</p>
            <p className="text-lg leading-relaxed">{renderAnswer(result.answer)}</p>
          </div>

          {/* The machinery: retrievers side by side */}
          <div className="grid gap-4 md:grid-cols-3">
            <RankList title="① BM25 (keyword)" rows={result.bm25} chunkText={chunkText} accent="text-[#854f0b]" />
            <RankList
              title="② Vector (semantic)"
              rows={result.vector}
              chunkText={chunkText}
              accent="text-[#185fa5]"
              empty="needs Cohere key"
            />
            <RankList
              title="③ Fused → reranked"
              rows={result.reranked ?? result.fused}
              chunkText={chunkText}
              accent="text-[#5b7a3f]"
              highlight={result.usedIds}
            />
          </div>

          <details className="rounded-lg border border-[#ece6db] bg-white">
            <summary className="cursor-pointer px-4 py-3 text-sm text-[#5b554d]">
              Chunks fed to the model ({result.usedIds.length}) + citations
            </summary>
            <div className="space-y-2 border-t border-[#ece6db] p-4">
              {result.usedIds.map((id, i) => (
                <p
                  key={id}
                  className={`text-xs ${result.citations.includes(id) ? "text-[#5b7a3f]" : "text-[#5b554d]"}`}
                >
                  <span className="text-[#a59c8d]">[{i + 1}]</span> {chunkText(id)}
                </p>
              ))}
            </div>
          </details>
        </section>
      )}
    </main>
  );
}

function RankList({
  title,
  rows,
  chunkText,
  accent,
  empty,
  highlight,
}: {
  title: string;
  rows: RankRow[] | null;
  chunkText: (id: number) => string;
  accent: string;
  empty?: string;
  highlight?: number[];
}) {
  return (
    <div className="rounded-xl border border-[#ece6db] bg-white p-4">
      <p className={`mb-3 text-xs font-medium uppercase tracking-widest ${accent}`}>{title}</p>
      {!rows ? (
        <p className="text-xs text-[#a59c8d]">{empty ?? "—"}</p>
      ) : (
        <ol className="space-y-2">
          {rows.slice(0, 5).map((r) => (
            <li
              key={r.id}
              className={`rounded border px-2 py-1.5 text-xs ${
                highlight?.includes(r.id)
                  ? "border-[#cdbb8f] bg-[#f3f0e6] text-[#171411]"
                  : "border-[#ece6db] text-[#5b554d]"
              }`}
            >
              <span className="text-[#a59c8d]">#{r.id}</span> {chunkText(r.id).slice(0, 70)}…
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
