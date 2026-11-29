/**
 * @codex
 * {
 *   "id": "pithy.codex.llm",
 *   "title": "LLM Integration",
 *   "category": "feature"
 * }
 *
 * Sends prompts to OpenAI for codex generation.
 */
import OpenAI from 'openai';
import { loadEnv } from './env.js';

loadEnv();

const baseURL = process.env.OPENAI_BASE_URL || undefined;
const apiKey = process.env.OPENAI_API_KEY || 'EMPTY';
const model = process.env.CODEX_MODEL || 'gpt-5-mini';

// Optional temperature (omitted by default). We also retry if a model rejects it.
const tempEnv = process.env.CODEX_TEMPERATURE;
const parsedTemp =
  tempEnv !== undefined && tempEnv !== '' ? Number(tempEnv) : undefined;
const temperature = Number.isFinite(parsedTemp) ? parsedTemp : undefined;

const client = new OpenAI({ apiKey, baseURL });

function errStatus(e: unknown): unknown {
  if (e && typeof e === 'object') {
    const obj = e as { status?: unknown; response?: { status?: unknown } };
    return obj.status ?? obj.response?.status;
  }
  return undefined;
}

function errBody(e: unknown): unknown {
  if (e && typeof e === 'object') {
    const obj = e as { response?: { data?: unknown }; message?: unknown };
    return obj.response?.data ?? obj.message ?? String(e);
  }
  return String(e);
}

/**
 * Sends a prompt to the OpenAI API and returns the response text.
 * @codexApi {"parent":"pithy.codex.llm","name":"askLLM","stability":"stable","signature":"(messages: { role: 'system' | 'user'; content: string }[]) => Promise<string>"}
 */
export async function askLLM(
  messages: { role: 'system' | 'user'; content: string }[]
) {
  // Build params and include temperature only if provided
  const params: OpenAI.Chat.Completions.ChatCompletionCreateParams = {
    model,
    messages,
  };
  if (typeof temperature === 'number') params.temperature = temperature;

  try {
    const res = await client.chat.completions.create(params);
    return res.choices[0]?.message?.content ?? '';
  } catch (e: unknown) {
    const status = errStatus(e);
    const body = errBody(e);
    console.error(
      `[codex:llm] request failed (model="${model}", status=${status})`
    );
    console.error(body);

    // Auto-retry if the error complains about temperature
    const bodyText = typeof body === 'string' ? body : JSON.stringify(body);
    if (status === 400 && /temperature/i.test(bodyText)) {
      try {
        delete params.temperature;
        console.warn('[codex:llm] retrying without temperature…');
        const res = await client.chat.completions.create(params);
        return res.choices[0]?.message?.content ?? '';
      } catch (e2: unknown) {
        const s2 = errStatus(e2);
        const b2 = errBody(e2);
        console.error(
          `[codex:llm] retry failed (model="${model}", status=${s2})`
        );
        console.error(b2);
      }
    }

    return '';
  }
}
