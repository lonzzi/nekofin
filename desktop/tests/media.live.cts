import { strict as assert } from 'node:assert';
import { existsSync } from 'node:fs';

import { browse, connect, negotiateStream, poster } from '../src/media';

let step = 'configuration';

async function main() {
  const { NEKOFIN_SERVER, NEKOFIN_USER, NEKOFIN_PASSWORD } = process.env;
  assert.ok(NEKOFIN_SERVER && NEKOFIN_USER && NEKOFIN_PASSWORD !== undefined);
  step = 'login';
  const session = await connect('jellyfin', NEKOFIN_SERVER, NEKOFIN_USER, NEKOFIN_PASSWORD);
  console.log('Jellyfin signed in');
  try {
    step = 'library';
    const latest = await browse(session, '最新入库', '');
    console.log('Latest', latest.length);
    const video = latest.find((item) => item.type === 'Movie' || item.type === 'Episode');
    assert.ok(video);
    for (const section of ['继续观看', '我的收藏'] as const) {
      step = section;
      console.log(section, (await browse(session, section, '')).length);
    }
    step = 'search';
    const results = await browse(session, '最新入库', video.name);
    console.log('Search', results.length);
    assert.ok(results.length > 0);
    step = 'item details';
    const item = await session.adapter.getItemDetail({ userId: session.userId, itemId: video.id });
    assert.equal(item.id, video.id);
    step = 'poster';
    const image = poster(session.adapter, item);
    if (image) {
      const response = await fetch(image, {
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      console.log('Poster', response.status, response.headers.get('content-type'));
      await response.body?.cancel();
      assert.ok(response.ok);
    }
    step = 'playback info';
    const { url, mediaSource } = await negotiateStream(session, item);
    console.log(
      'Auto',
      mediaSource?.TranscodingUrl ? 'HLS' : 'original',
      mediaSource?.Bitrate,
      mediaSource?.MediaStreams?.map((s) => [
        s.Index,
        s.Type,
        s.Codec,
        s.Language,
        s.DeliveryMethod,
        s.IsExternal,
      ]),
    );
    const low = await negotiateStream(session, item, { quality: '500000' });
    assert.equal(low.bitrateLimit, 500000);
    console.log(
      '500 Kbps',
      low.mediaSource?.TranscodingUrl ? 'HLS' : 'original',
      new URL(low.url).searchParams.get('VideoBitrate'),
    );
    if (existsSync('../.env.local')) process.loadEnvFile('../.env.local');
    if (process.env.EXPO_PUBLIC_DANDANPLAY_API_URL) {
      step = 'danmaku';
      const { getDanmakuByItem } = await import('../../services/danmaku');
      const { DEFAULT_DANMAKU_SOURCE } = await import('../../services/danmakuSources');
      const data = await getDanmakuByItem(item, undefined, [DEFAULT_DANMAKU_SOURCE]);
      assert.ok(!data.failedSources?.length, 'Danmaku API unavailable');
      console.log(
        'Danmaku match',
        data.tracks?.length,
        'comments',
        data.comments.length,
        'failed',
        data.failedSources?.length,
      );
    }
    step = 'auto stream';
    await checkStream(url);
    step = 'limited stream';
    await checkStream(low.url);
  } finally {
    await session.adapter.logout().catch(() => console.warn('Logout failed'));
  }
}

async function checkStream(url: string) {
  let resource = new URL(url);
  for (let level = 0; level < 3; level++) {
    assert.equal(resource.origin, new URL(url).origin);
    const playlist = resource.pathname.endsWith('.m3u8');
    const response = await fetch(resource, {
      redirect: 'manual',
      headers: playlist ? {} : { Range: 'bytes=0-4095' },
      signal: AbortSignal.timeout(30000),
    });
    console.log('Stream', response.status, response.headers.get('content-type'));
    assert.ok(response.ok);
    if (!playlist) {
      const reader = response.body!.getReader();
      const first = await reader.read();
      await reader.cancel();
      assert.ok(first.value?.length);
      console.log('Received video data');
      return;
    }
    const next = (await response.text())
      .split(/\r?\n/)
      .find((line) => line && !line.startsWith('#'));
    assert.ok(next);
    resource = new URL(next, resource);
  }
  throw new Error('No video segment');
}

// Never stringify HTTP exceptions, as those include headers and signed URLs.
main().catch((error) => {
  console.error('Failed at', step, error.response?.status ?? error.code ?? error.name);
  process.exitCode = 1;
});
