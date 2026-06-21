import { NextRequest, NextResponse } from "next/server";
import { ragAnswer } from "@/lib/rag";
import { SAMPLE_DOC } from "@/lib/corpus";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let question: string;
  let doc: string;
  try {
    const body = await req.json();
    question = String(body?.question ?? "").trim();
    const custom = typeof body?.doc === "string" ? body.doc.trim() : "";
    doc = custom || SAMPLE_DOC;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!question) return NextResponse.json({ error: "Enter a question." }, { status: 400 });
  if (question.length > 400) return NextResponse.json({ error: "Question too long." }, { status: 400 });
  if (doc.length > 200_000) return NextResponse.json({ error: "Document too large." }, { status: 413 });

  try {
    const result = await ragAnswer(doc, question);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
