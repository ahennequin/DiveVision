import { Check, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { setLanguage } from '@/i18n';
import { LANGUAGES } from '@/i18n/languages';
import { useLocale } from '@/i18n/useLanguage';
import { useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, shadows, sizes, space } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

const makeStyles = ({ colors }: Theme) =>
  ({
    wrapper: { alignSelf: 'flex-start', gap: space[1] },
    trigger: {
      minHeight: sizes.minTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[2],
      paddingHorizontal: space[3],
      borderRadius: radii.control,
      borderWidth: borderWidths.hairline,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
      cursor: 'pointer',
    },
    flag: { fontSize: sizes.icon.lg },
    list: {
      minWidth: sizes.page.panel / 2,
      borderRadius: radii.control,
      borderWidth: borderWidths.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      boxShadow: shadows.popup,
    },
    item: {
      minHeight: sizes.minTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
      paddingHorizontal: space[3],
      cursor: 'pointer',
    },
    itemSelected: { backgroundColor: colors.surface2 },
    name: { flex: 1 },
  }) satisfies StyleMap;

function Item({
  flag,
  name,
  selected,
  onPress,
  styles,
}: {
  flag: string;
  name: string;
  selected: boolean;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { ringStyle, focusProps } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      onPress={onPress}
      {...focusProps}
      style={[styles.item, selected ? styles.itemSelected : null, ringStyle]}>
      <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
        {flag}
      </Text>
      <Text style={styles.name}>{name}</Text>
      {selected ? <Icon icon={Check} color="accent" /> : null}
    </Pressable>
  );
}

/**
 * The current language's flag with a down arrow; it opens a list of every language (flag, name and
 * a tick on the current one). Choosing one switches the whole interface at once and remembers it
 * on this device.
 */
export function LanguagePicker() {
  const { t } = useTranslation();
  const { language } = useLocale();
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing();
  const [open, setOpen] = useState(false);

  const choose = (code: (typeof LANGUAGES)[number]['code']) => {
    setOpen(false);
    void setLanguage(code);
  };

  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('language.change', { name: language.name })}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        {...focusProps}
        style={[styles.trigger, ringStyle]}>
        <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
          {language.flag}
        </Text>
        <Icon icon={ChevronDown} size="sm" color="text2" />
      </Pressable>
      {open ? (
        <View accessibilityRole="menu" style={styles.list}>
          {LANGUAGES.map((item) => (
            <Item
              key={item.code}
              flag={item.flag}
              name={item.name}
              selected={item.code === language.code}
              onPress={() => choose(item.code)}
              styles={styles}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
