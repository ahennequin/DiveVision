# The client is translated with i18next; error text is written by the client

The interface is available in English and French, through `i18next`, `react-i18next` and
`expo-localization` (the usual Expo choice; no new platform). Resources are typed objects in
`client/src/i18n/`, one file per language, listed in `languages.ts`: adding a language is one
entry there plus a copy of `en.ts`.

The first visit follows the device language (French if French, else English); the picker in the
signed-out footer and on the Account screen overrides it, and the choice is stored on the device
(localStorage on web, the expo-sqlite localStorage on native). Dates use the device's own locale
when it speaks the chosen language (so a US-English device keeps month-first dates), else the
language's default locale (`en-GB`, `fr-FR`).

The API's `detail` sentences are English and not meant for display, so the client never shows
them. `ApiError` carries only the HTTP status, the machine-readable `code` (set on 429s
today) and a refused upload's `Retry-After`; `describeError` picks client-written text by `code`, then status, and a generic line
otherwise. A new server error therefore needs a `code` and a line in each language to be
specific. Supabase auth failures are mapped the same way from their `code`.

`client/__tests__/i18n-test.ts` fails on a key missing in either language. In tests, a `t()` call
for a key no resource defines throws (`client/jest.setup.ts`), and
`client/__tests__/french-screens-test.tsx` renders every screen in French and fails on any English
interface text it shows, which catches a label written as a literal instead of through `t()`.
