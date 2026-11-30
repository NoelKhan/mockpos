import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

type AppEnv = 'development' | 'preview' | 'production';

const APP_ENV = (process.env.APP_ENV ?? 'development') as AppEnv;
const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

// Each environment installs side by side on a device (distinct bundle id / package name).
const VARIANTS: Record<AppEnv, { name: string; suffix: string; scheme: string }> = {
  development: { name: 'MockPOS Dev', suffix: '.dev', scheme: 'mockpos-dev' },
  preview: { name: 'MockPOS Preview', suffix: '.preview', scheme: 'mockpos-preview' },
  production: { name: 'MockPOS', suffix: '', scheme: 'mockpos' },
};

const variant = VARIANTS[APP_ENV] ?? VARIANTS.development;
// Dev/preview builds may talk to a plain-http server on your LAN; production must use https.
const allowCleartext = APP_ENV !== 'production';
const id = `com.noelkhan.mockpos${variant.suffix}`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: variant.name,
  slug: 'mockpos',
  scheme: variant.scheme,
  version: pkg.version,
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: id,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      ...(allowCleartext ? { NSAppTransportSecurity: { NSAllowsLocalNetworking: true } } : {}),
    },
  },
  android: {
    package: id,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#6F4E37' },
    predictiveBackGestureEnabled: false,
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png' },
  plugins: [
    // One web bundle, as before SDK 58: per-route chunks made the web app and Electron shell slow to start, and an
    // offline till can't fetch a screen's chunk it hasn't loaded yet.
    ['expo-router', { asyncRoutes: { web: false } }],
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', resizeMode: 'contain', backgroundColor: '#6F4E37' },
    ],
    // Without options these add nothing; listed so `expo install` doesn't stop to ask for them.
    'expo-font',
    'expo-sharing',
    'expo-status-bar',
    ...(allowCleartext
      ? ([['expo-build-properties', { android: { usesCleartextTraffic: true } }]] as NonNullable<
          ExpoConfig['plugins']
        >)
      : []),
  ],
  extra: {
    appEnv: APP_ENV,
    // Empty => the app starts in offline demo mode. Set per EAS profile once a server is deployed.
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}),
  },
});
