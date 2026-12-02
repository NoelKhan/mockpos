import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useLayout } from '../hooks/useLayout';
import { AppText } from './components';
import { colors, radius, space, onThemeChange } from './theme';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Wider dialog on large screens (used by editors). */
  large?: boolean;
}

/** Bottom sheet on phones, centred dialog on tablets/desktop. */
export function Sheet({ visible, onClose, title, children, footer, large }: SheetProps) {
  const { isWide, width, height } = useLayout();
  const dialogWidth = Math.min(width - 32, large ? 720 : 520);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, isWide ? styles.center : styles.bottom]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[
            styles.sheet,
            isWide
              ? { width: dialogWidth, borderRadius: radius.lg, maxHeight: height * 0.9 }
              : {
                  width: '100%',
                  borderTopLeftRadius: radius.lg,
                  borderTopRightRadius: radius.lg,
                  maxHeight: height * 0.92,
                },
          ]}
        >
          <View style={styles.header}>
            <AppText variant="heading" style={{ flex: 1 }} numberOfLines={1}>
              {title}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close dialog"
              onPress={onClose}
              hitSlop={10}
            >
              <Ionicons name="close" size={26} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space.lg, gap: space.lg }}
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.overlay },
    center: { alignItems: 'center', justifyContent: 'center' },
    bottom: { justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.bg, overflow: 'hidden' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    footer: {
      padding: space.lg,
      gap: space.sm,
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
  });

let styles = makeStyles();
onThemeChange(() => {
  styles = makeStyles();
});
