/**
 * Sample "internal docs" corpus + chunking. A visitor can also paste their own
 * text — chunk() handles arbitrary input.
 *
 * The sample is written so hybrid search visibly beats either half alone: some
 * answers hinge on exact tokens (commands, limits — BM25 wins), others on
 * paraphrase (intent — the vector retriever wins).
 */

export const SAMPLE_DOC = `
# Northwind Platform — Engineering Handbook

## Deployments
Production deploys run with the command \`nw deploy --prod\`. Every deploy must pass CI and a
green smoke test. Rollbacks are instant: \`nw rollback <deploy-id>\` promotes the previous build.
Never deploy on Fridays after 3pm without sign-off from an on-call engineer.

## Rate limits
The public API is rate limited to 1000 requests per minute per API key. Bursts up to 1200 are
tolerated for 10 seconds. Exceeding the limit returns HTTP 429 with a Retry-After header.
Enterprise keys can request a raised ceiling through support.

## Authentication
API keys are passed in the \`Authorization: Bearer\` header. Keys are scoped to a project and
can be rotated from the dashboard. Service-role keys bypass row-level security and must never be
shipped to the browser. JWTs are verified against the project JWKS endpoint.

## Support SLA
Priority-1 incidents (full outage) have a 1 hour response target. Priority-2 (degraded service)
is 4 hours. General questions are answered within one business day. Escalate P1s in the
#incidents channel and page the on-call engineer.

## Data retention
Customer data is retained for 90 days after account closure, then permanently deleted. Audit
logs are kept for 1 year. Backups run nightly and are stored encrypted in a separate region.

## Billing
Plans are billed monthly in arrears. Usage overages are charged at $0.002 per extra request.
Annual plans receive two months free. Refunds are issued within 14 days of a charge on request.
`.trim();

export type Chunk = { id: number; text: string };

/** Split text into overlapping-ish chunks on blank lines / sentences, capped in size. */
export function chunk(text: string, maxChars = 320): Chunk[] {
  const blocks = text
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const block of blocks) {
    if (block.length <= maxChars) {
      chunks.push(block);
      continue;
    }
    // split long blocks on sentence boundaries
    const sentences = block.match(/[^.!?]+[.!?]+|\S+$/g) ?? [block];
    let cur = "";
    for (const s of sentences) {
      if ((cur + s).length > maxChars && cur) {
        chunks.push(cur.trim());
        cur = "";
      }
      cur += s;
    }
    if (cur.trim()) chunks.push(cur.trim());
  }
  return chunks.map((text, id) => ({ id, text }));
}
