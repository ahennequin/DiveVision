import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, ScrollView, View } from 'react-native';

import { BeforeAfter } from '@/components/BeforeAfter';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Notice } from '@/components/Notice';
import { StatusBadge } from '@/components/StatusBadge';
import { Text } from '@/components/Text';
import { Centered, ErrorMessage } from '@/components/ui';
import { useLocale } from '@/i18n/useLanguage';
import { getApi } from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { notifyPhotoDeleted } from '@/lib/photoEvents';
import { isInProgress } from '@/lib/photos';
import { usePhoto } from '@/lib/usePhoto';
import { useTheme, useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { radii, sizes, space, textStyles } from '@/theme/tokens';

export default function PhotoScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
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
        {error ? null : <Text>{t('photo.notFound')}</Text>}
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
        <Text variant="meta" tone="text3">
          {formatDateTime(photo.created_at)}
        </Text>
      </View>

      {photo.status === 'completed' && images.original && images.enhanced ? (
        <BeforeAfter before={images.original} after={images.enhanced} />
      ) : (
        <View style={styles.pending}>
          {/* Photos sit on the dark well in both looks (design report 5.1, UX-13). */}
          <View style={styles.well}>
            {images.original ? (
              <Image
                testID="original-image"
                source={{ uri: images.original }}
                style={styles.original}
                resizeMode="contain"
              />
            ) : null}
          </View>
          {isInProgress(photo) ? (
            <View style={styles.row}>
              <ActivityIndicator color={colors.primary} />
              <Text>{photo.status === 'pending' ? t('photo.waiting') : t('photo.enhancing')}</Text>
            </View>
          ) : null}
          {photo.status === 'failed' ? <Notice tone="danger">{t('photo.failed')}</Notice> : null}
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

const makeStyles = ({ colors }: Theme) =>
  ({
    content: {
      padding: space[4],
      gap: space[4],
      width: '100%',
      maxWidth: sizes.page.wide,
      alignSelf: 'center',
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
    pending: { gap: space[3] },
    well: { borderRadius: radii.card, overflow: 'hidden', backgroundColor: colors.well },
    original: { width: '100%', aspectRatio: 4 / 3 },
    row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
    link: { ...textStyles.bodyStrong, color: colors.accent },
  }) satisfies StyleMap;
