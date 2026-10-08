import Constants from 'expo-constants';

type AppEnv = 'development' | 'preview' | 'production';

interface Extra {
  appEnv?: AppEnv;
  apiUrl?: string;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

export const ENV = {
  appEnv: extra.appEnv ?? 'development',
  /** Build-time server URL. Empty means "start in offline demo mode". */
  apiUrl: (extra.apiUrl ?? '').replace(/\/+$/, ''),
  version: Constants.expoConfig?.version ?? '0.0.0',
  isProduction: extra.appEnv === 'production',
} as const;

export const ENV_LABEL: Record<AppEnv, string> = {
  development: 'DEV',
  preview: 'PREVIEW',
  production: 'PROD',
};
