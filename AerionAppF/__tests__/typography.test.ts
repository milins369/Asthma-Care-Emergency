import fs from 'fs';
import path from 'path';
import {FONT_FAMILIES, TYPOGRAPHY} from '../src/theme/typography';

describe('Centralized Aerion Typography rules', () => {
  test('bundles both TTF fonts in assets/fonts and Android assets', () => {
    const root = path.resolve(__dirname, '..');
    expect(
      fs.existsSync(path.join(root, 'assets/fonts/AmazonEmber-Bold.ttf')),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(root, 'assets/fonts/AdobeClean-Regular.ttf')),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          root,
          'android/app/src/main/assets/fonts/AmazonEmber-Bold.ttf',
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          root,
          'android/app/src/main/assets/fonts/AdobeClean-Regular.ttf',
        ),
      ),
    ).toBe(true);
  });

  test('assigns AmazonEmber-Bold to titles/headings/primary buttons and AdobeClean-Regular to body/labels', () => {
    expect(FONT_FAMILIES.title).toBe('AmazonEmber-Bold');
    expect(FONT_FAMILIES.body).toBe('AdobeClean-Regular');

    const titleTokens = [
      TYPOGRAPHY.aqiHeroNumber,
      TYPOGRAPHY.heroDisplay,
      TYPOGRAPHY.heroTitle,
      TYPOGRAPHY.screenHeader,
      TYPOGRAPHY.brandWordmark,
      TYPOGRAPHY.brandWordmarkInline,
      TYPOGRAPHY.sectionTitle,
      TYPOGRAPHY.topicTitle,
      TYPOGRAPHY.cardTitle,
      TYPOGRAPHY.sectionHeadingLabel,
      TYPOGRAPHY.primaryButton,
    ];
    for (const token of titleTokens) {
      expect(token.fontFamily).toBe('AmazonEmber-Bold');
    }

    const bodyTokens = [
      TYPOGRAPHY.sectionLabel,
      TYPOGRAPHY.bodyLarge,
      TYPOGRAPHY.body,
      TYPOGRAPHY.label,
      TYPOGRAPHY.caption,
      TYPOGRAPHY.button,
    ];
    for (const token of bodyTokens) {
      expect(token.fontFamily).toBe('AdobeClean-Regular');
    }
  });
});
