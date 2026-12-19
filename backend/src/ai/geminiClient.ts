import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function stripMarkdownFences(raw: string): string {
  const withoutFences = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (withoutFences.startsWith('{') && withoutFences.endsWith('}')) {
    return withoutFences;
  }

  // Extract outermost JSON object if Gemini wrapped response with prose
  const firstBrace = withoutFences.indexOf('{');
  const lastBrace = withoutFences.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return withoutFences.slice(firstBrace, lastBrace + 1);
  }
  return withoutFences;
}

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown AI error');
  if (!raw) return 'AI playlist generation failed due to an unknown error.';

  // Extract nested Google API JSON error message if present
  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart >= 0) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { message?: string; status?: string; code?: number };
      };
      if (parsed.error?.message) {
        if (parsed.error.code === 429 || parsed.error.status === 'RESOURCE_EXHAUSTED') {
          return 'Gemini API quota reached. Please wait a moment and try again.';
        }
        if (parsed.error.code === 401 || parsed.error.code === 403) {
          return 'Gemini API key is missing permissions or invalid.';
        }
        return `Gemini AI error: ${parsed.error.message}`;
      }
    }
  } catch {
    // Fall back to pattern matching on string
  }

  const lower = raw.toLowerCase();
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
    return 'Gemini API rate limit reached. Please retry in a few seconds.';
  }
  if (lower.includes('api key') || lower.includes('api_key') || lower.includes('401')) {
    return 'Gemini API key is invalid or not configured.';
  }
  if (lower.includes('not found') || lower.includes('404')) {
    return `Selected Gemini model (${GEMINI_MODEL}) is currently unavailable: ${raw}`;
  }
  return raw;
}

export async function generateGeminiJson<T>(params: {
  systemInstruction: string;
  userPrompt: string;
}): Promise<T> {
  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the backend');
  }

  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });

  let rawText = '';
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: params.userPrompt,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
      },
    });
    rawText = response.text?.trim() ?? '';
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }

  if (!rawText) {
    throw new Error('Gemini returned an empty response. Please refine your prompt and try again.');
  }

  const cleaned = stripMarkdownFences(rawText);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error('Gemini returned an unexpected non-JSON format. Please try again.');
  }
}
