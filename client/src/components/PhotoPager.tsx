import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import type { Neighbours } from '@/lib/photos';
import { useThemedStyles, type StyleMap } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

import { IconButton } from './IconButton';
import { Text } from './Text';

type Props = {
  neighbours: Neighbours;
  onPrevious: () => void;
  onNext: () => void;
};

const makeStyles = () =>
  ({
    row: { flexDirection: 'row', alignItems: 'center' },
    position: { paddingHorizontal: space[1] },
  }) satisfies StyleMap;

/** Previous and next arrows around a "3 / 12" position, for the top bar of the Photo screen. */
export function PhotoPager({ neighbours, onPrevious, onNext }: Props) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { position, total, previousId, nextId } = neighbours;
  return (
    <View style={styles.row}>
      <IconButton
        icon={ChevronLeft}
        label={t('photo.previous')}
        onPress={onPrevious}
        disabled={previousId === null}
      />
      <Text
        variant="meta"
        tone="text2"
        style={styles.position}
        accessibilityLabel={t('photo.position', { position, total })}>
        {`${position} / ${total}`}
      </Text>
      <IconButton icon={ChevronRight} label={t('photo.next')} onPress={onNext} disabled={nextId === null} />
    </View>
  );
}
