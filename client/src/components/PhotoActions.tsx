import { Download, Share2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppError } from '@/i18n/errors';
import { imageSaver as defaultSaver, type ImageFile, type ImageSaver } from '@/lib/imageSaver';
import { ShareNeedsTap } from '@/lib/imageSaverTypes';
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

/**
 * The Enhanced Image fetched by a Share tap, for the signed URL it came from; `needsTap` while the
 * browser refused to share because that tap expired during the fetch.
 */
type PreparedShare = { url: string; open: () => Promise<void>; needsTap: boolean };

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
  const readyShare = shareFile && prepared?.url === shareFile.url ? prepared : null;

  const share = (file: ImageFile) =>
    run('share', async () => {
      if (readyShare) {
        setPrepared({ ...readyShare, needsTap: false });
        try {
          await readyShare.open();
        } catch (e) {
          throw e instanceof ShareNeedsTap ? new AppError('errors.image.shareFailed') : e;
        }
        return;
      }
      const open = await saver.prepareShare(file);
      setPrepared({ url: file.url, open, needsTap: false });
      try {
        await open();
      } catch (e) {
        if (!(e instanceof ShareNeedsTap)) throw e;
        setPrepared({ url: file.url, open, needsTap: true });
      }
    });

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
          label={readyShare?.needsTap ? t('photo.shareReady') : t('photo.share')}
          variant="alt"
          icon={Share2}
          busy={busy === 'share'}
          disabled={busy !== null}
          onPress={() => void share(shareFile)}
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
