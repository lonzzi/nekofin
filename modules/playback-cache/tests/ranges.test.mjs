// Run with bun run test:playback-cache [swift|kotlin].
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

const block = 1024 * 1024;
const size = 96 * block + 373;

async function setup(t, mode = 'valid', connections = 4, slots = 64, totalBytes = size) {
  let active = 0;
  const stats = { ranges: [], peak: 0 };
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const server = createServer(async (req, res) => {
    const [first, last] = req.headers.range.slice(6).split('-').map(Number);
    if (mode === 'ignore') return res.writeHead(200).end('not a range');
    if (last > 0) {
      stats.ranges.push(first / block);
      stats.peak = Math.max(stats.peak, ++active);
      // Measure outstanding requests before sending headers. A server-side close
      // event may arrive after the client has already started its next request.
      if (stats.ranges.length <= connections) {
        for (let i = 0; i < 100 && stats.ranges.length < connections; i++) await wait(5);
      }
      await wait(first ? 10 : 60);
      if (mode === 'gap' && first === block) await blocked;
      active--;
      if (mode === 'retry' && first === 0 && stats.ranges.filter((block) => !block).length === 1)
        return res.writeHead(503).end();
    }
    const tag = mode === 'changed' && last ? '"v2"' : '"v1"';
    const offset = mode === 'invalid' ? first + 1 : first;
    res.writeHead(206, {
      'Content-Range': 'bytes ' + offset + '-' + last + '/' + totalBytes,
      'Content-Length': last - first + 1,
      ETag: tag,
    });
    res.end(Buffer.alloc(last - first + 1, first / block));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const proc = spawn(process.env.CACHE_DRIVER, [String(connections), String(slots)], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const output = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
  t.after(async () => {
    release();
    proc.stdin.end('\n');
    if (proc.exitCode === null) await once(proc, 'exit');
    server.closeAllConnections();
    server.close();
  });
  proc.stdin.write('http://127.0.0.1:' + server.address().port + '/stream?api_key=private\n');
  const { value: url } = await output.next();
  const snapshot = async (ready) => {
    for (let i = 0; i < 200; i++) {
      proc.stdin.write('stats\n');
      const state = JSON.parse((await output.next()).value);
      if (ready(state)) return state;
      await wait(20);
    }
    assert.fail('Cache did not reach the expected state');
  };
  return { url, stats, output, snapshot, release };
}

test(
  'reorders blocks, bounds prefetch, seeks to EOF and back, and cleans up',
  { timeout: 15000 },
  async (t) => {
    const { url, stats, snapshot } = await setup(t);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9-]+\/stream$/i);
    const head = await fetch(url, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(Number(head.headers.get('content-length')), size);
    assert.equal(stats.ranges.length, 0);
    const read = async (range) => {
      const response = await fetch(url, { headers: { Range: 'bytes=' + range } });
      assert.equal(response.status, 206);
      return Buffer.from(await response.arrayBuffer());
    };
    assert.deepEqual(await read(block - 3 + '-' + (block + 2)), Buffer.from([0, 0, 0, 1, 1, 1]));
    const filled = await snapshot((s) => s.cachedBytes === 64 * block && s.activeRequests === 0);
    assert.equal(filled.readOffset, block + 3);
    assert.equal(filled.aheadBytes, 64 * block - 3);
    assert.equal(stats.ranges.length, 65);
    assert.equal(stats.peak, 4);
    assert.deepEqual(await read(block + '-' + (block + 1)), Buffer.alloc(2, 1));
    assert.equal(stats.ranges.filter((index) => index === 1).length, 1);
    assert.deepEqual(await read(size - 4 + '-'), Buffer.alloc(4, 96));
    const eof = await snapshot((s) => s.readOffset === size);
    assert.equal(eof.aheadBytes, 0);
    assert.equal(eof.cachedBytes, 63 * block + 373);
    assert.deepEqual(await read('0-3'), Buffer.alloc(4));
    const back = await snapshot((s) => s.readOffset === 4 && s.activeRequests === 0);
    assert.equal(back.aheadBytes, 64 * block - 4);
    const invalid = await fetch(url, { headers: { Range: 'bytes=' + size + '-' } });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get('content-range'), 'bytes */' + size);
  },
);

test(
  'counts completed blocks but stops prefetch progress at a hole',
  { timeout: 10000 },
  async (t) => {
    const { url, snapshot, release } = await setup(t, 'gap', 3, 16);
    const response = await fetch(url, { headers: { Range: 'bytes=0-3' } });
    await response.arrayBuffer();
    const partial = await snapshot((s) => s.cachedBytes === 15 * block);
    assert.deepEqual(partial, {
      readOffset: 4,
      totalBytes: size,
      aheadBytes: block - 4,
      cachedBytes: 15 * block,
      activeRequests: 1,
    });
    release();
    const full = await snapshot((s) => s.activeRequests === 0);
    assert.equal(full.aheadBytes, 16 * block - 4);
    assert.equal(full.cachedBytes, 16 * block);
  },
);

test(
  'counts a partial last block above 4 GiB in the last slot of the maximum cache',
  { timeout: 8000 },
  async (t) => {
    const largeFile = 8191 * block + 373;
    const { url, snapshot } = await setup(t, 'valid', 16, 2048, largeFile);
    const response = await fetch(url, {
      headers: { Range: 'bytes=' + (largeFile - 123) + '-' + (largeFile - 120) },
    });
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.alloc(4, 255));
    const end = await snapshot((s) => s.readOffset === largeFile - 119);
    assert.equal(end.totalBytes, largeFile);
    assert.equal(end.cachedBytes, 373);
    assert.equal(end.aheadBytes, 119);
  },
);

for (const count of [2, 8]) {
  test(
    `retries one failed block with a limit of ${count} requests`,
    { timeout: 8000 },
    async (t) => {
      const { url, stats } = await setup(t, 'retry', count);
      const response = await fetch(url, { headers: { Range: 'bytes=0-15' } });
      assert.equal(response.status, 206);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.alloc(16));
      assert.equal(stats.ranges.filter((index) => index === 0).length, 2);
      assert.equal(stats.peak, count);
    },
  );
}

for (const mode of ['ignore', 'invalid']) {
  test(
    'bypasses an origin that returns ' + mode + ' range responses',
    { timeout: 8000 },
    async (t) => {
      const { url } = await setup(t, mode);
      assert.equal(url, 'DIRECT');
    },
  );
}

test(
  'signals fallback rather than serving bytes from a changed file',
  { timeout: 8000 },
  async (t) => {
    const { url, output } = await setup(t, 'changed');
    const result = fetch(url).then((res) => res.arrayBuffer());
    await assert.rejects(result);
    assert.equal((await output.next()).value, 'FAILED');
  },
);
