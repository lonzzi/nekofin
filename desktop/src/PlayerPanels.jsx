import { usePlayerPanelPresentation } from '@/components/player/panels/playerPanelPresentation';
import { usePlayer } from '@/components/player/PlayerContext';
import { useDanmakuSources } from '@/lib/contexts/DanmakuSourcesContext';
import { getAnimeEpisodes } from '@/services/dandanplay';
import { loadDanmakuSelections, searchDanmaku } from '@/services/danmaku';
import { normalizeDanmakuApiUrl } from '@/services/danmakuSources';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { IconSymbol } from './Controls';
import { Image } from './Images';
import { useMenuAnchor } from './PlayerMenu';
import { useDesktop } from './runtime';

export function PlayerPanelHost(props) {
  const { visible, onDismiss } = props;
  const { children, title, onBack } = usePlayerPanelPresentation(props);
  const {
    viewport: { height, width },
  } = useDesktop();
  const [mounted, setMounted] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible && !mounted) return;
    if (visible && !mounted) {
      setMounted(true);
      return;
    }
    const transition = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 200 : 140,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: false,
    });
    transition.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => transition.stop();
  }, [visible, mounted, progress]);
  if (!mounted) return null;
  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.overlay, { opacity: progress }]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onDismiss}
        accessibilityLabel="关闭面板"
      />
      <Animated.View
        style={[
          styles.sheet,
          {
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) },
            ],
          },
          { width: Math.min(550, width - 32), height: Math.min(660, height - 70) },
        ]}
      >
        <View style={styles.grip} />
        <View style={styles.header}>
          <View style={{ width: 36 }}>
            {onBack && (
              <Pressable onPress={onBack} style={styles.close} accessibilityLabel="返回">
                <IconSymbol name="chevron-back" color="white" size={15} />
              </Pressable>
            )}
          </View>
          <Text style={styles.heading}>{title}</Text>
          <Pressable onPress={onDismiss} style={styles.close} accessibilityLabel="关闭">
            <IconSymbol name="close" color="white" size={14} />
          </Pressable>
        </View>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export function EpisodePanel({ episodes, currentItemId, onSelectEpisode }) {
  const { playerAdapter } = useDesktop();
  const scroll = useRef(null);
  return (
    <ScrollView ref={scroll} contentContainerStyle={styles.content}>
      {episodes.map((ep) => {
        const selected = ep.id === currentItemId;
        const poster = playerAdapter?.getImageInfo({ item: ep, opts: { width: 280 } })?.url;
        return (
          <Pressable
            key={ep.id}
            onLayout={(e) => {
              if (selected)
                scroll.current?.scrollTo({
                  y: Math.max(0, e.nativeEvent.layout.y - 100),
                  animated: false,
                });
            }}
            style={({ pressed, hovered }) => [
              styles.episode,
              (pressed || hovered || selected) && styles.selected,
            ]}
            onPress={() => onSelectEpisode(ep.id)}
          >
            {!!poster && (
              <Image source={{ uri: poster }} style={styles.poster} contentFit="cover" />
            )}
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.label, selected && styles.tint]} numberOfLines={2}>
                {/^第\s*\d+\s*[集话]/.test(ep.name)
                  ? ep.name
                  : [ep.indexNumber, ep.name].filter(Boolean).join(' · ')}
              </Text>
              {!!ep.overview && (
                <Text style={styles.subtitle} numberOfLines={2}>
                  {ep.overview}
                </Text>
              )}
            </View>
            {selected && <IconSymbol name="play.fill" color="#64d2ff" size={16} />}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function DanmakuSearchPanel({ onCommentsLoaded, onLoaded }) {
  const {
    playback: { currentItem: item, title },
  } = usePlayer();
  const { sources, setSourceSettings } = useDanmakuSources();
  const [query, setQuery] = useState(item?.seriesName || item?.name || title || '');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const enabled = sources.filter((s) => s.enabled && s.baseUrl);
  const [edit, setEdit] = useState(!enabled.length);
  const [address, setAddress] = useState(sources.find((s) => s.id === 'windows')?.baseUrl ?? '');
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  function updateSource() {
    try {
      const baseUrl = address.trim() ? normalizeDanmakuApiUrl(address) : '';
      setSourceSettings((s) => ({
        ...s,
        defaultEnabled: !baseUrl,
        customSources: baseUrl
          ? [{ id: 'windows', name: '自定义弹幕源', baseUrl, enabled: true }]
          : [],
      }));
      setEdit(false);
      setMessage('');
      setResults([]);
      setSelected(null);
    } catch {
      setMessage('请输入完整的弹弹play API 地址');
    }
  }
  async function run(fn) {
    active.current?.abort();
    const c = new AbortController();
    active.current = c;
    setBusy(true);
    setMessage('');
    try {
      await fn(c.signal);
    } catch {
      if (!c.signal.aborted) setMessage('请求失败，请检查弹幕源后重试');
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  const search = () =>
    run(async (signal) => {
      setSelected(null);
      setResults([]);
      const response = await searchDanmaku(query.trim(), enabled, signal);
      if (signal.aborted) return;
      setResults(response.animes);
      if (!response.animes.length)
        setMessage(response.failedSources.length ? '弹幕源暂时不可用' : '未找到匹配的作品');
    });
  const select = (entry) =>
    run(async (signal) => {
      const episodes = await getAnimeEpisodes(entry.anime, {
        baseUrl: entry.source.baseUrl,
        signal,
      });
      if (signal.aborted) return;
      if (!episodes.length) {
        setMessage('未找到分集');
        return;
      }
      setSelected({ ...entry, episodes });
    });
  const load = (episode) =>
    run(async (signal) => {
      const result = await loadDanmakuSelections([{ ...selected, episode }], signal);
      if (signal.aborted) return;
      if (!result.tracks?.length || !result.comments.length) {
        setMessage('该集没有可加载的弹幕');
        return;
      }
      onCommentsLoaded(result);
      onLoaded();
    });
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.search}>
        <TextInput
          style={styles.field}
          value={query}
          placeholder="番剧或电影名"
          onChangeText={setQuery}
          onSubmitEditing={search}
        />
        <Pressable
          style={styles.searchButton}
          disabled={!query.trim() || busy || !enabled.length}
          onPress={search}
        >
          <Text style={styles.label}>搜索</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => setEdit(!edit)} style={styles.entry}>
        <Text style={styles.tint}>弹幕源 · {enabled[0]?.name ?? '未配置'}</Text>
      </Pressable>
      {edit && (
        <View style={styles.search}>
          <TextInput
            style={styles.field}
            value={address}
            onChangeText={setAddress}
            placeholder="自定义 API 地址，留空使用默认源"
          />
          <Pressable style={styles.searchButton} onPress={updateSource}>
            <Text style={styles.label}>保存</Text>
          </Pressable>
        </View>
      )}
      {busy && <ActivityIndicator color="#fff" />}
      {!!message && <Text style={styles.subtitle}>{message}</Text>}
      {!!selected && (
        <Pressable style={styles.entry} onPress={() => setSelected(null)}>
          <Text style={styles.tint}>‹ {selected.anime.animeTitle}</Text>
        </Pressable>
      )}
      <View style={styles.group}>
        {selected
          ? selected.episodes.map((ep) => (
              <NativeSettingsItem
                key={ep.episodeId}
                title={<SettingsTitle>{ep.episodeTitle}</SettingsTitle>}
                subtitle={
                  ep.commentCount != null ? (
                    <SettingsSubtitle primary={ep.commentCount + ' 条弹幕'} />
                  ) : null
                }
                onPress={() => load(ep)}
              />
            ))
          : results.map((entry) => (
              <NativeSettingsItem
                key={entry.key}
                title={<SettingsTitle>{entry.anime.animeTitle}</SettingsTitle>}
                subtitle={<SettingsSubtitle primary={entry.source.name} />}
                disclosure
                onPress={() => select(entry)}
              />
            ))}
      </View>
    </ScrollView>
  );
}

// Controls consumed by the shared DanmakuPanel. The sheet owns scrolling.
export function NativeSettingsForm({ children }) {
  return <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>;
}
export function NativeSettingsSection({ title, children }) {
  return (
    <View style={{ marginBottom: 18 }}>
      {!!title && <Text style={styles.section}>{title}</Text>}
      <View style={styles.group}>{children}</View>
    </View>
  );
}
export function SettingsTitle({ children }) {
  return <Text style={styles.label}>{children}</Text>;
}
export function SettingsSubtitle({ primary, lines = 3 }) {
  return (
    <Text numberOfLines={lines} style={styles.subtitle}>
      {primary}
    </Text>
  );
}
export function SettingsActionTitle({ children }) {
  return <Text style={styles.tint}>{children}</Text>;
}
export function SettingsSymbol({ name }) {
  return (
    <IconSymbol
      name={name === 'text.bubble' ? 'chatbubble-ellipses-outline' : 'search'}
      size={18}
      color="#62c8ff"
    />
  );
}
export function NativeSettingsItem({
  ref,
  title,
  subtitle,
  leading,
  disclosure,
  onPress,
  disabled,
  children,
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled || !onPress}
      style={({ pressed, hovered }) => [
        styles.entry,
        disabled && { opacity: 0.4 },
        !!onPress && (pressed || hovered) && styles.selected,
      ]}
    >
      {leading}
      <View style={{ flex: 1, gap: 4 }}>
        {title}
        {subtitle}
      </View>
      {children}
      {disclosure && <IconSymbol name="chevron-forward" size={15} color="#bbb" />}
    </Pressable>
  );
}
export function NativeSettingsSwitch({ value, onValueChange, ...props }) {
  return (
    <NativeSettingsItem {...props} onPress={() => onValueChange(!value)}>
      <View pointerEvents="none">
        <Switch value={value} disabled={props.disabled} trackColor={{ true: '#37be88' }} />
      </View>
    </NativeSettingsItem>
  );
}
export function NativeSettingsPicker({ options, value, onValueChange, ...props }) {
  const { anchor, open } = useMenuAnchor();
  const show = () =>
    open(
      options.map((option) => ({
        id: option.value,
        title: option.title,
        state: option.value === value ? 'on' : 'off',
      })),
      onValueChange,
    );
  return (
    <NativeSettingsItem ref={anchor} {...props} onPress={show}>
      <Text style={[styles.tint, { maxWidth: '55%' }]} numberOfLines={2}>
        {options.find((option) => option.value === value)?.title}
      </Text>
      <IconSymbol name="chevron-down" size={12} color="#bbb" />
    </NativeSettingsItem>
  );
}
export function NativeSettingsSlider({
  value,
  min,
  max,
  step,
  onValueChange,
  formatValue,
  ...props
}) {
  const width = useRef(1);
  const update = (x) =>
    onValueChange(
      Number(
        Math.max(
          min,
          Math.min(max, min + Math.round(((max - min) * x) / width.current / step) * step),
        ).toFixed(3),
      ),
    );
  const fraction = (value - min) / (max - min);
  return (
    <View>
      <NativeSettingsItem {...props}>
        <Text style={styles.tint}>{formatValue(value)}</Text>
      </NativeSettingsItem>
      <View
        accessibilityRole="adjustable"
        accessibilityValue={{
          min: 0,
          max: Math.round((max - min) / step),
          now: Math.round((value - min) / step),
          text: formatValue(value),
        }}
        style={[styles.slider, props.disabled && { opacity: 0.5 }]}
        onLayout={(e) => {
          width.current = e.nativeEvent.layout.width;
        }}
        onStartShouldSetResponder={() => !props.disabled}
        onResponderGrant={(e) => update(e.nativeEvent.locationX)}
        onResponderMove={(e) => update(e.nativeEvent.locationX)}
      >
        <View pointerEvents="none" style={styles.rail}>
          <View style={[styles.fill, { width: fraction * 100 + '%' }]} />
        </View>
        <View pointerEvents="none" style={[styles.knob, { left: fraction * 100 + '%' }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 80,
    backgroundColor: '#00000055',
  },
  sheet: {
    borderRadius: 26,
    marginBottom: 16,
    backgroundColor: 'rgba(22,23,29,0.98)',
    overflow: 'hidden',
  },
  grip: {
    alignSelf: 'center',
    marginTop: 7,
    width: 38,
    height: 4,
    borderRadius: 3,
    backgroundColor: '#ffffff4a',
  },
  header: { alignItems: 'center', flexDirection: 'row', padding: 14 },
  heading: { fontSize: 17, color: '#fff', fontWeight: '600', flex: 1, textAlign: 'center' },
  close: {
    borderRadius: 18,
    backgroundColor: '#ffffff19',
    height: 34,
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: 18, paddingBottom: 20 },
  group: { backgroundColor: '#ffffff10', overflow: 'hidden', borderRadius: 15 },
  entry: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 47,
  },
  selected: { backgroundColor: '#ffffff18' },
  section: { fontSize: 13, color: '#bcbfc6', marginBottom: 7, paddingLeft: 12 },
  label: { fontSize: 15, color: '#fff' },
  subtitle: { fontSize: 12, color: '#b4b6be', lineHeight: 17 },
  tint: { color: '#64d2ff', fontSize: 14 },
  episode: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 14, gap: 12 },
  poster: { width: 120, height: 68, borderRadius: 9 },
  slider: { height: 34, marginHorizontal: 22, justifyContent: 'center', marginBottom: 6 },
  rail: { height: 5, borderRadius: 3, backgroundColor: '#ffffff30' },
  fill: { height: 5, borderRadius: 3, backgroundColor: '#309aff' },
  knob: {
    position: 'absolute',
    height: 20,
    width: 20,
    borderRadius: 10,
    backgroundColor: '#fff',
    marginLeft: -10,
    top: 7,
  },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  field: {
    flex: 1,
    backgroundColor: '#ffffff12',
    color: 'white',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
  },
  searchButton: {
    backgroundColor: '#0a84ff',
    borderRadius: 18,
    paddingHorizontal: 17,
    paddingVertical: 8,
  },
});
