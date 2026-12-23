// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

// Colours, type sizes, radii and spacing live in `src/theme/tokens.ts` only (design report,
// section 5). Anywhere else under `src/`, take them from the theme (`useTheme`, `useThemedStyles`
// and the token exports) instead of writing a literal.
const SPACING_PROPERTY =
  '/^(fontSize|lineHeight|letterSpacing|gap|rowGap|columnGap|borderRadius|border(Top|Bottom)(Left|Right)Radius|border(Top|Bottom|Start|End)Radius|padding([A-Z]\\w*)?|margin([A-Z]\\w*)?)$/';
const NON_ZERO_NUMBER = '/^-?(0*[1-9]|0?\\.0*[1-9])/';

const noStyleLiterals = [
  {
    selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
    message: 'No hex colour outside src/theme/tokens.ts: use a colour of the current look (useTheme).',
  },
  {
    selector: "Literal[value=/^(rgb|hsl)a?\\(/i]",
    message: 'No rgb()/hsl() colour outside src/theme/tokens.ts: use a colour of the current look (useTheme).',
  },
  {
    selector: `Property[key.name=${SPACING_PROPERTY}] > Literal[raw=${NON_ZERO_NUMBER}]`,
    message: 'No font size, radius or spacing literal outside src/theme/tokens.ts: use the tokens (space, radii, textStyles).',
  },
  {
    selector: `Property[key.name=${SPACING_PROPERTY}] > UnaryExpression > Literal[raw=${NON_ZERO_NUMBER}]`,
    message: 'No font size, radius or spacing literal outside src/theme/tokens.ts: use the tokens (space, radii, textStyles).',
  },
];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/theme/tokens.ts", "src/api/schema.d.ts"],
    rules: { "no-restricted-syntax": ["error", ...noStyleLiterals] },
  },
]);
