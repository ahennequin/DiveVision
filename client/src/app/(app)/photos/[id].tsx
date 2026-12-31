import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ImageOff } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  View,
  type GestureResponderEvent,
  type ImageStyle,
  type ViewStyle,
} from "react-native";

import { BeforeAfter } from "@/components/BeforeAfter";
import { Button } from "@/components/Button";
import { EnhancingSweep } from "@/components/EnhancingSweep";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Icon } from "@/components/Icon";
import { Notice } from "@/components/Notice";
import { PhotoActions } from "@/components/PhotoActions";
import { PhotoPager } from "@/components/PhotoPager";
import { StatusBadge } from "@/components/StatusBadge";
import { Text } from "@/components/Text";
import { Centered, ErrorMessage } from "@/components/ui";
import { useLocale } from "@/i18n/useLanguage";
import { getApi } from "@/lib/api";
import { useUserId } from "@/lib/auth";
import { notifyPhotoDeleted } from "@/lib/photoEvents";
import { isInProgress, previewOf, type Neighbours } from "@/lib/photos";
import { swipeDirection, usePhotoNavigation } from "@/lib/usePhotoNavigation";
import { useMyPhotos } from "@/lib/useMyPhotos";
import { useSharedGallery, type GalleryList } from "@/lib/sharedGallery";
import { usePhoto } from "@/lib/usePhoto";
import {
  useTheme,
  useThemedStyles,
  type StyleMap,
  type Theme,
} from "@/theme/ThemeProvider";
import { borderWidths, radii, sizes, space, states } from "@/theme/tokens";
import { useLayout } from "@/theme/useLayout";

/** Photos whose reveal has played in this session: it plays once per Photo (design report 5.9). */
const revealed = new Set<string>();

/**
 * The Photo screen. Previous/next move through the gallery's Photos (the same list and order as the
 * gallery): arrows in the top bar, a horizontal swipe on phones, the arrow keys on the web. Opened
 * from the gallery it reuses the gallery's list; opened from a link it loads the list itself.
 */
export default function PhotoScreen() {
  const shared = useSharedGallery(useUserId());
  return shared ? <Navigable gallery={shared} /> : <ColdNavigable />;
}

function ColdNavigable() {
  const gallery = useMyPhotos(useUserId(), { thumbnails: false });
  return <Navigable gallery={gallery} />;
}

function Navigable({ gallery }: { gallery: GalleryList }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { breakpoint } = useLayout();
  const { photos, hasMore, loading, error, loadMore } = gallery;
  const { neighbours, previous, next } = usePhotoNavigation(photos, id);
  // The position needs the whole gallery ("3 / 12"), so keep paging until it is all here (or a
  // page fails: no retrying in a loop).
  useEffect(() => {
    if (hasMore && !loading && !error) loadMore();
  }, [hasMore, loading, error, loadMore]);

  // A drag that starts anywhere but on the comparison: that claims the touch itself and keeps it,
  // so a swipe on it moves the divider and never reaches here. The start is taken in the capture
  // phase of every press, touch or mouse, without claiming it.
  const touchStart = useRef({ x: 0, y: 0 });
  const swipes = breakpoint === "compact";
  const swipe = !swipes
    ? {}
    : {
        onStartShouldSetResponderCapture: (e: GestureResponderEvent) => {
          touchStart.current = {
            x: e.nativeEvent.pageX,
            y: e.nativeEvent.pageY,
          };
          return false;
        },
        onMoveShouldSetResponder: (e: GestureResponderEvent) => {
          const dx = e.nativeEvent.pageX - touchStart.current.x;
          const dy = e.nativeEvent.pageY - touchStart.current.y;
          return Math.abs(dx) > 16 && Math.abs(dx) > 2 * Math.abs(dy);
        },
        onResponderRelease: (e: GestureResponderEvent) => {
          const direction = swipeDirection(
            e.nativeEvent.pageX - touchStart.current.x,
            e.nativeEvent.pageY - touchStart.current.y,
          );
          if (direction === "next") next();
          else if (direction === "previous") previous();
        },
      };

  return (
    <View
      testID="photo-swipe"
      style={swipes && Platform.OS === "web" ? [fill, webSwipe] : fill}
      {...swipe}
    >
      <PhotoView
        key={id}
        id={id}
        neighbours={neighbours}
        previous={previous}
        next={next}
      />
    </View>
  );
}

const fill = { flex: 1 } as const;
// On the web a horizontal swipe would also trigger the browser's own back/forward gesture; keep
// horizontal gestures for the screen and leave vertical scrolling and pinch-zoom to the browser.
const webSwipe = { touchAction: "pan-y pinch-zoom" } as unknown as ViewStyle;

