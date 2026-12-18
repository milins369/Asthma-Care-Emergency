# Aerion Custom Fonts

Place the licensed font files in this directory with the exact filenames below:

- `AmazonEmber-Bold.ttf`
- `AdobeClean-Regular.ttf`

After placing the font files, link them to Android and iOS native bundles by running:

```bash
npx react-native-asset
```

On Android, files are copied to `android/app/src/main/assets/fonts/`.
On iOS, `Info.plist` is already configured with `UIAppFonts` referencing both font filenames.
