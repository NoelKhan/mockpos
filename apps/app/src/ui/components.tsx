import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, font, radius, space, TOUCH, onThemeChange } from './theme';

export type IconName = IoniconsIconName;

function tap() {
  Haptics.selectionAsync().catch(() => undefined);
}

// ---------- Text ----------

type Variant = 'title' | 'heading' | 'body' | 'caption' | 'label';

const textStyles: Record<Variant, TextStyle> = {
  title: { fontSize: font.xxl, fontWeight: '800', color: colors.text },
  heading: { fontSize: font.lg, fontWeight: '700', color: colors.text },
  body: { fontSize: font.md, color: colors.text },
  caption: { fontSize: font.sm, color: colors.textMuted },
  label: {
    fontSize: font.xs,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
};

interface AppTextProps extends TextProps {
  variant?: Variant;
  color?: string;
  bold?: boolean;
  align?: TextStyle['textAlign'];
}

export function AppText({ variant = 'body', color, bold, align, style, ...rest }: AppTextProps) {
  return (
    <Text
      {...rest}
      style={[
        textStyles[variant],
        color ? { color } : null,
        bold ? { fontWeight: '700' } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}

// ---------- Button ----------

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';

const buttonColors: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
  secondary: { bg: colors.surface, fg: colors.primary, border: colors.border },
  danger: { bg: colors.danger, fg: colors.white, border: colors.danger },
  success: { bg: colors.success, fg: colors.white, border: colors.success },
  ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
};

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled,
  loading,
  style,
  testID,
}: ButtonProps) {
  const c = buttonColors[variant];
  const inactive = disabled || loading;
  const height = size === 'lg' ? 56 : size === 'sm' ? 36 : TOUCH + 4;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive }}
      disabled={inactive}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: c.bg,
          borderColor: c.border,
          height,
          opacity: inactive ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 20} color={c.fg} /> : null}
          <Text
            style={{ color: c.fg, fontWeight: '700', fontSize: size === 'lg' ? font.lg : font.md }}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color = colors.primary,
  size = 22,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

// ---------- Surfaces ----------

export function Card({
  children,
  style,
  onPress,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.85 }]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.border,
          marginVertical: space.sm,
        },
        style,
      ]}
    />
  );
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';
const tones: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: colors.surfaceAlt, fg: colors.textMuted },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.infoSoft, fg: colors.info },
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text style={{ color: t.fg, fontSize: font.xs, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  disabled,
  tone,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
  tone?: string;
}) {
  const active = tone ?? colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: active, borderColor: active },
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Text
        style={{
          color: selected ? colors.white : colors.text,
          fontWeight: '600',
          fontSize: font.sm,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; badge?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              tap();
              onChange(o.value);
            }}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text
              style={{
                fontWeight: '700',
                color: selected ? colors.primary : colors.textMuted,
                fontSize: font.sm,
              }}
            >
              {o.label}
              {o.badge ? ` (${o.badge})` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 99,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityLabel="Decrease quantity"
        disabled={value <= min}
        onPress={() => onChange(value - 1)}
        style={[styles.stepBtn, value <= min && { opacity: 0.35 }]}
      >
        <Ionicons name="remove" size={20} color={colors.primary} />
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable
        accessibilityLabel="Increase quantity"
        disabled={value >= max}
        onPress={() => onChange(value + 1)}
        style={[styles.stepBtn, value >= max && { opacity: 0.35 }]}
      >
        <Ionicons name="add" size={20} color={colors.primary} />
      </Pressable>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon: IconName;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={44} color={colors.border} />
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      {message ? (
        <AppText variant="caption" align="center">
          {message}
        </AppText>
      ) : null}
      {action}
    </View>
  );
}

export function Row({
  left,
  right,
  bold,
  muted,
  style,
}: {
  left: ReactNode;
  right: ReactNode;
  bold?: boolean;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const textStyle: TextStyle = {
    fontSize: bold ? font.lg : font.md,
    fontWeight: bold ? '800' : '400',
    color: muted ? colors.textMuted : colors.text,
  };
  return (
    <View style={[styles.row, style]}>
      {typeof left === 'string' ? <Text style={textStyle}>{left}</Text> : left}
      {typeof right === 'string' ? <Text style={textStyle}>{right}</Text> : right}
    </View>
  );
}

// ---------- Inputs ----------

interface FieldProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
}

export function TextField({ label, error, hint, style, ...rest }: FieldProps) {
  return (
    <View style={{ gap: space.xs }}>
      {label ? <AppText variant="label">{label}</AppText> : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        {...rest}
        style={[styles.input, error ? { borderColor: colors.danger } : null, style]}
      />
      {error ? (
        <AppText variant="caption" color={colors.danger}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption">{hint}</AppText>
      ) : null}
    </View>
  );
}

export function FieldLabel({ children }: { children: string }) {
  return (
    <AppText variant="label" style={{ marginBottom: space.xs }}>
      {children}
    </AppText>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
      paddingHorizontal: space.lg,
      borderRadius: radius.md,
      borderWidth: 1,
    },
    iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: space.lg,
    },
    badge: { paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
    chip: {
      minHeight: 40,
      paddingHorizontal: space.lg,
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    segmented: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.md,
      padding: 3,
    },
    segment: {
      flex: 1,
      minHeight: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
    },
    segmentSelected: { backgroundColor: colors.surface },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    stepBtn: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
    stepValue: {
      minWidth: 32,
      textAlign: 'center',
      fontWeight: '800',
      fontSize: font.lg,
      color: colors.text,
    },
    empty: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xxl },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 3,
      gap: space.md,
    },
    input: {
      minHeight: TOUCH + 4,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      paddingHorizontal: space.md,
      fontSize: font.md,
      color: colors.text,
    },
  });

let styles = makeStyles();
onThemeChange(() => {
  styles = makeStyles();
});
