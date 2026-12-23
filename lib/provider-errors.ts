export type ProviderErrorCode =
  | 'INVALID_KEY'
  | 'FORBIDDEN'
  | 'MODEL_NOT_FOUND'
  | 'RATE_LIMIT'
  | 'BLOCKED'
  | 'NETWORK'
  | 'UPSTREAM'
  | 'BAD_REQUEST';

/** Details that Google sends with a 429 error (quota failure and retry delay). */
export interface RateLimitInfo {
  retryDelay?: string;
  quotaId?: string;
  quotaValue?: string;
  quotaMetric?: string;
}

export class ProviderError extends Error {
  code: ProviderErrorCode;
  status?: number;
  /** The raw message from the provider, kept for diagnostics and the Usage panel. */
  upstream?: string;
  /** Parsed 429 details from the provider, when present. */
  info?: RateLimitInfo;

  constructor(code: ProviderErrorCode, message: string, status?: number, upstream?: string, info?: RateLimitInfo) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
    this.upstream = upstream;
    this.info = info;
  }
}

/** Reads quota and retry details out of the `details` array of a Google API error body. */
export function parseRateLimitInfo(details: unknown): RateLimitInfo {
  const info: RateLimitInfo = {};
  if (!Array.isArray(details)) return info;
  for (const item of details) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, unknown>;
    const type = typeof d['@type'] === 'string' ? (d['@type'] as string) : '';
    if (type.includes('RetryInfo') && typeof d.retryDelay === 'string') {
      info.retryDelay = d.retryDelay;
    }
    if (type.includes('QuotaFailure') && Array.isArray(d.violations)) {
      const v = d.violations[0] as Record<string, unknown> | undefined;
      if (v) {
        if (typeof v.quotaId === 'string') info.quotaId = v.quotaId;
        if (typeof v.quotaValue === 'string') info.quotaValue = v.quotaValue;
        if (typeof v.quotaMetric === 'string') info.quotaMetric = v.quotaMetric;
      }
    }
  }
  return info;
}

export function friendlyMessage(code: ProviderErrorCode, raw: string): string {
  switch (code) {
    case 'INVALID_KEY':
      return 'This API key is not valid. Check the key in your .env file, or paste a new key in Settings.';
    case 'FORBIDDEN':
      return 'This API key does not have permission for this request. Check that the key is active in Google AI Studio and that the Generative Language API is enabled.';
    case 'MODEL_NOT_FOUND': {
      const base = 'This model is not available to your key. Pick another model from the list.';
      const hint = raw && raw.toLowerCase().includes('model') ? ` Google says: ${raw.split(' Please update')[0].slice(0, 180)}` : '';
      return `${base}${hint}`;
    }
    case 'RATE_LIMIT':
      return 'The API rate limit or quota was reached. Wait a moment and try again. The details from Google are in the Usage panel.';
    case 'BLOCKED':
      return 'The model blocked this request. Try rephrasing your message.';
    case 'NETWORK':
      return 'Could not reach the Gemini API. Check your internet connection and try again.';
    case 'UPSTREAM':
      return 'The model service is busy right now. Try again in a moment.';
    case 'BAD_REQUEST':
    default:
      return raw ? `The request could not be completed: ${raw}` : 'The request could not be completed.';
  }
}

export function errorToPayload(err: unknown): { code: ProviderErrorCode; message: string } {
  if (err instanceof ProviderError) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof Error) {
    return { code: 'UPSTREAM', message: err.message || 'Something went wrong.' };
  }
  return { code: 'UPSTREAM', message: 'Something went wrong.' };
}
