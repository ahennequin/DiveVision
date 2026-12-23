import { Download, Share2 } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { imageSaver as defaultSaver, type ImageSaver } from '@/lib/imageSaver';
import { photoFilename } from '@/lib/photoFilename';
import type { Photo, PhotoImages } from '@/lib/photos';
import { space } from '@/theme/tokens';

import { Button } from './Button';
import { ErrorMessage } from './ui';

type Props = {
  photo: Photo;
  images: PhotoImages;
  /** Shown at the end of the quiet row, after "Download the original" (Delete). */
  trailing?: ReactNode;
  /** How "Download the original" looks: a quiet link by default, a full `alt` button when it is the main way out (failed). */
  originalVariant?: 'quiet' | 'alt';
  /** The platform's save and share; the web one by default. */
  saver?: ImageSaver;
};

type Action = 'download' | 'share' | 'original';

/** The Enhanced Image fetched ahead of a Share tap, for the signed URL it came from. */
type PreparedShare = { url: string; open: () => Promise<void> } | { url: string; error: unknown };

/**
 * What a User can do with a Photo's images (design report 7, C3): Download (primary) and Share
 * (alt) for the Enhanced Image, once the Photo is `completed`, and "Download the original" as a
 * quiet link whatever the status. Saving goes through `ImageSaver`, so the web and (later) the
 * native camera roll and share sheet differ only in that implementation.
 */
export function PhotoActions({ photo, images, trailing, originalVariant = 'quiet', saver = defaultSaver }: Props) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [prepared, setPrepared] = useState<PreparedShare | null>(null);
  const [shareAttempt, setShareAttempt] = useState(0);

  const run = async (action: Action, perform: () => Promise<void>) => {
    setBusy(action);
    setError(null);
    try {
      await perform();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const enhanced = photo.status === 'completed' ? images.enhanced : null;
  const original = images.original;
  const enhancedFile = enhanced ? { url: enhanced, filename: photoFilename(photo, 'enhanced') } : null;
  const originalFile = original ? { url: original, filename: photoFilename(photo, 'original') } : null;
  const shareFile = enhancedFile && saver.canShare ? enhancedFile : null;
  const shareUrl = shareFile?.url;
  const shareName = shareFile?.filename;

  useEffect(() => {
    if (!shareUrl || !shareName) return;
    let live = true;
    saver.prepareShare({ url: shareUrl, filename: shareName }).then(
      (open) => live && setPrepared({ url: shareUrl, open }),
      (e: unknown) => live && setPrepared({ url: shareUrl, error: e }),
    );
    return () => {
      live = false;
    };
  }, [saver, shareUrl, shareName, shareAttempt]);

  const readyShare = prepared?.url === shareUrl ? prepared : null;
  const share = () => {
    if (!readyShare) return;
    if ('open' in readyShare) {
      void run('share', readyShare.open);
      return;
    }
    setError(readyShare.error);
    setPrepared(null);
    setShareAttempt((n) => n + 1);
  };

  return (
    <View style={styles.column}>
      {enhancedFile && saver.canDownload ? (
        <Button
          label={t('photo.download')}
          icon={Download}
          busy={busy === 'download'}
          disabled={busy !== null}
          onPress={() => void run('download', () => saver.download(enhancedFile))}
        />
      ) : null}
      {shareFile ? (
        <Button
          label={t('photo.share')}
          variant="alt"
          icon={Share2}
          busy={busy === 'share' || !readyShare}
          disabled={busy !== null}
          onPress={share}
        />
      ) : null}
      {originalFile && saver.canDownload && originalVariant === 'alt' ? (
        <Button
          label={t('photo.downloadOriginal')}
          variant="alt"
          icon={Download}
          busy={busy === 'original'}
          disabled={busy !== null}
          onPress={() => void run('original', () => saver.download(originalFile))}
        />
      ) : null}
      <ErrorMessage error={error} />
      <View style={styles.links}>
        {originalFile && saver.canDownload && originalVariant === 'quiet' ? (
          <Button
            label={t('photo.downloadOriginal')}
            variant="quiet"
            size="compact"
            fill={false}
            busy={busy === 'original'}
            disabled={busy !== null}
            onPress={() => void run('original', () => saver.download(originalFile))}
          />
        ) : null}
        {trailing}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: space[3] },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space[2] },
});
