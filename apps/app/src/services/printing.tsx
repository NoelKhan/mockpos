import { useCallback, useState } from 'react';
import { Platform, Text } from 'react-native';
import { escposFromText, type PrintJob } from '@mockpos/core';
import { AppText, Card } from '../ui/components';
import { useFeedback } from '../ui/feedback';
import { Sheet } from '../ui/Sheet';
import { colors, space } from '../ui/theme';
import { usePos } from './pos';

const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, Menlo, Consolas, monospace',
});

interface Preview {
  title: string;
  text: string;
  bytes: number;
  sentTo: string | null;
}

/**
 * Thermal printing. With a server the job goes to the configured network printer (or the
 * server's virtual printer); without one the app shows exactly what the paper would say.
 */
export function usePrinter() {
  const { api } = usePos();
  const { toast, toastError } = useFeedback();
  const [preview, setPreview] = useState<Preview | null>(null);

  const print = useCallback(
    async (job: PrintJob, text: string, title: string) => {
      const bytes = escposFromText(text, { headlineLines: 1, openDrawer: job.openDrawer }).length;
      if (!api.printDocument) {
        setPreview({ title, text, bytes, sentTo: null });
        return;
      }
      try {
        const result = await api.printDocument(job);
        toast(`Sent to ${result.printer}`, 'success');
        if (result.virtual)
          setPreview({ title, text, bytes: result.bytes, sentTo: result.printer });
      } catch (err) {
        toastError(err);
      }
    },
    [api, toast, toastError],
  );

  return { print, preview, closePreview: () => setPreview(null) };
}

export function PrinterPreviewSheet({
  preview,
  onClose,
}: {
  preview: Preview | null;
  onClose: () => void;
}) {
  return (
    <Sheet visible={!!preview} onClose={onClose} title={preview?.title ?? 'Printer preview'}>
      <AppText variant="caption">
        {preview?.sentTo
          ? `${preview.sentTo} received ${preview.bytes} bytes of ESC/POS. This is what the paper would show.`
          : `No server printer here, so this is a preview of the ${preview?.bytes ?? 0} bytes of ESC/POS a thermal printer would receive.`}
      </AppText>
      <Card style={{ backgroundColor: colors.white, padding: space.lg }}>
        <Text
          selectable
          style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 17, color: '#111' }}
        >
          {preview?.text}
        </Text>
      </Card>
    </Sheet>
  );
}
