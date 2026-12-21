import {
  parseGroupBookingStatusRoute,
  workersDevNoindexHeader,
} from './booking-status-route';

export interface SiteWorkerEnv {
  ASSETS: Fetcher;
}

/** Extensionless paths avoid ASSETS `html_handling` redirects from `.html` URLs. */
const CSR_SHELL_PATH = '/index.csr';
const NOT_FOUND_PATH = '/404';

function assetUrl(request: Request, assetPath: string): string {
  return new URL(assetPath, request.url).toString();
}

function withOptionalWorkersDevNoindex(
  response: Response,
  request: Request,
): Response {
  const extra = workersDevNoindexHeader(new URL(request.url).hostname);
  if (!Object.keys(extra).length) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: SiteWorkerEnv): Promise<Response> {
    const route = parseGroupBookingStatusRoute(new URL(request.url).pathname);

    if (route.kind === 'not-status') {
      return env.ASSETS.fetch(request);
    }

    if (route.kind === 'invalid') {
      const notFound = await env.ASSETS.fetch(new Request(assetUrl(request, NOT_FOUND_PATH), request));
      const response = new Response(notFound.body, {
        status: 404,
        statusText: notFound.statusText,
        headers: notFound.headers,
      });
      return withOptionalWorkersDevNoindex(response, request);
    }

    const shell = await env.ASSETS.fetch(new Request(assetUrl(request, CSR_SHELL_PATH), request));
    const headers = new Headers(shell.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    const response = new Response(shell.body, {
      status: 200,
      statusText: shell.statusText,
      headers,
    });
    return withOptionalWorkersDevNoindex(response, request);
  },
} satisfies ExportedHandler<SiteWorkerEnv>;