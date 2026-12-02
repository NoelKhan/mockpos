import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Text, View } from 'react-native';
import { useLink, useOutbox } from '../services/outbox';
import { colors, font, space } from './theme';

/** Shown while the server is unreachable or queued actions are waiting to sync. */
export function ConnectionBanner() {
  const online = useLink((s) => s.online);
  const waiting = useOutbox((s) => s.ops.length);
  if (online && waiting === 0) return null;
  const message = online
    ? `Syncing ${waiting} change${waiting === 1 ? '' : 's'}…`
    : `Offline: showing saved menu${waiting ? `, ${waiting} change${waiting === 1 ? '' : 's'} waiting to sync` : ''}. Sales need a connection.`;
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        backgroundColor: online ? colors.info : colors.danger,
      }}
    >
      <Ionicons name={online ? 'sync' : 'cloud-offline'} size={16} color={colors.white} />
      <Text style={{ color: colors.white, fontSize: font.sm, fontWeight: '600', flex: 1 }}>
        {message}
      </Text>
    </View>
  );
}
