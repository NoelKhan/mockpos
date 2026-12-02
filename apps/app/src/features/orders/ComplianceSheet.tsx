import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { View } from 'react-native';
import type { ComplianceStatus } from '@mockpos/core';
import { useCompliance } from '../../hooks/queries';
import { AppText, Badge, Card } from '../../ui/components';
import { QueryBoundary } from '../../ui/QueryBoundary';
import { Sheet } from '../../ui/Sheet';
import { colors, space } from '../../ui/theme';

const ICON: Record<ComplianceStatus, { name: IoniconsIconName; color: string }> = {
  pass: { name: 'checkmark-circle', color: colors.success },
  fail: { name: 'close-circle', color: colors.danger },
  warn: { name: 'warning', color: colors.warning },
  info: { name: 'information-circle', color: colors.info },
};

interface Props {
  orderId: string;
  refundId?: string;
  visible: boolean;
  onClose: () => void;
}

/** Checks the document against the region's tax invoice rules and explains each result. */
export function ComplianceSheet({ orderId, refundId, visible, onClose }: Props) {
  const query = useCompliance(orderId, refundId, visible);
  return (
    <Sheet visible={visible} large onClose={onClose} title="Tax document check">
      <QueryBoundary query={query}>
        {(report) => (
          <View style={{ gap: space.md }}>
            <Card style={{ gap: space.xs }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <AppText variant="heading">{report.documentType}</AppText>
                <Badge
                  label={report.compliant ? 'Compliant' : `${report.failed} to fix`}
                  tone={report.compliant ? 'success' : 'danger'}
                />
              </View>
              <AppText variant="caption">{report.regime}</AppText>
              {report.warnings > 0 ? (
                <AppText variant="caption" color={colors.warning}>
                  {report.warnings} warning{report.warnings === 1 ? '' : 's'}
                </AppText>
              ) : null}
            </Card>
            {report.checks.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: space.sm }}>
                <Ionicons name={ICON[c.status].name} size={22} color={ICON[c.status].color} />
                <View style={{ flex: 1 }}>
                  <AppText bold>{c.label}</AppText>
                  <AppText variant="caption">{c.detail}</AppText>
                </View>
              </View>
            ))}
            <AppText variant="caption" color={colors.textMuted}>
              Training rules based on public guidance. This is not legal or tax advice.
            </AppText>
          </View>
        )}
      </QueryBoundary>
    </Sheet>
  );
}
