import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { StyleSheet } from 'react-native';

import { BeforeAfter } from '@/components/BeforeAfter';

const clipWidth = () => StyleSheet.flatten(screen.getByTestId('before-clip').props.style).width;

async function renderAt(width: number) {
  await render(<BeforeAfter before="https://signed.test/a" after="https://signed.test/b" />);
  await fireEvent(screen.getByTestId('before-after'), 'layout', {
    nativeEvent: { layout: { width, height: 300, x: 0, y: 0 } },
  });
}

it('starts split down the middle', async () => {
  await renderAt(400);
  expect(clipWidth()).toBe(200);
});

it('follows a drag across the image', async () => {
  await renderAt(400);
  const frame = screen.getByTestId('before-after');
  await fireEvent(frame, 'responderGrant', { nativeEvent: { locationX: 100 } });
  expect(clipWidth()).toBe(100);
  await fireEvent(frame, 'responderMove', { nativeEvent: { locationX: 900 } });
  expect(clipWidth()).toBe(400);
});

it('jumps to the whole Original or Enhanced Image from the labels', async () => {
  await renderAt(400);
  await fireEvent.press(screen.getByRole('button', { name: 'Show the original' }));
  expect(clipWidth()).toBe(400);
  await fireEvent.press(screen.getByRole('button', { name: 'Show the enhanced photo' }));
  expect(clipWidth()).toBe(0);
});

it('works as an adjustable control for screen readers', async () => {
  await renderAt(400);
  const frame = screen.getByTestId('before-after');
  await fireEvent(frame, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(clipWidth()).toBe(240);
  expect(frame.props.accessibilityValue).toMatchObject({ now: 60 });
});

it('labels the two sides Original and Enhanced, with no chips under the photo', async () => {
  await renderAt(400);
  expect(screen.getByText('Original')).toBeOnTheScreen();
  expect(screen.getByText('Enhanced')).toBeOnTheScreen();
  expect(screen.queryByText('Split')).toBeNull();
  expect(screen.getAllByRole('button')).toHaveLength(2);
});

describe('reveal', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function renderRevealing(reduced: boolean) {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
    await render(<BeforeAfter before="https://signed.test/a" after="https://signed.test/b" reveal />);
    await fireEvent(screen.getByTestId('before-after'), 'layout', {
      nativeEvent: { layout: { width: 400, height: 300, x: 0, y: 0 } },
    });
  }

  it('starts on the Original, sweeps across and settles in the middle', async () => {
    await renderRevealing(false);
    expect(clipWidth()).toBe(400);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1600);
    });
    expect(clipWidth()).toBe(200);
  });

  it('gives way to the User touching the photo', async () => {
    await renderRevealing(false);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });
    await fireEvent(screen.getByTestId('before-after'), 'responderGrant', { nativeEvent: { locationX: 100 } });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    expect(clipWidth()).toBe(100);
  });

  it('skips the motion with "reduce motion"', async () => {
    await renderRevealing(true);
    expect(clipWidth()).toBe(200);
  });
});