function PhotoView({
  id,
  neighbours,
  previous,
  next,
}: {
  id: string;
  neighbours: Neighbours | null;
  previous: () => void;
  next: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { formatDateTime } = useLocale();
  const { breakpoint } = useLayout();
  const userId = useUserId();
  const router = useRouter();
  const { photo, images, loading, notFound, error } = usePhoto(userId, id);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  // Decided when the screen opens: a finished Photo opened for the first time, or one still being
  // enhanced that finishes while it is open, plays the reveal.
  const [reveal] = useState(() => !revealed.has(id));
  const showsComparison =
    photo?.status === "completed" && !!images.original && !!images.enhanced;
  useEffect(() => {
    if (showsComparison) revealed.add(id);
  }, [showsComparison, id]);

  // The arrows belong to the top bar; a Photo that is gone has none. Top-bar options outlive the
  // element that set them, so "none" has to be set explicitly.
  const topBar = useMemo(
    () =>
      neighbours && !notFound
        ? {
            headerRight: () => (
              <PhotoPager
                neighbours={neighbours}
                onPrevious={previous}
                onNext={next}
              />
            ),
          }
        : { headerRight: undefined },
    [neighbours, notFound, previous, next],
  );

  const goHome = () =>
    router.canGoBack() ? router.back() : router.replace("/");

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
        <Stack.Screen options={topBar} />
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  if (notFound || photo === null) {
    return (
      <Centered>
        <Stack.Screen options={topBar} />
        <ErrorMessage error={error} />
        {error ? null : (
          <>
            <Icon icon={ImageOff} size="lg" color="text3" />
            <Text variant="title" style={styles.centeredText}>
              {t("photo.notFound")}
            </Text>
            <Text tone="text2" style={styles.centeredText}>
              {t("photo.notFoundHint")}
            </Text>
          </>
        )}
        <View style={styles.notFoundButton}>
          <Button label={t("photo.back")} onPress={() => router.replace("/")} />
        </View>
      </Centered>
    );
  }

  const twoPanes = breakpoint === "expanded";

  // Waiting photos show the Original dimmed, a failed one in greyscale (design report 5.1); a CSS
  // filter string, which React Native parses too and react-native-web passes through.
  const originalFilter = isInProgress(photo)
    ? `brightness(${states.waitingBrightness}) saturate(${states.waitingSaturation})`
    : photo.status === "failed"
      ? `grayscale(1) brightness(${states.failedBrightness})`
      : undefined;

  const stage = showsComparison ? (
    <BeforeAfter
      before={previewOf(images, "original")!}
      after={previewOf(images, "enhanced")!}
      reveal={reveal}
      edgeToEdge={!twoPanes}
    />
  ) : (
    // Photos sit on the dark well in both looks (design report 5.1, UX-13).
    <View style={styles.well}>
      {images.original ? (
        <Image
          testID="original-image"
          source={{ uri: previewOf(images, "original")! }}
          style={[
            styles.original,
            originalFilter ? ({ filter: originalFilter } as ImageStyle) : null,
          ]}
          resizeMode="contain"
        />
      ) : null}
      {photo.status === "processing" ? <EnhancingSweep /> : null}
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
          <Text>
            {photo.status === "pending"
              ? t("photo.waiting")
              : t("photo.enhancing")}
          </Text>
        </View>
      ) : null}
      {isInProgress(photo) && photo.retry_count > 0 ? (
        <Notice tone="warn">{t("photo.retrying")}</Notice>
      ) : null}
      {photo.status === "failed" ? (
        <Notice tone="danger" title={t("photo.failedTitle")} alert>
          {t(`photo.failed.${photo.failure_reason ?? "internal_error"}`)}
        </Notice>
      ) : null}
      <ErrorMessage error={error ?? deleteError} />
      <PhotoActions
        photo={photo}
        images={images}
        originalVariant={photo.status === "failed" ? "alt" : "quiet"}
        trailing={
          <ConfirmButton
            label={t("photo.delete")}
            prompt={t("photo.deletePrompt")}
            confirmLabel={t("photo.deleteConfirm")}
            onConfirm={deletePhoto}
            busy={deleting}
          />
        }
      />
    </>
  );

  const bar = <Stack.Screen options={topBar} />;

  if (twoPanes) {
    return (
      <View style={styles.panes}>
        {bar}
        <ScrollView
          style={styles.stage}
          contentContainerStyle={styles.stageContent}
        >
          <View style={styles.stageInner}>{stage}</View>
        </ScrollView>
        <ScrollView
          style={styles.panel}
          contentContainerStyle={styles.panelContent}
        >
          {details}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {bar}
      {stage}
      <View style={styles.details}>{details}</View>
    </ScrollView>
  );
}

const makeStyles = ({ colors }: Theme) =>
  ({
    content: {
      width: "100%",
      maxWidth: sizes.page.wide,
      alignSelf: "center",
      gap: space[4],
    },
    details: {
      paddingHorizontal: space[4],
      paddingBottom: space[4],
      gap: space[4],
    },
    header: { flexDirection: "row", alignItems: "center", gap: space[3] },
    well: { overflow: "hidden", backgroundColor: colors.well },
    original: { width: "100%", aspectRatio: 4 / 3 },
    row: { flexDirection: "row", alignItems: "center", gap: space[2] },
    panes: { flex: 1, flexDirection: "row", backgroundColor: colors.bg },
    stage: { flex: 1, backgroundColor: colors.well },
    stageContent: {
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: space[8],
    },
    stageInner: {
      width: "100%",
      maxWidth: sizes.page.content,
      borderRadius: radii.card,
      overflow: "hidden",
    },
    panel: {
      flexGrow: 0,
      flexShrink: 0,
      width: sizes.page.panel,
      borderLeftWidth: borderWidths.hairline,
      borderLeftColor: colors.border,
      backgroundColor: colors.bg,
    },
    panelContent: { padding: space[6], gap: space[4] },
    centeredText: { textAlign: "center" },
    notFoundButton: {
      alignSelf: "stretch",
      maxWidth: sizes.page.form,
      width: "100%",
    },
  }) satisfies StyleMap;
