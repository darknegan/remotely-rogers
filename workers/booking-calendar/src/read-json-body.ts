import { HttpError } from './bookingmood-client';
import { readRequestBodyUtf8 } from './webhook-body';

export const API_JSON_BODY_MAX_BYTES = 16_384;

const GENERIC_JSON_ERROR = 'Invalid JSON request body.';

export async function readJsonObjectBody(
  request: Request,
  maxBytes = API_JSON_BODY_MAX_BYTES,
): Promise<Record<string, unknown>> {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, 'Request body is too large.');
    }
  }

  let raw: string;
  try {
    raw = await readRequestBodyUtf8(request, maxBytes);
  } catch (error) {
    if (error instanceof HttpError) {
      if (error.status === 413) {
        throw new HttpError(413, 'Request body is too large.');
      }
      if (error.status === 400) {
        throw new HttpError(400, 'Request body must be valid UTF-8.');
      }
    }
    throw error;
  }

  if (!raw.trim()) {
    throw new HttpError(400, GENERIC_JSON_ERROR);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new HttpError(400, GENERIC_JSON_ERROR);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HttpError(400, GENERIC_JSON_ERROR);
  }

  return parsed as Record<string, unknown>;
}