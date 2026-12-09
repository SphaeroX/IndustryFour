import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A stand-in for a model provider in tests (Task_09): a local HTTP server on a
 * free port of 127.0.0.1 that records every request and answers with whatever
 * the test scripted. No test ever talks to a real provider.
 */
export interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: unknown;
  rawBody: string;
}

export interface FakeReply {
  status?: number;
  headers?: Record<string, string>;
  /** JSON body; a string is sent as it is (for broken answers). */
  body?: unknown;
  /** Wait this long before answering (for timeouts); the request may be aborted meanwhile. */
  delayMs?: number;
}

export interface FakeServer {
  url: string;
  requests: RecordedRequest[];
  /** Replies in order; when empty, `fallback` answers. */
  replies: FakeReply[];
  fallback: FakeReply;
  close(): Promise<void>;
}

export async function startFakeServer(fallback: FakeReply = { status: 500 }): Promise<FakeServer> {
  const requests: RecordedRequest[] = [];
  const replies: FakeReply[] = [];
  const open = new Set<ServerResponse>();
  const server = createServer((request, response) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => (raw += chunk));
    request.on('end', () => {
      let body: unknown;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      requests.push({
        method: request.method ?? '',
        path: request.url ?? '',
        headers: request.headers,
        body,
        rawBody: raw,
      });
      const reply = replies.shift() ?? fake.fallback;
      open.add(response);
      const send = () => {
        open.delete(response);
        if (response.destroyed) return;
        const text = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {});
        response.writeHead(reply.status ?? 200, {
          'content-type': 'application/json',
          ...reply.headers,
        });
        response.end(text);
      };
      if (reply.delayMs) setTimeout(send, reply.delayMs);
      else send();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const fake: FakeServer = {
    url: `http://127.0.0.1:${port}`,
    requests,
    replies,
    fallback,
    close: () =>
      new Promise((resolve) => {
        for (const response of open) response.destroy();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return fake;
}
