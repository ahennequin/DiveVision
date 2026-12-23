import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { StatusBadge } from '@/components/StatusBadge';
import { Button, ErrorMessage, colors } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useLocale } from '@/i18n/useLanguage';
import { useUserId } from '@/lib/auth';
import { pickPhoto } from '@/lib/pickPhoto';
import type { Photo } from '@/lib/photos';
import { useMyPhotos } from '@/lib/useMyPhotos';

const TILE_MIN_WIDTH = 160;

export default function GalleryScreen() {
  const { t } = useTranslation();
  const { formatDateTime } = useLocale();
  const userId = useUserId();
  const router = useRouter();
  const { photos, thumbnails, loading, error, hasMore, loadMore } = useMyPhotos(userId);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.min(5, Math.floor((width - 16) / TILE_MIN_WIDTH)));

  const upload = async () => {
    setUploadError(null);
    try {
      const picked = await pickPhoto();
      if (picked === null) return;
      setUploading(true);
      const created = await getApi().uploadPhoto(picked.file, picked.name);
      router.push({ pathname: '/photos/[id]', params: { id: created.id } });
    } catch (e) {
      setUploadError(e);
    } finally {
      setUploading(false);
    }
  };

  const renderItem = ({ item }: { item: Photo }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('gallery.tileLabel', {
        date: formatDateTime(item.created_at),
        status: t(`status.${item.status}`),
      })}
      onPress={() => router.push({ pathname: '/photos/[id]', params: { id: item.id } })}
      style={[styles.tile, { width: `${100 / columns}%` }]}>
      <View style={styles.thumbnail}>
        {thumbnails[item.id] ? (
          <Image source={{ uri: thumbnails[item.id] }} style={styles.image} resizeMode="cover" />
        ) : null}
      </View>
      <StatusBadge status={item.status} />
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <Button label={t('gallery.upload')} onPress={upload} busy={uploading} />
        <ErrorMessage error={uploadError ?? error} />
      </View>
      <FlatList
        key={columns}
        data={photos}
        keyExtractor={(item) => item.id}
        numColumns={columns}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          loading ? null : (
            <Text style={styles.empty}>{t('gallery.empty')}</Text>
          )
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} style={styles.footer} />
          ) : hasMore ? (
            <View style={styles.footer}>
              <Button label={t('gallery.loadMore')} variant="secondary" onPress={loadMore} />
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  toolbar: { padding: 16, gap: 8 },
  list: { paddingHorizontal: 8, paddingBottom: 24 },
  tile: { padding: 8, gap: 6 },
  thumbnail: {
    aspectRatio: 1,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.border,
  },
  image: { width: '100%', height: '100%' },
  empty: { textAlign: 'center', color: colors.muted, padding: 32 },
  footer: { padding: 16, alignItems: 'center' },
});
