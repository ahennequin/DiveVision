import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';

import { useTheme, useThemedStyles, type StyleMap, type Theme } from '@/theme/ThemeProvider';
import { borderWidths, radii, sizes, space, textStyles } from '@/theme/tokens';
import { useFocusRing } from '@/theme/useFocusRing';

import { Icon } from './Icon';
import { Text } from './Text';

type Props = Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'onSubmitEditing'
  | 'autoCapitalize'
  | 'autoComplete'
  | 'inputMode'
  | 'placeholder'
  | 'editable'
> & {
  label: string;
  hint?: string;
  /** The error text, already in the current language; shows the field in its error state. */
  error?: string;
  /** A password: hidden, with a show/hide button. */
  password?: boolean;
};

const makeStyles = ({ colors }: Theme) =>
  ({
    wrapper: { gap: space[1] },
    box: {
      minHeight: sizes.field,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radii.control,
      borderWidth: borderWidths.hairline,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
    },
    boxError: { borderColor: colors.dangerSolid },
    input: {
      ...textStyles.body,
      flex: 1,
      minHeight: sizes.field,
      paddingHorizontal: space[3],
      color: colors.text,
      // The focus ring replaces the browser's own outline. A non-`auto` style is needed too:
      // Chrome draws its `outline-style: auto` focus ring whatever the width.
      outlineStyle: 'solid',
      outlineWidth: 0,
    },
    toggle: {
      minWidth: sizes.iconButton,
      minHeight: sizes.iconButton,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.control,
    },
  }) satisfies StyleMap;

/** Design report 5.8: label above, 1 px outline on a `surface` fill, focus ring, error, hint. */
export function Field({ label, hint, error, password, ...input }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { ringStyle, focusProps } = useFocusRing({ always: true });
  const toggleRing = useFocusRing();
  const [shown, setShown] = useState(false);
  const hidden = password === true && !shown;
  return (
    <View style={styles.wrapper}>
      <Text variant="small" tone="text2">
        {label}
      </Text>
      <View style={[styles.box, error ? styles.boxError : null, ringStyle]}>
        <TextInput
          {...input}
          {...focusProps}
          accessibilityLabel={label}
          placeholderTextColor={colors.text3}
          secureTextEntry={hidden}
          autoCorrect={false}
          style={styles.input}
        />
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? t('field.hidePassword') : t('field.showPassword')}
            onPress={() => setShown(!shown)}
            {...toggleRing.focusProps}
            style={[styles.toggle, toggleRing.ringStyle]}>
            <Icon icon={shown ? EyeOff : Eye} color="text2" />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="caption" tone="dangerText">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="text3">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
