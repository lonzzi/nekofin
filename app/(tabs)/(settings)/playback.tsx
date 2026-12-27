import { NativeScreenTitle } from '@/components/navigation/NativeScreenTitle';
import {
  NativeSettingsForm,
  NativeSettingsPicker,
  NativeSettingsSection,
  NativeSettingsSlider,
  NativeSettingsSwitch,
} from '@/components/ui/NativeSettings';
import { SettingsSubtitle, SettingsTitle } from '@/components/ui/SettingsVisual';
import { usePictureInPicture } from '@/hooks/usePictureInPicture';
import { usePlaybackCacheSettings } from '@/hooks/usePlaybackCacheSettings';
import { usePlayerGestureSettings } from '@/hooks/usePlayerGestureSettings';
import { usePlayerSeekSettings } from '@/hooks/usePlayerSeekSettings';
import { useTranslation } from '@/lib/i18n';
import { isDesktop, isWindows } from '@/lib/platform';
import {
  CACHE_SIZES_MB,
  cacheSizeLabel,
  MAX_CACHE_CONNECTIONS,
  MIN_CACHE_CONNECTIONS,
} from '@/lib/playbackCache';
import { PLAYER_SEEK_SECONDS } from '@/lib/playerSeekSettings';
import { storage } from '@/lib/storage';
import { hasPlaybackCache } from '@/modules/playback-cache';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useMMKVBoolean } from 'react-native-mmkv';

const bitrateOptions = [
  { title: '1 Mbps', value: '1000000' },
  { title: '2 Mbps', value: '2000000' },
  { title: '4 Mbps', value: '4000000' },
  { title: '8 Mbps', value: '8000000' },
  { title: '10 Mbps', value: '10000000' },
  { title: '15 Mbps', value: '15000000' },
  { title: '20 Mbps', value: '20000000' },
  { title: '25 Mbps', value: '25000000' },
  { title: '30 Mbps', value: '30000000' },
  { title: '40 Mbps', value: '40000000' },
  { title: '50 Mbps', value: '50000000' },
  { title: '80 Mbps', value: '80000000' },
  { title: '100 Mbps', value: '100000000' },
];

const codecOptions = [
  { title: 'H.264', value: 'h264' },
  { title: 'H.265/HEVC', value: 'h265' },
];

