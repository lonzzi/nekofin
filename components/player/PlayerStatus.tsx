import dayjs from '@/lib/dayjs';
import { useTranslation } from '@/lib/i18n';
import { formatBitrate } from '@/lib/utils';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Network from 'expo-network';
import { useNetworkState } from 'expo-network';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { usePlayer } from './PlayerContext';
import { useOverlayInsets } from './useOverlayInsets';

const networkIcons: Partial<Record<Network.NetworkStateType, keyof typeof Ionicons.glyphMap>> = {
  [Network.NetworkStateType.WIFI]: 'wifi',
  [Network.NetworkStateType.CELLULAR]: 'cellular',
  [Network.NetworkStateType.ETHERNET]: 'link',
  [Network.NetworkStateType.NONE]: 'cloud-offline-outline',
  [Network.NetworkStateType.UNKNOWN]: 'cloud-offline-outline',
  [Network.NetworkStateType.BLUETOOTH]: 'bluetooth',
  [Network.NetworkStateType.VPN]: 'shield-checkmark-outline',
  [Network.NetworkStateType.WIMAX]: 'radio-outline',
  [Network.NetworkStateType.OTHER]: 'ellipsis-horizontal',
};

export function PlayerStatus() {
  const { t: tr } = useTranslation();
  const { isCompact } = useOverlayInsets();
  const {
    playback: { hdrState, mediaStats },
    controls: { fadeAnim },
  } = usePlayer();
  const { type: networkType } = useNetworkState();
  const [now, setNow] = useState('');

  const fadeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fadeAnim.value,
  }));

  useEffect(() => {
    const update = () => {
      setNow(dayjs().format('HH:mm'));
    };
    update();
    const interval = setInterval(update, 30_000);
    return () => clearInterval(interval);
  }, []);

  const hdrLabel = hdrState?.isHdr ? (hdrState.hdrFormat === 'hlg' ? 'HLG' : 'HDR') : null;
  const networkIcon = networkType ? networkIcons[networkType] : undefined;
  const statusLabel = [
    networkType ? tr('diagnostics.networkType', { networkType: networkType }) : null,
    hdrLabel,
    mediaStats?.inputBitrate ? formatBitrate(mediaStats.inputBitrate, { unit: 'bytes' }) : null,
    now,
  ]
    .filter(Boolean)
    .join('，');
  return (
    <Animated.View
      accessible
      accessibilityLabel={statusLabel}
      pointerEvents="none"
      style={[styles.statusRow, fadeAnimatedStyle]}
    >
      {!!networkIcon && <Ionicons name={networkIcon} size={14} color="#fff" />}
      {!isCompact && !!mediaStats?.inputBitrate && mediaStats.inputBitrate > 0 && (
        <Text style={styles.statusText}>
          {formatBitrate(mediaStats.inputBitrate, { unit: 'bytes' })}
        </Text>
      )}
      {!!hdrLabel && (
        <View style={[styles.hdrBadge, hdrState?.hdrActive && styles.hdrBadgeActive]}>
          <Text style={[styles.hdrText, hdrState?.hdrActive && styles.hdrTextActive]}>
            {hdrLabel}
          </Text>
        </View>
      )}
      {!!now && <Text style={styles.statusText}>{now}</Text>}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    minHeight: 44,
  },
  statusText: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.48)',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 4,
  },
  hdrBadge: {
    borderColor: 'rgba(255,255,255,0.68)',
    borderCurve: 'continuous',
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  hdrBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderColor: 'rgba(255,255,255,0.92)',
  },
  hdrText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  hdrTextActive: {
    color: '#111318',
  },
});
