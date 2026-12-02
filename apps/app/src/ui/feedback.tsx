import { Ionicons } from '@react-native-vector-icons/ionicons';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isPosError } from '@mockpos/core';
import { Button, TextField, AppText } from './components';
import { Sheet } from './Sheet';
import { colors, font, radius, space, onThemeChange } from './theme';

interface DialogOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** When set, shows a text input and resolves with its value. */
  input?: {
    placeholder?: string;
    required?: boolean;
    initial?: string;
    keyboardType?: 'default' | 'numeric';
  };
}

type Toast = { id: number; message: string; kind: 'success' | 'error' | 'info' };

interface Feedback {
  confirm(opts: Omit<DialogOptions, 'input'>): Promise<boolean>;
  prompt(opts: DialogOptions): Promise<string | null>;
  notify(title: string, message?: string): Promise<void>;
  toast(message: string, kind?: Toast['kind']): void;
  toastError(err: unknown): void;
}

const Ctx = createContext<Feedback | null>(null);

export function errorMessage(err: unknown): string {
  if (isPosError(err)) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}

/** Alert.alert is a no-op on web, so confirmations and toasts use our own cross-platform UI. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<{
    opts: DialogOptions;
    resolve: (v: string | null) => void;
    kind: 'confirm' | 'prompt' | 'alert';
  } | null>(null);
  const [text, setText] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const open = useCallback(
    (kind: 'confirm' | 'prompt' | 'alert', opts: DialogOptions) =>
      new Promise<string | null>((resolve) => {
        setText(opts.input?.initial ?? '');
        setDialog({ opts, resolve, kind });
      }),
    [],
  );

  const close = (value: string | null) => {
    dialog?.resolve(value);
    setDialog(null);
  };

  const toast = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, message, kind }]);
    setTimeout(
      () => setToasts((t) => t.filter((x) => x.id !== id)),
      kind === 'error' ? 5000 : 2800,
    );
  }, []);

  const value = useMemo<Feedback>(
    () => ({
      confirm: async (opts) => (await open('confirm', opts)) !== null,
      prompt: (opts) => open('prompt', opts),
      notify: async (title, message) => {
        await open('alert', { title, message, confirmLabel: 'OK' });
      },
      toast,
      toastError: (err) => toast(errorMessage(err), 'error'),
    }),
    [open, toast],
  );

  const required = dialog?.opts.input?.required !== false;
  const canConfirm = dialog?.kind !== 'prompt' || !required || text.trim().length > 0;

  return (
    <Ctx.Provider value={value}>
      {children}
      <Sheet
        visible={!!dialog}
        onClose={() => close(null)}
        title={dialog?.opts.title ?? ''}
        footer={
          dialog ? (
            <>
              <Button
                title={dialog.opts.confirmLabel ?? 'Confirm'}
                variant={dialog.opts.destructive ? 'danger' : 'primary'}
                disabled={!canConfirm}
                onPress={() => close(dialog.kind === 'prompt' ? text.trim() : 'ok')}
              />
              {dialog.kind !== 'alert' ? (
                <Button
                  title={dialog.opts.cancelLabel ?? 'Cancel'}
                  variant="ghost"
                  onPress={() => close(null)}
                />
              ) : null}
            </>
          ) : null
        }
      >
        {dialog?.opts.message ? <AppText>{dialog.opts.message}</AppText> : null}
        {dialog?.kind === 'prompt' ? (
          <TextField
            autoFocus
            value={text}
            onChangeText={setText}
            placeholder={dialog.opts.input?.placeholder}
            keyboardType={dialog.opts.input?.keyboardType}
          />
        ) : null}
      </Sheet>
      <View pointerEvents="box-none" style={styles.toastHost}>
        {toasts.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
            style={[
              styles.toast,
              {
                backgroundColor:
                  t.kind === 'error'
                    ? colors.danger
                    : t.kind === 'success'
                      ? colors.success
                      : colors.primaryDark,
              },
            ]}
          >
            <Ionicons
              name={
                t.kind === 'error'
                  ? 'alert-circle'
                  : t.kind === 'success'
                    ? 'checkmark-circle'
                    : 'information-circle'
              }
              size={20}
              color={colors.white}
            />
            <Text style={styles.toastText}>{t.message}</Text>
          </Pressable>
        ))}
      </View>
    </Ctx.Provider>
  );
}

export function useFeedback(): Feedback {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider');
  return ctx;
}

const makeStyles = () =>
  StyleSheet.create({
    toastHost: {
      position: 'absolute',
      left: space.lg,
      right: space.lg,
      bottom: space.xl,
      alignItems: 'center',
      gap: space.sm,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.md,
      paddingHorizontal: space.lg,
      borderRadius: radius.md,
      maxWidth: 520,
    },
    toastText: { color: colors.white, fontSize: font.sm, fontWeight: '600', flexShrink: 1 },
  });

let styles = makeStyles();
onThemeChange(() => {
  styles = makeStyles();
});
