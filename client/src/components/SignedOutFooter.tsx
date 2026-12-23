import { StyleSheet, View } from 'react-native';

import { LanguagePicker } from './LanguagePicker';

/** The footer of the signed-out screens: the language picker (legal links join it later). */
export function SignedOutFooter() {
  return (
    <View style={styles.footer}>
      <LanguagePicker />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { width: '100%', maxWidth: 420, alignSelf: 'center', paddingTop: 16 },
});
