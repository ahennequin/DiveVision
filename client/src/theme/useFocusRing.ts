import { useCallback, useState } from 'react';
import { Platform, type NativeSyntheticEvent, type TargetedEvent, type ViewStyle } from 'react-native';

import { useTheme } from './ThemeProvider';
import { focusRing } from './tokens';

type Options = {
  /** Show the ring for any focus (text fields), not only keyboard focus (buttons, links). */
  always?: boolean;
  /** Draw the ring inside the control's edge, for controls packed edge to edge (gallery tiles). */
  inset?: boolean;
};

/**
 * The 2 px `primary` focus ring with a 2 px offset (design report 5.5). On the web a button shows
 * it only for keyboard focus (`:focus-visible`), so a mouse click leaves no ring; text fields
 * show it whenever focused.
 */
export function useFocusRing({ always = false, inset = false }: Options = {}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const onFocus = useCallback(
    (event: NativeSyntheticEvent<TargetedEvent>) => {
      if (Platform.OS !== 'web') return;
      const target = event?.target as unknown as { matches?: (selector: string) => boolean } | undefined;
      setFocused(always || target?.matches?.(':focus-visible') === true);
    },
    [always],
  );
  const onBlur = useCallback(() => setFocused(false), []);

  const ringStyle: ViewStyle | undefined = focused
    ? {
        outlineStyle: 'solid',
        outlineWidth: focusRing.width,
        outlineOffset: inset ? -(focusRing.offset + focusRing.width) : focusRing.offset,
        outlineColor: colors.primary,
      }
    : undefined;

  return { focused, ringStyle, focusProps: { onFocus, onBlur } };
}
