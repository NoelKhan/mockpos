import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, ScrollView, Text, View } from 'react-native';
import { renderInvoiceHtml, renderInvoiceText } from '@mockpos/core';
import { useInvoice } from '../../src/hooks/queries';
import { useLayout } from '../../src/hooks/useLayout';
import { printInvoice, shareInvoicePdf, shareText } from '../../src/services/print';
import { AppText, Badge, Button } from '../../src/ui/components';
import { useFeedback } from '../../src/ui/feedback';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import { colors, radius, space } from '../../src/ui/theme';

const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, Menlo, Consolas, monospace',
});

export default function InvoiceScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const { isWide } = useLayout();
  const { toast, toastError } = useFeedback();
  const query = useInvoice(id);

  const guard = (fn: () => Promise<unknown>) => () => {
    fn().catch(toastError);
  };

  return (
    <QueryBoundary query={query}>
      {(invoice) => {
        const text = renderInvoiceText(invoice);
        const tone =
          invoice.status === 'PAID'
            ? 'success'
            : invoice.status === 'UNPAID'
              ? 'warning'
              : 'danger';
        return (
          <ScrollView
            contentContainerStyle={{ padding: space.lg, gap: space.lg, alignItems: 'center' }}
          >
            {fresh ? (
              <View style={{ alignItems: 'center', gap: space.xs }}>
                <Text style={{ fontSize: 40 }}>✅</Text>
                <AppText variant="heading">Payment complete</AppText>
              </View>
            ) : null}
            <Badge label={invoice.status} tone={tone} />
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
                onPress={guard(() => printInvoice(renderInvoiceHtml(invoice)))}
              />
              <Button
                style={{ flex: 1 }}
                title="Save PDF"
                icon="share-outline"
                variant="secondary"
                onPress={guard(() => shareInvoicePdf(renderInvoiceHtml(invoice), invoice.number))}
              />
              <Button
                style={{ flex: 1 }}
                title={Platform.OS === 'web' ? 'Copy text' : 'Send text'}
                icon="copy-outline"
                variant="secondary"
                onPress={guard(async () => {
                  const result = await shareText(text, invoice.number);
                  if (result === 'copied') toast('Receipt copied to clipboard', 'success');
                })}
              />
            </View>
            <View style={{ width: '100%', maxWidth: 420, gap: space.sm }}>
              {fresh ? (
                <Button
                  title="New sale"
                  size="lg"
                  icon="add-circle-outline"
                  onPress={() => router.replace('/')}
                />
              ) : null}
              <Button
                title={fresh ? 'View order' : 'Open order'}
                variant="ghost"
                onPress={() => router.push(`/order/${id}`)}
              />
            </View>
          </ScrollView>
        );
      }}
    </QueryBoundary>
  );
}
