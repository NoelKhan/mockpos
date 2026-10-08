import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, EmptyState } from './components';
import { errorMessage } from './feedback';
import { colors } from './theme';

/** Standard loading / error / retry wrapper so every screen handles failures the same way. */
export function QueryBoundary<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title="Couldn't load"
        message={errorMessage(query.error)}
        action={
          <Button
            title="Retry"
            icon="refresh"
            variant="secondary"
            onPress={() => void query.refetch()}
          />
        }
      />
    );
  }
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}
