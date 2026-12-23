import { useLocalSearchParams, useRouter } from 'expo-router';
import { ImageOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, ScrollView, View, type ImageStyle } from 'react-native';

import { BeforeAfter } from '@/components/BeforeAfter';
import { Button } from '@/components/Button';
import { EnhancingSweep } from '@/components/EnhancingSweep';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { PhotoActions } from '@/components/PhotoActions';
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
import { borderWidths, radii, sizes, space, states } from '@/theme/tokens';
import { useLayout } from '@/theme/useLayout';

/** Photos whose reveal has played in this session: it plays once per Photo (design report 5.9). */
const revealed = new Set<string>();

export default function PhotoScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { formatDateTime } = useLocale();
  const { breakpoint } = useLayout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useUserId();
  const router = useRouter();
  const { photo, images, loading, notFound, error } = usePhoto(userId, id);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  // Decided when the screen opens: a finished Photo opened for the first time, or one still being
  // enhanced that finishes while it is open, plays the reveal.
  const [reveal] = useState(() => !revealed.has(id));
  const showsComparison = photo?.status === 'completed' && !!images.original && !!images.enhanced;
  useEffect(() => {
    if (showsComparison) revealed.add(id);
  }, [showsComparison, id]);

  const goHome = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const deletePhoto = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await getApi().deletePhoto(id);
      notifyPhotoDeleted(id);
      goHome();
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
        {error ? null : (
          <>
            <Icon icon={ImageOff} size="lg" color="text3" />
            <Text variant="title" style={styles.centeredText}>
              {t('photo.notFound')}
            </Text>
            <Text tone="text2" style={styles.centeredText}>
              {t('photo.notFoundHint')}
            </Text>
          </>
        )}
        <View style={styles.notFoundButton}>
          <Button label={t('photo.back')} onPress={() => router.replace('/')} />
        </View>
      </Centered>
    );
  }

  const twoPanes = breakpoint === 'expanded';

  // Waiting photos show the Original dimmed, a failed one in greyscale (design report 5.1); a CSS
  // filter string, which React Native parses too and react-native-web passes through.
  const originalFilter = isInProgress(photo)
    ? `brightness(${states.waitingBrightness}) saturate(${states.waitingSaturation})`
    : photo.status === 'failed'
      ? `grayscale(1) brightness(${states.failedBrightness})`
      : undefined;

  const stage = showsComparison ? (
    <BeforeAfter
      before={images.original!}
      after={images.enhanced!}
      reveal={reveal}
      edgeToEdge={!twoPanes}
    />
  ) : (
    // Photos sit on the dark well in both looks (design report 5.1, UX-13).
    <View style={styles.well}>
      {images.original ? (
        <Image
          testID="original-image"
          source={{ uri: images.original }}
          style={[styles.original, originalFilter ? ({ filter: originalFilter } as ImageStyle) : null]}
          resizeMode="contain"
        />
      ) : null}
      {photo.status === 'processing' ? <EnhancingSweep /> : null}
    </View>
  );

  const details = (
    <>
      <View style={styles.header}>
        <StatusBadge status={photo.status} />
        <Text variant="meta" tone="text3">
          {formatDateTime(photo.created_at)}
        </Text>
      </View>
      {isInProgress(photo) ? (
        <View style={styles.row}>
          <ActivityIndicator color={colors.primary} />
          <Text>{photo.status === 'pending' ? t('photo.waiting') : t('photo.enhancing')}</Text>
        </View>
      ) : null}
      {isInProgress(photo) && photo.retry_count > 0 ? (
        <Notice tone="warn">{t('photo.retrying')}</Notice>
      ) : null}
      {photo.status === 'failed' ? (
        <Notice tone="danger" title={t('photo.failedTitle')} alert>
          {t(`photo.failed.${photo.failure_reason ?? 'internal_error'}`)}
        </Notice>
      ) : null}
      <ErrorMessage error={error ?? deleteError} />
      <PhotoActions
        photo={photo}
        images={images}
        originalVariant={photo.status === 'failed' ? 'alt' : 'quiet'}
        trailing={
          <ConfirmButton
            label={t('photo.delete')}
            prompt={t('photo.deletePrompt')}
            confirmLabel={t('photo.deleteConfirm')}
            onConfirm={deletePhoto}
            busy={deleting}
          />
        }
      />
    </>
  );

  if (twoPanes) {
    return (
      <View style={styles.panes}>
        <ScrollView style={styles.stage} contentContainerStyle={styles.stageContent}>
          <View style={styles.stageInner}>{stage}</View>
        </ScrollView>
        <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent}>
          {details}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {stage}
      <View style={styles.details}>{details}</View>
    </ScrollView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    content: { width: '100%', maxWidth: sizes.page.wide, alignSelf: 'center', gap: space[4] },
    details: { paddingHorizontal: space[4], paddingBottom: space[4], gap: space[4] },
    header: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
    well: { overflow: 'hidden', backgroundColor: colors.well },
    original: { width: '100%', aspectRatio: 4 / 3 },
    row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
    panes: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
    stage: { flex: 1, backgroundColor: colors.well },
    stageContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space[8] },
    stageInner: { width: '100%', maxWidth: sizes.page.content, borderRadius: radii.card, overflow: 'hidden' },
    panel: {
      flexGrow: 0,
      flexShrink: 0,
      width: sizes.page.panel,
      borderLeftWidth: borderWidths.hairline,
      borderLeftColor: colors.border,
      backgroundColor: colors.bg,
    },
    panelContent: { padding: space[6], gap: space[4] },
    centeredText: { textAlign: 'center' },
    notFoundButton: { alignSelf: 'stretch', maxWidth: sizes.page.form, width: '100%' },
  }) satisfies StyleMap;
