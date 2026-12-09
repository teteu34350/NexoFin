import { createAppleSplashScreens, defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Gera ícones e splash screens do iOS a partir de public/logo-source.svg:
//   npx pwa-assets-generator
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.3, resizeOptions: { background: '#0B0D12' } },
    apple: { ...minimal2023Preset.apple, padding: 0.3, resizeOptions: { background: '#0B0D12' } },
    appleSplashScreens: createAppleSplashScreens(
      {
        padding: 0.55,
        resizeOptions: { background: '#0B0D12', fit: 'contain' },
        linkMediaOptions: { log: true, addMediaScreen: true, basePath: './splash/', xhtml: false },
        png: { compressionLevel: 9, quality: 60 },
        name: (landscape, size, dark) => `splash/apple-splash-${landscape ? 'landscape' : 'portrait'}-${dark ? 'dark-' : ''}${size.width}x${size.height}.png`,
      },
      ['iPhone 15 Pro Max', 'iPhone 15 Pro', 'iPhone 14 Plus', 'iPhone 13 mini', 'iPhone SE 4"', 'iPhone 8 Plus', 'iPhone 8', 'iPad Air 10.9"', 'iPad Pro 12.9"'],
    ),
  },
  images: ['public/logo-source.svg'],
});
