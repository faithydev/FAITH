/**
 * The two places FAITH asks Claude something outside the AI workspace: the support chat's first
 * answers, and reading documents sent for verification. Both are optional. Without
 * ANTHROPIC_API_KEY, or when a call fails, they return null and the caller carries on without
 * them (the support chat answers from its own help topics; a reviewer reads the documents).
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { env } from '../core/env';
import { logger } from '../core/logger';

let client: Anthropic | null = null;
export const claudeReady = () => !!env.ANTHROPIC_API_KEY;
const api = () => (client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }));

function logFailure(what: string, err: unknown) {
  if (err instanceof Anthropic.RateLimitError) logger.warn({ what }, 'Claude rate limited');
  else if (err instanceof Anthropic.APIError) logger.warn({ what, status: err.status }, 'Claude call failed');
  else logger.warn({ what, err: (err as Error).message }, 'Claude call failed');
}

/** One short chat reply, or null. Low effort: these are quick help answers, not research. */
export async function chatReply(system: string, messages: Anthropic.Beta.Messages.BetaMessageParam[]): Promise<string | null> {
  if (!claudeReady() || messages.length === 0) return null;
  try {
    const r = await api().beta.messages.create({
      model: env.AI_MODEL,
      max_tokens: 4000,
      output_config: { effort: 'low' },
      // A safety decline is retried on a suitable model inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages,
    });
    if (r.stop_reason === 'refusal') return null;
    const text = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
    return text || null;
  } catch (err) {
    logFailure('support chat', err);
    return null;
  }
}

/** What Claude reads from the documents. A human reviewer decides; this only points at problems. */
export const DocumentReview = z.object({
  readable: z.boolean(),
  documentTypes: z.array(z.string()),
  fullName: z.string().nullable(),
  documentNumber: z.string().nullable(),
  birthDate: z.string().nullable(),
  expiryDate: z.string().nullable(),
  organizationName: z.string().nullable(),
  registrationNumber: z.string().nullable(),
  matchesDetails: z.enum(['yes', 'partly', 'no', 'unknown']),
  signsOfEditing: z.boolean(),
  concerns: z.array(z.string()),
});
export type DocumentReview = z.infer<typeof DocumentReview>;

export type ReviewFile = { mime: string; data: Buffer; kind: string };

const REVIEW_SYSTEM = `You help FAITH's staff check documents that people and organizations send to verify their accounts.
Read every document. Extract what is printed on it. Compare it with the details the sender typed.
Report problems plainly: values that differ, an expired document, a document that cannot be read,
a document of the wrong kind, and visible signs of digital editing (mismatched fonts, pasted areas,
inconsistent backgrounds). Never guess a value you cannot read: use null. You do not approve or
reject anything; a person makes the decision with your notes. Write concerns in short English sentences.`;

/** Reads ID cards, passports and certificates. Images and PDFs only; selfies are left to people. */
export async function reviewDocuments(files: ReviewFile[], details: Record<string, unknown>, context: string): Promise<DocumentReview | null> {
  if (!claudeReady() || files.length === 0) return null;
  const blocks: Anthropic.Beta.Messages.BetaContentBlockParam[] = files.map((f) =>
    f.mime === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data.toString('base64') } }
      : { type: 'image', source: { type: 'base64', media_type: f.mime as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif', data: f.data.toString('base64') } },
  );
  blocks.push({
    type: 'text',
    text: `${context}\nDocument kinds, in order: ${files.map((f) => f.kind).join(', ')}.\nDetails the sender typed:\n${JSON.stringify(details, null, 2)}`,
  });
  try {
    const r = await api().beta.messages.parse({
      model: env.AI_MODEL,
      max_tokens: 16000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(DocumentReview) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: REVIEW_SYSTEM,
      messages: [{ role: 'user', content: blocks }],
    });
    if (r.stop_reason === 'refusal') return null;
    const parsed = DocumentReview.safeParse(r.parsed_output);
    return parsed.success ? parsed.data : null;
  } catch (err) {
    logFailure('document review', err);
    return null;
  }
}
