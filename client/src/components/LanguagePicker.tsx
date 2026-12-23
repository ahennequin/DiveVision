import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { setLanguage } from '@/i18n';
import { LANGUAGES } from '@/i18n/languages';
import { useLocale } from '@/i18n/useLanguage';

import { colors } from './ui';

const DOWN_ARROW = '▾';

/**
 * The current language's flag with a down arrow; it opens a list of every language (flag and
 * name). Choosing one switches the whole interface at once and remembers it on this device.
 */
export function LanguagePicker() {
  const { t } = useTranslation();
  const { language } = useLocale();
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
        style={styles.trigger}>
        <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
          {language.flag}
        </Text>
        <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.arrow}>
          {DOWN_ARROW}
        </Text>
      </Pressable>
      {open ? (
        <View accessibilityRole="menu" style={styles.list}>
          {LANGUAGES.map((item) => (
            <Pressable
              key={item.code}
              accessibilityRole="menuitem"
              accessibilityLabel={item.name}
              accessibilityState={{ selected: item.code === language.code }}
              onPress={() => choose(item.code)}
              style={[styles.item, item.code === language.code && styles.itemSelected]}>
              <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
                {item.flag}
              </Text>
              <Text style={styles.name}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'flex-start', gap: 4 },
  trigger: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  flag: { fontSize: 22 },
  arrow: { color: colors.muted, fontSize: 14 },
  list: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  item: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  itemSelected: { backgroundColor: colors.background },
  name: { color: colors.text, fontSize: 16 },
});
