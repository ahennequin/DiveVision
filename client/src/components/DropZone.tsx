import { CloudUpload } from 'lucide-react-native';
import { View } from 'react-native';

import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, space } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

type Props = { title: string; hint: string };

const makeStyles = ({ colors }: Theme) =>
  ({
    cover: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      padding: space[4],
      backgroundColor: colors.bg,
      opacity: 0.94,
    },
    zone: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: space[2],
      borderWidth: borderWidths.ring,
      borderStyle: 'dashed',
      borderColor: colors.primary,
      borderRadius: radii.card,
    },
    centered: { textAlign: 'center' },
  }) satisfies StyleMap;

/** What covers the web gallery while photos are dragged over it (UX-03). */
export function DropZone({ title, hint }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View testID="drop-zone" pointerEvents="none" style={styles.cover}>
      <View style={styles.zone}>
        <Icon icon={CloudUpload} size="lg" color="primary" />
        <Text variant="heading" style={styles.centered}>
          {title}
        </Text>
        <Text variant="small" tone="text2" style={styles.centered}>
          {hint}
        </Text>
      </View>
    </View>
  );
}
