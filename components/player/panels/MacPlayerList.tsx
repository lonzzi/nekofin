import { useTranslation } from '@/lib/i18n';
import { isMacCatalyst } from '@/lib/platform';
import type { MediaItem } from '@/services/media/types';
import { requireNativeView } from 'expo';
import { useMemo } from 'react';
import type { NativeSyntheticEvent } from 'react-native';

import { usePlayer } from '../PlayerContext';
import { useEpisodeRows } from './EpisodePanel';

const noEpisodes: readonly MediaItem[] = [];

type PlayerListItem = {
  id: string;
  title: string;
  subtitle?: string;
  overview?: string;
  imageUrl?: string;
  selected?: boolean;
  disclosure?: boolean;
  disabled?: boolean;
};

const NativePlayerList = isMacCatalyst
  ? requireNativeView<{
      items: PlayerListItem[];
      nowPlayingLabel?: string;
      onSelect: (event: NativeSyntheticEvent<{ id: string }>) => void;
    }>('NativeLayout', 'PlayerPanelList')
  : null;

// Keep one empty list in the host between clicks. No hidden thumbnail requests or
// retained search forms, and the player doesn't recreate a hosting controller.
export function MacPlayerList() {
  const { t: tr } = useTranslation();
  const {
    playback: { episodes, currentItem },
    panels: { active, onMenuAction, onEpisodeSelect },
  } = usePlayer();
  const showEpisodes = active?.key === 'episodes';
  const rows = useEpisodeRows(showEpisodes ? episodes : noEpisodes);
  const actions = active?.key === 'menu' ? active.actions : undefined;
  const currentId = currentItem?.id;
  const items = useMemo<PlayerListItem[]>(() => {
    if (actions)
      return actions.map((action, index) => ({
        id: String(index),
        title: action.title,
        subtitle: action.subtitle,
        selected: action.state === 'on',
        disclosure: !!action.subactions?.length,
        disabled: action.attributes?.disabled,
      }));
    return rows.map(({ id, title, metadata, overview, imageUrl }) => ({
      id,
      title,
      subtitle: metadata,
      overview,
      imageUrl,
      selected: id === currentId,
      disclosure: id !== currentId,
    }));
  }, [rows, currentId, actions]);
  if (!NativePlayerList) return null;
  return (
    <NativePlayerList
      items={items}
      nowPlayingLabel={showEpisodes ? tr('player.nowPlaying') : undefined}
      onSelect={({ nativeEvent: { id } }) => {
        if (actions) onMenuAction(Number(id));
        else if (showEpisodes && id !== currentId) onEpisodeSelect(id);
      }}
    />
  );
}
