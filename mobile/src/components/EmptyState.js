import { StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { colors, space, type } from '../theme';

export function EmptyState({ symbol = 'sparkles', title, message, children }) {
  return (
    <View style={styles.wrap}>
      <Icon name={symbol} size={40} color={colors.gold} style={styles.icon} />
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', padding: space.xxl, gap: space.md },
  icon: { width: 40, height: 40 },
  // Thelorin is kept for night names and the big sentences.
  title: { ...type.title3, color: colors.text, textAlign: 'center' },
  message: { ...type.callout, color: colors.textMuted, textAlign: 'center', lineHeight: 22 }
});
