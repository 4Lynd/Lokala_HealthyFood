import type { ConfigContext, ExpoConfig } from 'expo/config';

type CourierVariant = 'courier-dev' | 'courier-preview' | 'courier';

function resolveVariant(raw: string | undefined): CourierVariant {
  if (raw === 'courier-dev' || raw === 'development') return 'courier-dev';
  if (raw === 'courier-preview' || raw === 'preview') return 'courier-preview';
  return 'courier';
}

const VARIANT_META: Record<CourierVariant, { name: string; androidPackage: string }> = {
  'courier-dev': {
    name: 'Lokala Kurir (Dev)',
    androidPackage: 'id.lokala.courier.dev',
  },
  'courier-preview': {
    name: 'Lokala Kurir (Preview)',
    androidPackage: 'id.lokala.courier.preview',
  },
  courier: {
    name: 'Lokala Kurir',
    androidPackage: 'id.lokala.courier',
  },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = resolveVariant(process.env.APP_VARIANT);
  const meta = VARIANT_META[variant];
  const googleMapsAndroidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '';

  return {
    ...config,
    name: meta.name,
    slug: 'lokala-courier',
    owner: 'lynd',
    version: '0.1.0',
    platforms: ['android'],
    orientation: 'portrait',
    icon: './assets/icon.png',
    scheme: 'lokala-courier',
    userInterfaceStyle: 'light',
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#FBF8F1',
    },
    assetBundlePatterns: ['**/*'],
    android: {
      package: meta.androidPackage,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#1F4D3A',
      },
      config: {
        googleMaps: {
          apiKey: googleMapsAndroidKey,
        },
      },
    },
    plugins: [
      ...(variant !== 'courier' ? ['./plugins/withCleartextPreview'] : []),
      'expo-router',
      'expo-font',
      'expo-secure-store',
      [
        'expo-image-picker',
        {
          cameraPermission:
            'Izinkan kamera untuk mengambil foto bukti pengantaran makanan.',
          microphonePermission: false,
        },
      ],
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'Izinkan lokasi saat aplikasi terbuka selama trip pengantaran aktif.',
          isAndroidBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: false,
        },
      ],
    ],
    extra: {
      appVariant: variant,
      apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
      allowLocalHttp: process.env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP === 'true',
      eas: {
        projectId: 'aafd6f59-0e1b-4aac-823a-8ef2e73b2917',
      },
    },
  };
};
