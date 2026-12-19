/* eslint-disable @typescript-eslint/no-var-requires */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * Mengizinkan HTTP lokal (cleartext) khusus pada varian preview/dev untuk pengujian
 * perangkat fisik di jaringan Wi-Fi lokal. Produksi tetap wajib HTTPS.
 */
module.exports = function withCleartextPreview(config) {
  return withAndroidManifest(config, (modConfig) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);
    app.$['android:usesCleartextTraffic'] = 'true';
    return modConfig;
  });
};
