import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import SignedInLayout from '@/app/(app)/_layout';

/*
 * The signed-in top bar (the Stack's `header`). The Photo screen puts its previous/next pager in
 * `headerRight`; it must show however the Photo was opened, including from a link or after a web
 * reload, when the stack has no back entry (C13: "arrows in the top bar" on the Photo screen).
 */

type HeaderProps = {
  options: { title?: string; headerRight?: (props: { canGoBack: boolean }) => ReactNode };
  back?: { title: string };
  navigation: { goBack: () => void };
};
let header: (props: HeaderProps) => ReactNode = () => null;

jest.mock('expo-router', () => ({
  ...require('@/test-utils/mockRouter').mockExpoRouter,
  Stack: Object.assign(
    ({ screenOptions }: { screenOptions: { header: typeof header } }) => {
      header = screenOptions.header;
      return null;
    },
    { Screen: () => null },
  ),
}));

const pager = () => <Text>2 / 3</Text>;
const navigation = { goBack: jest.fn() };

beforeEach(async () => {
  await render(<SignedInLayout />);
});

it('shows a screen’s pager when the Photo was opened from the gallery', async () => {
  await render(<>{header({ options: { title: 'Photo', headerRight: pager }, back: { title: 'My photos' }, navigation })}</>);
  expect(screen.getByText('2 / 3')).toBeOnTheScreen();
});

it('shows a screen’s pager when the Photo was opened directly (no back entry)', async () => {
  await render(<>{header({ options: { title: 'Photo', headerRight: pager }, navigation })}</>);
  expect(screen.getByText('2 / 3')).toBeOnTheScreen();
});

it('keeps the Account button on the gallery, which sets no top-bar control', async () => {
  await render(<>{header({ options: { title: 'My photos' }, navigation })}</>);
  expect(screen.getByRole('button', { name: 'Account' })).toBeOnTheScreen();
});
