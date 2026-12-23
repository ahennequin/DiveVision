import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BeforeAfter } from '@/components/BeforeAfter';
import { ConfirmButton } from '@/components/ConfirmButton';
import { StatusBadge } from '@/components/StatusBadge';
import { Centered, ErrorMessage, colors } from '@/components/ui';
import { useLocale } from '@/i18n/useLanguage';
import { getApi } from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { notifyPhotoDeleted } from '@/lib/photoEvents';
import { isInProgress } from '@/lib/photos';
import { usePhoto } from '@/lib/usePhoto';

export default function PhotoScreen() {
  const { t } = useTranslation();
  const { formatDateTime } = useLocale();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useUserId();
  const router = useRouter();
  const { photo, images, loading, notFound, error } = usePhoto(userId, id);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const deletePhoto = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await getApi().deletePhoto(id);
      notifyPhotoDeleted(id);
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    } catch (e) {
      setDeleteError(e);
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  if (notFound || photo === null) {
    return (
      <Centered>
        <ErrorMessage error={error} />
        {error ? null : <Text style={styles.text}>{t('photo.notFound')}</Text>}
        <Link href="/" style={styles.link}>
          {t('photo.back')}
        </Link>
      </Centered>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <StatusBadge status={photo.status} />
        <Text style={styles.muted}>{formatDateTime(photo.created_at)}</Text>
      </View>

      {photo.status === 'completed' && images.original && images.enhanced ? (
        <BeforeAfter before={images.original} after={images.enhanced} />
      ) : (
        <View style={styles.pending}>
          {images.original ? (
            <Image
              testID="original-image"
              source={{ uri: images.original }}
              style={styles.original}
              resizeMode="contain"
            />
          ) : null}
          {isInProgress(photo) ? (
            <View style={styles.row}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.text}>
                {photo.status === 'pending' ? t('photo.waiting') : t('photo.enhancing')}
              </Text>
            </View>
          ) : null}
          {photo.status === 'failed' ? (
            <Text style={styles.text}>{t('photo.failed')}</Text>
          ) : null}
        </View>
      )}

      <ErrorMessage error={error ?? deleteError} />
      <ConfirmButton
        label={t('photo.delete')}
        prompt={t('photo.deletePrompt')}
        confirmLabel={t('photo.deleteConfirm')}
        onConfirm={deletePhoto}
        busy={deleting}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, width: '100%', maxWidth: 752, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pending: { gap: 12 },
  original: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: 8,
    backgroundColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { color: colors.text, fontSize: 15 },
  muted: { color: colors.muted },
  link: { color: colors.primary, fontWeight: '600' },
});
