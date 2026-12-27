import type { QueryClient } from '@tanstack/react-query';

import { browse, type Session } from '../src/media';
import { testServer } from '../src/playback';

type Route = { pathname: string; params?: Record<string, string>; compact?: boolean };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Opt-in RNW integration check. The host reports nonzero layout and React Query
// must settle before advancing. Use only items returned by the signed-in server.
export async function verifyScreens(
  session: Session,
  client: QueryClient,
  mount: (route: Route) => Promise<void>,
) {
  async function check(step: number, pathname: string, params?: Route['params']) {
    await mount({ pathname, params, compact: pathname === 'favorites' ? true : undefined });
    const deadline = Date.now() + 25000;
    do {
      await wait(600);
      if (Date.now() > deadline) throw new Error('Pending requests');
    } while (client.isFetching());
    if (
      client
        .getQueryCache()
        .getAll()
        .some((q) => q.isActive() && q.state.status === 'error')
    )
      throw new Error('Query failed');
    testServer?.report(step);
  }
  const views = await session.adapter.getUserView({ userId: session.userId });
  const items = await browse(session, '最新入库', '');
  await check(8, 'servers');
  await check(31, '/(tabs)/(servers)/server-config/[serverId]', { serverId: session.server.id });
  await check(32, '/(tabs)/(home)/carousel-libraries', { serverId: session.server.id });
  await check(9, '/(tabs)/(servers)/add-server/[serverType]', { serverType: session.type });
  await check(20, '/(tabs)/(servers)/server-accounts/[serverId]', { serverId: session.server.id });
  await check(21, '/(tabs)/(servers)/add-server/[serverType]', {
    serverType: session.type,
    accountServerId: session.server.id,
  });
  await check(10, 'search');
  await check(11, 'favorites');
  const folder = views.find(
    (view) => view.id && ['movies', 'tvshows'].includes(view.collectionType ?? ''),
  );
  if (folder?.id)
    await check(12, '/(tabs)/(home)/folder/[id]', {
      id: folder.id,
      name: folder.name,
      itemTypes: folder.collectionType === 'movies' ? 'Movie' : 'Series',
    });
  await check(13, '/(tabs)/(home)/view-all/[type]', { type: 'resume', sectionKey: 'resume' });
  const movie = items.find((item) => item.type === 'Movie');
  const episode = items.find((item) => item.type === 'Episode');
  const seriesId = items.find((item) => item.type === 'Series')?.id || episode?.seriesId;
  if (movie?.id) await check(14, '/movie/[id]', { id: movie.id });
  if (seriesId) await check(15, '/series/[id]', { id: seriesId });
  if (episode?.id) await check(16, '/episode', { episodeId: episode.id });
  await check(22, 'settings');
  await check(23, '/playback');
  await check(24, '/audio');
  await check(25, '/subtitle-fonts');
  await check(26, '/danmaku');
  await check(27, '/(tabs)/(settings)/danmaku-sources');
  await check(28, '/(tabs)/(settings)/danmaku-source/[id]', { id: 'new' });
  await check(29, '/cache');
  await check(30, '/about');
  await check(5, 'home');
  testServer?.report(17);
}