export default function PlaybackSettings() {
  const { t: tr } = useTranslation();
  const pictureInPicture = usePictureInPicture();
  const cache = usePlaybackCacheSettings();
  const { backwardSeconds, forwardSeconds, setBackwardSeconds, setForwardSeconds } =
    usePlayerSeekSettings();
  const {
    brightnessGestureEnabled,
    setBrightnessGestureEnabled,
    volumeGestureEnabled,
    setVolumeGestureEnabled,
    seekGestureEnabled,
    setSeekGestureEnabled,
  } = usePlayerGestureSettings();
  const [autoPlayNext = true, setAutoPlayNext] = useMMKVBoolean('playback.autoPlayNext', storage);
  const [autoSkipIntro = false, setAutoSkipIntro] = useMMKVBoolean(
    'playback.autoSkipIntro',
    storage,
  );
  const [autoSkipOutro = false, setAutoSkipOutro] = useMMKVBoolean(
    'playback.autoSkipOutro',
    storage,
  );
  const [inferAnimeSegments = true, setInferAnimeSegments] = useMMKVBoolean(
    'playback.inferAnimeSegments',
    storage,
  );
  const [orientation, setOrientation] = useState(
    storage.getString('videoOrientation') ?? 'landscape',
  );
  const [rate, setRate] = useState(String(storage.getNumber('playback.defaultRate') ?? 1));
  const [enableTranscoding, setEnableTranscoding] = useState(
    storage.getBoolean('enableTranscoding') ?? false,
  );
  const [maxBitrate, setMaxBitrate] = useState(storage.getNumber('maxBitrate') ?? 20000000);
  const [enableSubtitleBurnIn, setEnableSubtitleBurnIn] = useState(
    storage.getBoolean('enableSubtitleBurnIn') ?? false,
  );
  const [selectedCodec, setSelectedCodec] = useState(storage.getString('selectedCodec') ?? 'h264');

  const handleBitrateChange = (value: string) => {
    const bitrateValue = parseInt(value, 10);
    setMaxBitrate(bitrateValue);
    storage.set('maxBitrate', bitrateValue);
  };

  const handleTranscodingToggle = (value: boolean) => {
    setEnableTranscoding(value);
    storage.set('enableTranscoding', value);
  };

  const handleSubtitleBurnInToggle = (value: boolean) => {
    setEnableSubtitleBurnIn(value);
    storage.set('enableSubtitleBurnIn', value);
  };

  const handleCodecSelection = (value: string) => {
    setSelectedCodec(value);
    storage.set('selectedCodec', value);
  };

  return (
    <>
      <NativeScreenTitle>{tr('settings.playbackAndQuality')}</NativeScreenTitle>
      <NativeSettingsForm testID="playback-settings-form">
        <NativeSettingsSection title={tr('settings.playbackDefaults')}>
          {Platform.OS === 'android' && (
            <NativeSettingsSwitch
              title={<SettingsTitle>{tr('player.pictureInPicture')}</SettingsTitle>}
              value={pictureInPicture.enabled}
              onValueChange={pictureInPicture.setEnabled}
            />
          )}
          <NativeSettingsSwitch
            title={<SettingsTitle>{tr('player.autoPlayNextEpisode')}</SettingsTitle>}
            value={autoPlayNext}
            onValueChange={setAutoPlayNext}
          />
          {!isDesktop && (
            <NativeSettingsPicker
              title={<SettingsTitle>{tr('player.orientation')}</SettingsTitle>}
              value={orientation}
              options={[
                { title: tr('player.landscape'), value: 'landscape' },
                { title: tr('player.portrait'), value: 'portrait' },
                { title: tr('settings.system'), value: 'auto' },
              ]}
              onValueChange={(v) => {
                setOrientation(v);
                storage.set('videoOrientation', v);
              }}
            />
          )}
          <NativeSettingsPicker
            title={<SettingsTitle>{tr('player.defaultPlaybackSpeed')}</SettingsTitle>}
            value={rate}
            options={[0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => ({
              title: `${v}×`,
              value: String(v),
            }))}
            onValueChange={(v) => {
              setRate(v);
              storage.set('playback.defaultRate', Number(v));
            }}
          />
        </NativeSettingsSection>
        {hasPlaybackCache ? (
          <NativeSettingsSection
            title={tr('player.playbackCache')}
            footer={tr('player.cacheDescription')}
          >
            <NativeSettingsSwitch
              title={<SettingsTitle>{tr('player.multiConnectionCache')}</SettingsTitle>}
              value={cache.enabled}
              onValueChange={cache.setEnabled}
            />
            <NativeSettingsSlider
              disabled={!cache.enabled}
              title={<SettingsTitle>{tr('player.cacheConnections')}</SettingsTitle>}
              min={MIN_CACHE_CONNECTIONS}
              max={MAX_CACHE_CONNECTIONS}
              step={1}
              value={cache.connections}
              onValueChange={(value) => cache.setConnections(Math.round(value))}
            />
            <NativeSettingsPicker
              disabled={!cache.enabled}
              title={<SettingsTitle>{tr('player.cacheSize')}</SettingsTitle>}
              value={String(cache.sizeMB)}
              options={CACHE_SIZES_MB.map((size) => ({
                title: cacheSizeLabel(size),
                value: String(size),
              }))}
              onValueChange={(value) => cache.setSizeMB(Number(value))}
            />
          </NativeSettingsSection>
        ) : null}
        <NativeSettingsSection title={tr('player.seekIntervals')}>
          <NativeSettingsPicker
            title={<SettingsTitle>{tr('player.seekBackwardInterval')}</SettingsTitle>}
            value={String(backwardSeconds)}
            options={PLAYER_SEEK_SECONDS.map((seconds) => ({
              title: tr('time.secondsShort', { seconds }),
              value: String(seconds),
            }))}
            onValueChange={(value) => setBackwardSeconds(Number(value))}
          />
          <NativeSettingsPicker
            title={<SettingsTitle>{tr('player.seekForwardInterval')}</SettingsTitle>}
            value={String(forwardSeconds)}
            options={PLAYER_SEEK_SECONDS.map((seconds) => ({
              title: tr('time.secondsShort', { seconds }),
              value: String(seconds),
            }))}
            onValueChange={(value) => setForwardSeconds(Number(value))}
          />
        </NativeSettingsSection>
        {!isWindows && (
          <NativeSettingsSection title={tr('player.gestureControls')}>
            {!isDesktop && (
              <>
                <NativeSettingsSwitch
                  title={<SettingsTitle>{tr('player.brightnessGesture')}</SettingsTitle>}
                  subtitle={
                    <SettingsSubtitle primary={tr('player.brightnessGestureDescription')} />
                  }
                  value={brightnessGestureEnabled}
                  onValueChange={setBrightnessGestureEnabled}
                />
                <NativeSettingsSwitch
                  title={<SettingsTitle>{tr('player.volumeGesture')}</SettingsTitle>}
                  subtitle={<SettingsSubtitle primary={tr('player.volumeGestureDescription')} />}
                  value={volumeGestureEnabled}
                  onValueChange={setVolumeGestureEnabled}
                />
              </>
            )}
            <NativeSettingsSwitch
              title={<SettingsTitle>{tr('player.seekGesture')}</SettingsTitle>}
              subtitle={<SettingsSubtitle primary={tr('player.seekGestureDescription')} />}
              value={seekGestureEnabled}
              onValueChange={setSeekGestureEnabled}
            />
          </NativeSettingsSection>
        )}
        <NativeSettingsSection
          title={tr('player.segmentSkipping')}
          footer={tr('player.segmentSkippingDescription')}
        >
          <NativeSettingsSwitch
            title={<SettingsTitle>{tr('player.autoSkipIntro')}</SettingsTitle>}
            value={autoSkipIntro}
            onValueChange={setAutoSkipIntro}
          />
          <NativeSettingsSwitch
            title={<SettingsTitle>{tr('player.autoSkipOutro')}</SettingsTitle>}
            value={autoSkipOutro}
            onValueChange={setAutoSkipOutro}
          />
          <NativeSettingsSwitch
            title={<SettingsTitle>{tr('player.inferAnimeSegments')}</SettingsTitle>}
            subtitle={
              <SettingsSubtitle primary={tr('player.inferAnimeSegmentsDescription')} lines={3} />
            }
            value={inferAnimeSegments}
            onValueChange={setInferAnimeSegments}
          />
        </NativeSettingsSection>
        <NativeSettingsSection
          title={tr('player.qualityAndCompatibility')}
          footer={tr('player.customTranscodingDescription')}
        >
          <NativeSettingsSwitch
            title={<SettingsTitle>{tr('player.customTranscoding')}</SettingsTitle>}
            value={enableTranscoding}
            onValueChange={handleTranscodingToggle}
          />
          <NativeSettingsPicker
            disabled={!enableTranscoding}
            title={<SettingsTitle>{tr('player.maximumBitrate')}</SettingsTitle>}
            value={maxBitrate.toString()}
            options={bitrateOptions}
            onValueChange={handleBitrateChange}
          />
          <NativeSettingsPicker
            disabled={!enableTranscoding}
            title={<SettingsTitle>{tr('media.videoCodec')}</SettingsTitle>}
            value={selectedCodec}
            options={codecOptions}
            onValueChange={handleCodecSelection}
          />
          <NativeSettingsSwitch
            disabled={!enableTranscoding}
            title={<SettingsTitle>{tr('player.burnInSubtitles')}</SettingsTitle>}
            subtitle={<SettingsSubtitle primary={tr('player.subtitleBurnInDescription')} />}
            value={enableSubtitleBurnIn}
            onValueChange={handleSubtitleBurnInToggle}
          />
        </NativeSettingsSection>
      </NativeSettingsForm>
    </>
  );
}
