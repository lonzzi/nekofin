import { NativeScreenTitle } from '@/components/navigation/NativeScreenTitle';
import {
  NativeSettingsForm as Form,
  NativeSettingsItem as Item,
  NativeSettingsPicker as Picker,
  NativeSettingsSection as Section,
} from '@/components/ui/NativeSettings';
import { SettingsActionTitle, SettingsSubtitle } from '@/components/ui/SettingsVisual';
import { useTranslation } from '@/lib/i18n';
import { toast } from '@/lib/toast';
import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { Linking, TurboModuleRegistry } from 'react-native';

import { version } from '../package.json';
import { useMMKVString } from './PlayerSettings';

export function SubtitleFonts() {
  const { t } = useTranslation();
  const [font = 'auto', setFont] = useMMKVString('playback.subtitleFont');
  const [fonts, setFonts] = useState([]);
  useEffect(() => {
    TurboModuleRegistry.getEnforcing('NekofinSettingsForm').fonts().then(setFonts);
  }, []);
  return (
    <>
      <NativeScreenTitle>{t('fonts.subtitleFonts')}</NativeScreenTitle>
      <Form>
        <Section title={t('fonts.font')}>
          <Picker
            title={t('fonts.subtitleFonts')}
            value={font}
            onValueChange={setFont}
            options={[
              { title: t('common.auto'), value: 'auto' },
              ...fonts.map((family) => ({ title: family, value: family })),
            ]}
          />
        </Section>
      </Form>
    </>
  );
}

export function CacheSettings() {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [, refresh] = React.useReducer((n) => n + 1, 0);
  const entries = client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.data !== undefined && !query.isActive());
  const label =
    i18n.resolvedLanguage === 'en'
      ? entries.length + ' cached queries'
      : entries.length + ' 条缓存';
  return (
    <>
      <NativeScreenTitle>{t('settings.storage')}</NativeScreenTitle>
      <Form testID="cache-settings-form">
        <Section title={t('cache.temporaryData')} footer={t('cache.libraryReloadDescription')}>
          <Item title={t('cache.libraries')} subtitle={<SettingsSubtitle primary={label} />} />
          <Item
            title={<SettingsActionTitle>{t('cache.clearTemporary')}</SettingsActionTitle>}
            disabled={!entries.length}
            onPress={() => {
              client.removeQueries({ type: 'inactive' });
              refresh();
              toast.success(t('cache.cleanupComplete'));
            }}
          />
        </Section>
        <Section title={t('cache.appData')}>
          <Item
            title={t('cache.video')}
            subtitle={
              <SettingsSubtitle
                primary={
                  i18n.resolvedLanguage === 'en'
                    ? 'MPV releases the playback buffer when you close the player.'
                    : '退出播放器后，MPV 会自动释放播放缓冲。'
                }
              />
            }
          />
        </Section>
      </Form>
    </>
  );
}

export function AboutSettings() {
  const { t } = useTranslation();
  const link = (path) => () =>
    Linking.openURL('https://github.com/lonzzi/nekofin' + path).catch(() =>
      toast.error(t('about.openGithubFailed')),
    );
  return (
    <>
      <NativeScreenTitle>{t('about.helpAndAbout')}</NativeScreenTitle>
      <Form>
        <Section title={t('about.appInformation')}>
          <Item title={t('about.openGithub')} disclosure onPress={link('#readme')} />
          <Item title={t('about.reportIssue')} disclosure onPress={link('/issues')} />
        </Section>
        <Section title={t('about.title')}>
          <Item
            title={t('media.version')}
            subtitle={<SettingsSubtitle primary={'NekoFin Windows · ' + version} />}
          />
          <Item
            title={t('about.openSourceLicense')}
            subtitle={<SettingsSubtitle primary="MPL 2.0" />}
            disclosure
            onPress={link('/blob/HEAD/LICENSE')}
          />
        </Section>
      </Form>
    </>
  );
}
