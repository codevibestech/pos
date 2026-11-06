import { createServer, request } from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';

/** Frontend network fault injection; the existing API app is never wrapped or patched. */
export async function startTestProxy() {
  const rotations = new Map();
  let holdNext = false;
  let held = null;
  const server = createServer(async (req, res) => {
    const json = value => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.url === '/__test/reset-rotations') { rotations.clear(); res.writeHead(204); res.end(); return; }
    if (req.url === '/__test/rotations') { json({ calls: [...rotations.values()].reduce((sum, count) => sum + count, 0), unique: rotations.size }); return; }
    if (req.url === '/__test/hold-rotation') { holdNext = true; held = null; res.writeHead(204); res.end(); return; }
    if (req.url === '/__test/rotation-held') { json({ ready: held !== null }); return; }
    if (req.url === '/__test/take-held-rotation') { const value = held; held = null; json(value); return; }
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      let hold = false;
      if (req.url === '/auth/refresh') {
        const value = JSON.parse(body.toString());
        const digest = createHash('sha256').update(value.refreshToken).digest('hex');
        rotations.set(digest, (rotations.get(digest) ?? 0) + 1);
        hold = holdNext; holdNext = false;
      }
      const upstream = request({ host: '127.0.0.1', port: 3105, path: req.url, method: req.method, headers: { ...req.headers, host: '127.0.0.1:3105' } }, response => {
        if (hold && response.statusCode === 200) {
          const parts = [];
          response.on('data', chunk => parts.push(chunk));
          response.on('end', () => { held = JSON.parse(Buffer.concat(parts).toString()); });
        } else {
          res.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(res);
        }
      });
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
      upstream.end(body);
    } catch { if (!res.headersSent) res.writeHead(502); res.end(); }
  });
  server.listen(3107, '127.0.0.1');
  await once(server, 'listening');
  return server;
}
