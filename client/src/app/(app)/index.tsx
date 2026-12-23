import { useIsFocused, useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Upload } from 'lucide-react-native';
import { ActivityIndicator, FlatList, View } from 'react-native';

import { Badge } from '@/components/Badge';
import { BatchProgress } from '@/components/BatchProgress';
import { BeforeAfter } from '@/components/BeforeAfter';
import { Button } from '@/components/Button';
import { DayHeading } from '@/components/DayHeading';
import { DropZone } from '@/components/DropZone';
import { Notice } from '@/components/Notice';
import { Text } from '@/components/Text';
import { Tile, type TileState } from '@/components/Tile';
import { TileBadge } from '@/components/TileBadge';
import { UploadDock } from '@/components/UploadDock';
import { UploadRing } from '@/components/UploadRing';
import { ErrorMessage } from '@/components/ui';
import { useLocale } from '@/i18n/useLanguage';
import { useUserId } from '@/lib/auth';
import { assetFromFile, pickPhotos, toResults } from '@/lib/pickPhoto';
import { demoPair } from '@/lib/demoPair';
import { formatReopening } from '@/lib/quota';
import { useBulkUpload, type PendingUpload } from '@/lib/useBulkUpload';
import { useFileDrop } from '@/lib/useFileDrop';
import { useUploadLimit } from '@/lib/useUploadLimit';
import { TILE_STATUS_KEY, dayKeyOf, groupByDay, tileStatus, type Photo, type TileStatus } from '@/lib/photos';
import { useMyPhotos } from '@/lib/useMyPhotos';
import { useTheme, useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { useLayout } from '@/theme/useLayout';

const TILE_STATE: Record<TileStatus, TileState> = {
  queued: 'waiting',
  enhancing: 'waiting',
  retrying: 'waiting',
  enhanced: 'ready',
  failed: 'failed',
};

/**
 * What the gallery list is made of: a row of photos still being uploaded (above everything
 * else), a day heading, or one row of that day's tiles.
 */
type Row =
  | { key: string; type: 'pending'; uploads: PendingUpload[]; total: number }
  | { key: string; type: 'heading'; day: string; count: number }
  | { key: string; type: 'tiles'; photos: Photo[] };

function toRows(photos: Photo[], columns: number, pending: PendingUpload[], total: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < pending.length; i += columns) {
    const chunk = pending.slice(i, i + columns);
    rows.push({ key: `upload-${chunk[0].key}`, type: 'pending', uploads: chunk, total });
  }
  for (const { day, photos: inDay } of groupByDay(photos)) {
    rows.push({ key: `day-${day}`, type: 'heading', day, count: inDay.length });
    for (let i = 0; i < inDay.length; i += columns) {
      const chunk = inDay.slice(i, i + columns);
      rows.push({ key: `${day}-${chunk[0].id}`, type: 'tiles', photos: chunk });
    }
  }
  return rows;
}

