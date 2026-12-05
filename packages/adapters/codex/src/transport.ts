import http from 'node:http';

/* Engine transport and fast stdin reader (same behaviour as @agent-city/adapter-cursor). */

type PostOpts = { base: string; connectTimeoutMs: number; totalTimeoutMs: number };

/** POSTs JSON to the engine; aborts fast if the TCP connection is not established in time. */
/** Error from postJson; `connected` tells whether the TCP connection to the engine was established. */
export class PostError extends Error {
  constructor(message: string, readonly connected: boolean) {
    super(message);
  }
}

export function postJson(path: string, body: unknown, o: PostOpts): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let connected = false;
    const data = JSON.stringify(body);
    const req = http.request(
      new URL(path, o.base),
      { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          clearTimeout(total);
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            resolve(undefined);
          }
        });
        res.on('error', (e) => reject(new PostError(e.message, true)));
      },
    );
    const connect = setTimeout(() => req.destroy(new Error('connect timeout')), o.connectTimeoutMs);
    const total = setTimeout(() => req.destroy(new Error('timeout')), o.totalTimeoutMs);
    req.on('socket', (s) => {
      const onConnect = (): void => {
        connected = true;
        clearTimeout(connect);
      };
      if (!s.connecting) onConnect();
      else s.once('connect', onConnect);
    });
    req.on('error', (e) => {
      clearTimeout(connect);
      clearTimeout(total);
      reject(new PostError(e.message, connected));
    });
    req.end(data);
  });
}

export type ReadableLike = NodeJS.ReadableStream & { isTTY?: boolean };

/**
 * Reads hook stdin. Resolves as soon as the stream ends OR the accumulated text is valid JSON,
 * with an absolute cap of maxMs; resolves '' if no data at all arrives within idleMs.
 */
export function readStdin(stream: ReadableLike = process.stdin, maxMs = 1000, idleMs = 200): Promise<string> {
  return new Promise((resolve) => {
    if (stream.isTTY) return resolve('');
    let text = '';
    let gotData = false;
    let done = false;
    const onData = (c: Buffer | string): void => {
      gotData = true;
      text += typeof c === 'string' ? c : c.toString('utf8');
      try {
        JSON.parse(text);
        finish(text);
      } catch {
        /* keep reading */
      }
    };
    const finish = (v: string): void => {
      if (done) return;
      done = true;
      clearTimeout(cap);
      clearTimeout(idle);
      stream.removeListener('data', onData);
      stream.pause();
      resolve(v);
    };
    const cap = setTimeout(() => finish(text), maxMs);
    const idle = setTimeout(() => {
      if (!gotData) finish('');
    }, idleMs);
    stream.on('data', onData);
    stream.on('end', () => finish(text));
    stream.on('error', () => finish(''));
  });
}
