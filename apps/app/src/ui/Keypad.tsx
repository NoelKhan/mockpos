import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, space, onThemeChange } from './theme';

interface KeypadProps {
  onDigit: (d: string) => void;
  onBackspace: () => void;
  /** Optional bottom-left key, e.g. "." for money or "C" for clear. */
  extraKey?: { label: string; onPress: () => void };
  keySize?: number;
}

export function Keypad({ onDigit, onBackspace, extraKey, keySize = 64 }: KeypadProps) {
  const press = (fn: () => void) => () => {
    Haptics.selectionAsync().catch(() => undefined);
    fn();
  };
  const digit = (d: string) => (
    <Pressable
      key={d}
      accessibilityRole="button"
      accessibilityLabel={d}
      onPress={press(() => onDigit(d))}
      style={({ pressed }) => [styles.key, { height: keySize }, pressed && styles.pressed]}
    >
      <Text style={styles.keyText}>{d}</Text>
    </Pressable>
  );
  return (
    <View style={styles.grid}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(digit)}
      {extraKey ? (
        <Pressable
          accessibilityRole="button"
          onPress={press(extraKey.onPress)}
          style={({ pressed }) => [styles.key, { height: keySize }, pressed && styles.pressed]}
        >
          <Text style={styles.keyText}>{extraKey.label}</Text>
        </Pressable>
      ) : (
        <View style={[styles.key, { height: keySize, opacity: 0 }]} />
      )}
      {digit('0')}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Backspace"
        onPress={press(onBackspace)}
        style={({ pressed }) => [styles.key, { height: keySize }, pressed && styles.pressed]}
      >
        <Ionicons name="backspace-outline" size={26} color={colors.text} />
      </Pressable>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.sm,
      width: '100%',
      maxWidth: 360,
      alignSelf: 'center',
    },
    key: {
      width: '31.5%',
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    keyText: { fontSize: font.xl, fontWeight: '700', color: colors.text },
    pressed: { backgroundColor: colors.primarySoft },
  });

let styles = makeStyles();
onThemeChange(() => {
  styles = makeStyles();
});
