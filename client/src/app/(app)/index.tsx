import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, View } from 'react-native';

import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { StatusBadge } from '@/components/StatusBadge';
import { Text } from '@/components/Text';
import { Tile, type TileState } from '@/components/Tile';
import { UploadDock } from '@/components/UploadDock';
import { ErrorMessage } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useLocale } from '@/i18n/useLanguage';
import { useUserId } from '@/lib/auth';
import { pickPhoto } from '@/lib/pickPhoto';
import { formatReopening } from '@/lib/quota';
import { useUploadLimit } from '@/lib/useUploadLimit';
import type { Photo } from '@/lib/photos';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { useTheme, useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { useLayout } from '@/theme/useLayout';

const TILE_STATE: Record<Photo['status'], TileState> = {
  pending: 'waiting',
  processing: 'waiting',
  completed: 'ready',
  failed: 'failed',
};

export default function GalleryScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { formatDateTime, dateLocale } = useLocale();
  const userId = useUserId();
  const router = useRouter();
  const { photos, thumbnails, loading, error, hasMore, loadMore } = useMyPhotos(userId);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const { limit, near, now, refresh: refreshQuota, refuse } = useUploadLimit();
  const { breakpoint, contentWidth, margin, galleryColumns: columns, galleryGap: gap } = useLayout();
  // Phones: tiles run edge to edge and Upload is docked at the bottom (design report 5.5, UX-02).
  const docked = breakpoint === 'compact';
  const listWidth = docked ? contentWidth : contentWidth - 2 * margin;
  const tileSize = Math.floor((listWidth - gap * (columns - 1)) / columns);

  const upload = async () => {
    setUploadError(null);
    try {
      const picked = await pickPhoto();
      if (picked === null) return;
      setUploading(true);
      const created = await getApi().uploadPhoto(picked.file, picked.name);
      refreshQuota();
      router.push({ pathname: '/photos/[id]', params: { id: created.id } });
    } catch (e) {
      // A refused upload is explained by the limit notice, not the error line.
      if (!refuse(e)) setUploadError(e);
    } finally {
      setUploading(false);
    }
  };

  const renderItem = ({ item }: { item: Photo }) => (
    <Tile
      size={tileSize}
      uri={thumbnails[item.id]}
      state={TILE_STATE[item.status]}
      badge={<StatusBadge status={item.status} />}
      accessibilityLabel={t('gallery.tileLabel', {
        date: formatDateTime(item.created_at),
        status: t(`status.${item.status}`),
      })}
      onPress={() => router.push({ pathname: '/photos/[id]', params: { id: item.id } })}
    />
  );

  const uploadButton = (
    <Button
      label={t('gallery.upload')}
      onPress={upload}
      busy={uploading}
      disabled={limit !== null}
      fill={docked}
    />
  );
  let notice: ReactNode = null;
  if (limit?.code === 'photo_limit_reached') {
    notice = (
      <Notice tone="danger" alert title={t('gallery.quota.photosTitle')}>
        {t('gallery.quota.photosBody')}
      </Notice>
    );
  } else if (limit) {
    notice = (
      <Notice tone="danger" alert title={t('gallery.quota.dailyTitle')}>
        {limit.until === null
          ? t('gallery.quota.dailyBodyNoTime')
          : t('gallery.quota.dailyBody', { time: formatReopening(limit.until, now, dateLocale) })}
      </Notice>
    );
  } else if (near) {
    notice = (
      <Notice tone="warn" slim>
        {t(near.kind === 'photos' ? 'gallery.quota.nearPhotos' : 'gallery.quota.nearUploads', {
          used: near.used,
          limit: near.limit,
        })}
      </Notice>
    );
  }
  const problem = uploadError ?? error;

  return (
    <View style={styles.screen}>
      {docked ? null : (
        <View style={[styles.toolbar, { width: contentWidth, paddingHorizontal: margin }]}>
          {uploadButton}
          {notice ? <View style={styles.notice}>{notice}</View> : null}
        </View>
      )}
      {problem ? (
        <View style={[styles.problem, { width: contentWidth, paddingHorizontal: margin }]}>
          <ErrorMessage error={problem} />
        </View>
      ) : null}
      <FlatList
        key={columns}
        data={photos}
        keyExtractor={(item) => item.id}
        numColumns={columns}
        renderItem={renderItem}
        style={{ width: contentWidth }}
        columnWrapperStyle={{ gap }}
        contentContainerStyle={[styles.list, { gap }, docked ? null : { paddingHorizontal: margin }]}
        ListEmptyComponent={
          loading ? null : (
            <Text tone="text2" style={styles.empty}>
              {t('gallery.empty')}
            </Text>
          )
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : hasMore ? (
            <View style={styles.footer}>
              <Button label={t('gallery.loadMore')} variant="ghost" fill={false} onPress={loadMore} />
            </View>
          ) : null
        }
      />
      {docked ? <UploadDock notice={notice}>{uploadButton}</UploadDock> : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    screen: { flex: 1, alignItems: 'center', backgroundColor: colors.bg },
    toolbar: { paddingVertical: space[4], flexDirection: 'row', alignItems: 'center', gap: space[4] },
    notice: { flex: 1 },
    problem: { paddingBottom: space[3] },
    list: { paddingBottom: space[6] },
    empty: { textAlign: 'center', padding: space[8] },
    footer: { padding: space[4], alignItems: 'center' },
  }) satisfies StyleMap;