export default function GalleryScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { formatDateTime, formatDay, dateLocale } = useLocale();
  const userId = useUserId();
  const router = useRouter();
  const focused = useIsFocused();
  const { photos, thumbnails, loading, error, hasMore, loadMore, refresh: refreshPhotos } =
    useMyPhotos(userId);
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<unknown>(null);
  const { limit, near, now, refresh: refreshQuota, refuse } = useUploadLimit();
  const { batch, skipped, errors, start, cancel, clear } = useBulkUpload({
    refuse,
    onUploaded: () => {
      refreshQuota();
      refreshPhotos();
    },
    // A single photo opens its Photo screen; several keep the User in the gallery.
    onFinished: (openId) => {
      if (openId !== null) router.push({ pathname: '/photos/[id]', params: { id: openId } });
    },
  });
  const uploading = batch !== null;
  const { breakpoint, contentWidth, margin, galleryColumns: columns, galleryGap: gap } = useLayout();
  // Phones: tiles run edge to edge and Upload is docked at the bottom (design report 5.5, UX-02).
  const docked = breakpoint === 'compact';
  const listWidth = docked ? contentWidth : contentWidth - 2 * margin;
  const tileSize = Math.floor((listWidth - gap * (columns - 1)) / columns);

  const upload = async () => {
    setPickError(null);
    clear();
    setPicking(true);
    try {
      const results = await pickPhotos();
      if (results !== null) await start(results);
    } catch (e) {
      setPickError(e);
    } finally {
      setPicking(false);
    }
  };

  // The web: photos dropped anywhere on the gallery (UX-03), not on a screen opened over it.
  const dropping = useFileDrop((files) => {
    setPickError(null);
    void start(toResults(files.map(assetFromFile)));
  }, focused && limit === null && !uploading && !picking);

  const renderPending = (item: PendingUpload, total: number) => (
    <Tile
      key={`upload-${item.key}`}
      size={tileSize}
      uri={item.uri}
      state="waiting"
      overlay={item.uploading ? <UploadRing /> : null}
      badge={
        item.uploading ? (
          <Badge icon={Upload}>{t('gallery.badge.uploading')}</Badge>
        ) : (
          <Badge icon={Clock}>{t('status.pending')}</Badge>
        )
      }
      accessibilityLabel={t(
        item.uploading ? 'gallery.pendingLabel.uploading' : 'gallery.pendingLabel.queued',
        { position: item.position, total },
      )}
      onPress={() => {}}
    />
  );

  const rows = useMemo(
    () => toRows(photos, columns, batch?.pending ?? [], batch?.total ?? 0),
    [photos, columns, batch],
  );
  const dayTitle = (day: string) => {
    const today = new Date();
    if (day === dayKeyOf(today)) return t('gallery.today');
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    return day === dayKeyOf(yesterday) ? t('gallery.yesterday') : formatDay(day);
  };

  const renderTile = (photo: Photo) => {
    const status = tileStatus(photo);
    const uri = thumbnails[photo.id];
    return (
      <Tile
        key={photo.id}
        size={tileSize}
        uri={uri}
        // No thumbnail URL (the full-size Original is never signed for a tile): a shimmer, except
        // a failed tile, which stays a plain grey well.
        state={uri || status === 'failed' ? TILE_STATE[status] : 'loading'}
        badge={<TileBadge status={status} />}
        accessibilityLabel={t('gallery.tileLabel', {
          date: formatDateTime(photo.created_at),
          status: t(TILE_STATUS_KEY[status]),
        })}
        onPress={() => router.push({ pathname: '/photos/[id]', params: { id: photo.id } })}
      />
    );
  };

  const renderItem = ({ item }: { item: Row }) =>
    item.type === 'pending' ? (
      <View style={{ flexDirection: 'row', gap }}>
        {item.uploads.map((pending) => renderPending(pending, item.total))}
      </View>
    ) : item.type === 'heading' ? (
      <View style={docked ? { paddingHorizontal: margin } : null}>
        <DayHeading title={dayTitle(item.day)} count={String(item.count)} />
      </View>
    ) : (
      <View style={{ flexDirection: 'row', gap }}>{item.photos.map(renderTile)}</View>
    );

  const several = batch !== null && batch.total > 1;
  const uploadButton = several ? (
    <BatchProgress
      label={t('gallery.progress', { position: batch.pending[0].position, total: batch.total })}
      done={batch.total - batch.pending.length}
      total={batch.total}
      cancelLabel={t('gallery.cancelUpload')}
      onCancel={cancel}
    />
  ) : (
    <Button
      label={t('gallery.upload')}
      onPress={upload}
      busy={uploading || picking}
      disabled={limit !== null}
      fill={docked}
    />
  );
  // After a limit stopped a batch, the banner says how many photos were not uploaded.
  const withSkipped = (body: string) =>
    skipped > 0 ? `${t('gallery.quota.skipped', { count: skipped })} ${body}` : body;
  let notice: ReactNode = null;
  if (limit?.code === 'photo_limit_reached') {
    notice = (
      <Notice tone="danger" alert title={t('gallery.quota.photosTitle')}>
        {withSkipped(t('gallery.quota.photosBody'))}
      </Notice>
    );
  } else if (limit) {
    notice = (
      <Notice tone="danger" alert title={t('gallery.quota.dailyTitle')}>
        {withSkipped(
          limit.until === null
            ? t('gallery.quota.dailyBodyNoTime')
            : t('gallery.quota.dailyBody', { time: formatReopening(limit.until, now, dateLocale) }),
        )}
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
  // One refused file is explained by its own reason; several are counted.
  const problem = pickError ?? (errors.length === 1 ? errors[0] : null) ?? error;
  // A batch in flight shows its tiles and progress, never the empty state.
  const empty = !loading && photos.length === 0 && !uploading;

  return (
    <View style={styles.screen}>
      {docked || empty ? null : (
        <View style={[styles.toolbar, { width: contentWidth, paddingHorizontal: margin }]}>
          <View style={several ? styles.progress : styles.action}>
            {uploadButton}
            {several ? null : (
              <Text variant="caption" tone="text3">
                {t('gallery.uploadHint')}
              </Text>
            )}
          </View>
          {notice ? <View style={styles.notice}>{notice}</View> : null}
        </View>
      )}
      {errors.length > 1 ? (
        <View style={[styles.problem, { width: contentWidth, paddingHorizontal: margin }]}>
          <Notice tone="danger" alert>
            {t('gallery.refused', { count: errors.length })}
          </Notice>
        </View>
      ) : null}
      {problem ? (
        <View style={[styles.problem, { width: contentWidth, paddingHorizontal: margin }]}>
          <ErrorMessage error={problem} />
        </View>
      ) : null}
      <FlatList
        key={columns}
        data={rows}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        style={{ width: contentWidth }}
        contentContainerStyle={[styles.list, { gap }, docked ? null : { paddingHorizontal: margin }]}
        ListEmptyComponent={
          loading ? null : (
            <View style={styles.empty}>
              <View style={styles.demo}>
                <BeforeAfter before={demoPair.before} after={demoPair.after} />
              </View>
              <Text variant="title" style={styles.emptyText}>
                {t('gallery.emptyTitle')}
              </Text>
              <Text tone="text2" style={styles.emptyText}>
                {t('gallery.emptyHint')}
              </Text>
              {notice}
              <Button
                label={t('gallery.emptyUpload')}
                onPress={upload}
                busy={uploading || picking}
                disabled={limit !== null}
                fill={false}
              />
            </View>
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
      {dropping ? <DropZone title={t('gallery.drop')} hint={t('gallery.dropHint')} /> : null}
      {docked && !empty ? (
        <UploadDock notice={notice} hint={several ? undefined : t('gallery.uploadHint')}>
          {uploadButton}
        </UploadDock>
      ) : null}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    screen: { flex: 1, alignItems: 'center', backgroundColor: colors.bg },
    toolbar: { paddingVertical: space[4], flexDirection: 'row', alignItems: 'center', gap: space[4] },
    action: { gap: space[1], alignItems: 'flex-start' },
    progress: { flex: 1 },
    notice: { flex: 1 },
    problem: { paddingBottom: space[3] },
    list: { paddingBottom: space[6] },
    empty: { alignItems: 'center', gap: space[3], padding: space[6] },
    demo: { width: '100%', maxWidth: 360, marginBottom: space[2] },
    emptyText: { textAlign: 'center' },
    footer: { padding: space[4], alignItems: 'center' },
  }) satisfies StyleMap;
