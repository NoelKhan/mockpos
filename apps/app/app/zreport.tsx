import { useLocalSearchParams } from 'expo-router';
import { Platform, ScrollView, Text, View } from 'react-native';
import { renderZReportHtml, renderZReportText } from '@mockpos/core';
import { useZReport } from '../src/hooks/queries';
import { useLayout } from '../src/hooks/useLayout';
import { printInvoice, shareInvoicePdf, shareText } from '../src/services/print';
import { PrinterPreviewSheet, usePrinter } from '../src/services/printing';
import { AppText, Badge, Button } from '../src/ui/components';
import { useFeedback } from '../src/ui/feedback';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { colors, radius, space } from '../src/ui/theme';

const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, Menlo, Consolas, monospace',
});

/** End-of-day report: sales, tax, refunds, drawer variance and the invoice number sequence. */
export default function ZReportScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const { isWide } = useLayout();
  const { toast, toastError } = useFeedback();
  const query = useZReport(date);
  const printer = usePrinter();
  const guard = (fn: () => Promise<unknown>) => () => {
    fn().catch(toastError);
  };

  return (
    <QueryBoundary query={query}>
      {(z) => {
        const text = renderZReportText(z);
        return (
          <ScrollView
            contentContainerStyle={{ padding: space.lg, gap: space.lg, alignItems: 'center' }}
          >
            <Badge
              label={
                z.invoices.missing.length === 0
                  ? 'Invoice sequence complete'
                  : 'Gaps in invoice numbers'
              }
              tone={z.invoices.missing.length === 0 ? 'success' : 'danger'}
            />
            <View
              style={{
                backgroundColor: colors.white,
                padding: space.lg,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.border,
                maxWidth: '100%',
              }}
            >
              <Text
                selectable
                style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 17, color: '#111' }}
              >
                {text}
              </Text>
            </View>
            <View
              style={{
                width: '100%',
                maxWidth: 520,
                gap: space.sm,
                flexDirection: isWide ? 'row' : 'column',
              }}
            >
              <Button
                style={{ flex: 1 }}
                title="Print"
                icon="print-outline"
                variant="secondary"
                onPress={guard(() => printInvoice(renderZReportHtml(z)))}
              />
              <Button
                style={{ flex: 1 }}
                title="Save PDF"
                icon="share-outline"
                variant="secondary"
                onPress={guard(() => shareInvoicePdf(renderZReportHtml(z), `Z-report-${z.date}`))}
              />
              <Button
                style={{ flex: 1 }}
                title="Thermal"
                icon="receipt-outline"
                variant="secondary"
                onPress={guard(() =>
                  printer.print({ kind: 'z_report', date: z.date }, text, `Z report ${z.date}`),
                )}
              />
              <Button
                style={{ flex: 1 }}
                title={Platform.OS === 'web' ? 'Copy text' : 'Send text'}
                icon="copy-outline"
                variant="secondary"
                onPress={guard(async () => {
                  const result = await shareText(text, `Z report ${z.date}`);
                  if (result === 'copied') toast('Report copied to clipboard', 'success');
                })}
              />
            </View>
            <AppText variant="caption" align="center">
              Credit notes and invoices are numbered without gaps for each trading day.
            </AppText>
            <PrinterPreviewSheet preview={printer.preview} onClose={printer.closePreview} />
          </ScrollView>
        );
      }}
    </QueryBoundary>
  );
}
