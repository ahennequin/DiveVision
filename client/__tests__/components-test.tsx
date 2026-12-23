import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { Camera } from 'lucide-react-native';

import { AppBar } from '@/components/AppBar';
import { Badge } from '@/components/Badge';
import { BeforeAfter } from '@/components/BeforeAfter';
import { Button, type ButtonVariant } from '@/components/Button';
import { Card, Row, RowGroup } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { ConfirmButton } from '@/components/ConfirmButton';
import { DayHeading } from '@/components/DayHeading';
import { Field } from '@/components/Field';
import { Footer } from '@/components/Footer';
import { IconButton } from '@/components/IconButton';
import { LanguagePicker } from '@/components/LanguagePicker';
import { LogoMark, Wordmark } from '@/components/Logo';
import { Notice } from '@/components/Notice';
import { StatusBadge } from '@/components/StatusBadge';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import { Tile } from '@/components/Tile';
import { UploadDock } from '@/components/UploadDock';
import { colorsOf, flat, renderIn, SCHEMES } from '@/test-utils/renderThemed';

jest.mock('expo-router', () => require('@/test-utils/mockRouter').mockExpoRouter);

const noop = () => {};

describe.each(SCHEMES)('shared components in the %s look', (scheme) => {
  const c = colorsOf(scheme);

  it('Text takes its colour from the look', async () => {
    await renderIn(scheme, <Text>Hello</Text>);
    expect(flat(screen.getByText('Hello').props.style).color).toBe(c.text);
  });

  it.each<[ButtonVariant, string, string]>([
    ['primary', 'backgroundColor', c.primary],
    ['alt', 'backgroundColor', c.alt],
    ['danger', 'backgroundColor', c.dangerSolid],
    ['ghost', 'borderColor', c.borderStrong],
  ])('Button %s', async (variant, property, expected) => {
    await renderIn(scheme, <Button label="Go" variant={variant} onPress={noop} />);
    expect(flat(screen.getByRole('button', { name: 'Go' }).props.style)[property]).toBe(expected);
  });

  it('Button handles press, busy and disabled', async () => {
    const onPress = jest.fn();
    await renderIn(scheme, <Button label="Go" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Button ignores presses while busy or disabled', async () => {
    const onPress = jest.fn();
    await renderIn(
      scheme,
      <>
        <Button label="Busy" busy onPress={onPress} />
        <Button label="Off" disabled onPress={onPress} />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Busy' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Busy' })).toBeBusy();
  });

  it('IconButton has its accessible name', async () => {
    await renderIn(scheme, <IconButton icon={Camera} label="Camera" onPress={noop} />);
    expect(screen.getByRole('button', { name: 'Camera' })).toBeOnTheScreen();
  });

  it('Field shows label, hint, error and the password toggle', async () => {
    const onChangeText = jest.fn();
    await renderIn(
      scheme,
      <>
        <Field label="Email" hint="We never share it" value="" onChangeText={onChangeText} />
        <Field label="Password" password error="Too short" value="secret" onChangeText={noop} />
      </>,
    );
    expect(screen.getByText('Email')).toBeOnTheScreen();
    expect(screen.getByText('We never share it')).toBeOnTheScreen();
    expect(flat(screen.getByText('Too short').props.style).color).toBe(c.dangerText);
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.c');
    expect(onChangeText).toHaveBeenCalledWith('a@b.c');
  });

  it('Checkbox and Switch toggle', async () => {
    const onChange = jest.fn();
    await renderIn(
      scheme,
      <>
        <Checkbox label="I agree" checked={false} onChange={onChange} />
        <Switch label="Send reports" value onValueChange={onChange} />
      </>,
    );
    await fireEvent.press(screen.getByRole('checkbox', { name: 'I agree' }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('switch', { name: 'Send reports' })).toBeChecked();
    await fireEvent.press(screen.getByRole('switch', { name: 'Send reports' }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ['warn', 'warnBg', 'warnText'],
    ['danger', 'dangerBg', 'dangerText'],
    ['ok', 'okBg', 'okText'],
  ] as const)('Notice %s', async (tone, background, text) => {
    await renderIn(scheme, <Notice tone={tone} title="Title">Body text</Notice>);
    expect(flat(screen.getByText('Body text').props.style).color).toBe(c[text]);
    expect(flat(screen.getByText('Title').props.style).color).toBe(c[text]);
    expect(
      StyleSheet.flatten(screen.getByText('Body text').parent?.parent?.props.style).backgroundColor,
    ).toBe(c[background]);
  });

  it('Notice has a slim form and an alert role', async () => {
    await renderIn(scheme, <Notice tone="info" slim alert>One line</Notice>);
    expect(screen.getByRole('alert')).toBeOnTheScreen();
  });

  it('Badge and StatusBadge draw no hard-coded status colours', async () => {
    await renderIn(
      scheme,
      <>
        <Badge tone="retrying">Retrying</Badge>
        <StatusBadge status="failed" />
        <StatusBadge status="completed" />
      </>,
    );
    expect(flat(screen.getByText('Retrying').parent?.props.style).backgroundColor).toBe(c.badgeRetryingBg);
    expect(flat(screen.getByText('Failed').parent?.props.style).backgroundColor).toBe(c.badgeFailedBg);
    expect(flat(screen.getByText('Enhanced').parent?.props.style).backgroundColor).toBe(c.chip);
  });

  it('Tile reports presses and shows its states', async () => {
    const onPress = jest.fn();
    await renderIn(
      scheme,
      <>
        <Tile accessibilityLabel="Ready" uri="https://t.test/a" onPress={onPress} />
        <Tile accessibilityLabel="Waiting" state="waiting" badge={<Badge>Queued</Badge>} onPress={noop} />
        <Tile accessibilityLabel="Picked" selected onPress={noop} />
        <Tile accessibilityLabel="Loading" state="loading" onPress={noop} />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ready' }));
    expect(onPress).toHaveBeenCalled();
    expect(screen.getByText('Queued')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Picked' })).toBeSelected();
    expect(screen.getByTestId('tile-shimmer')).toBeOnTheScreen();
  });

  it('Tile dims a waiting photo and greys out a failed one with a CSS filter string', async () => {
    // A string, not React Native's array form, which react-native-web silently drops, leaving
    // waiting and failed photos at full colour on the web. Values: the `states` tokens.
    await renderIn(
      scheme,
      <>
        <Tile accessibilityLabel="Ready" uri="https://t.test/a" onPress={noop} />
        <Tile accessibilityLabel="Waiting" uri="https://t.test/b" state="waiting" onPress={noop} />
        <Tile accessibilityLabel="Failed" uri="https://t.test/c" state="failed" onPress={noop} />
      </>,
    );
    const photoFilter = (name: string) => {
      const photo = screen.getByRole('button', { name }).children[0];
      return typeof photo === 'string' ? undefined : flat(photo?.props.style).filter;
    };
    expect(photoFilter('Ready')).toBeUndefined();
    expect(photoFilter('Waiting')).toBe('brightness(0.5) saturate(0.75)');
    expect(photoFilter('Failed')).toBe('grayscale(1) brightness(0.55)');
  });

  it('DayHeading shows the day, the count and "Select day"', async () => {
    const onPress = jest.fn();
    await renderIn(
      scheme,
      <DayHeading title="Mon 14 Dec" count="12" selectDay={{ label: 'Select day', onPress }} />,
    );
    expect(screen.getByText('Mon 14 Dec')).toBeOnTheScreen();
    expect(screen.getByText('12')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Select day' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('AppBar shows the wordmark with the beta tag, or a back arrow and title', async () => {
    const onBack = jest.fn();
    await renderIn(
      scheme,
      <>
        <AppBar trailing={<IconButton icon={Camera} label="Account" onPress={noop} />} />
        <AppBar title="Account" onBack={onBack} />
      </>,
    );
    expect(screen.getByText('Beta')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Account' })).toBeOnTheScreen();
    expect(screen.getByText('Account')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('Wordmark and LogoMark render, the tag is optional', async () => {
    await renderIn(scheme, <><LogoMark /><Wordmark beta={false} /></>);
    expect(screen.queryByText('Beta')).toBeNull();
    expect(screen.getByText('Dive')).toBeOnTheScreen();
    expect(screen.getByText('Vision')).toBeOnTheScreen();
  });

  it('UploadDock holds the button, a notice and a hint', async () => {
    await renderIn(
      scheme,
      <UploadDock notice={<Notice tone="warn" slim>3 enhancements left today</Notice>} hint="One photo or several">
        <Button label="Upload" onPress={noop} />
      </UploadDock>,
    );
    expect(screen.getByRole('button', { name: 'Upload' })).toBeOnTheScreen();
    expect(screen.getByText('3 enhancements left today')).toBeOnTheScreen();
    expect(screen.getByText('One photo or several')).toBeOnTheScreen();
  });

  it('BeforeAfter draws the handle, the line and the dark photo background', async () => {
    await renderIn(scheme, <BeforeAfter before="https://s.test/a" after="https://s.test/b" />);
    expect(screen.getByTestId('comparison-handle')).toBeOnTheScreen();
    const handle = flat(screen.getByTestId('comparison-handle').props.style);
    expect(handle.borderColor).toBe(c.brandWarm);
    expect(flat(screen.getByTestId('before-after').props.style).backgroundColor).toBe(c.well);
  });

  it('Card, RowGroup and Row lay out grouped rows', async () => {
    const onPress = jest.fn();
    await renderIn(
      scheme,
      <>
        <Card padded><Text>Inside</Text></Card>
        <RowGroup>
          <Row label="Plain" detail="Detail" trailing={<Text>38 / 50</Text>} />
          <Row label="Tappable" onPress={onPress} />
        </RowGroup>
      </>,
    );
    expect(screen.getByText('Detail')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tappable' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('LanguagePicker and Footer', async () => {
    await renderIn(scheme, <Footer />);
    expect(screen.getByText('A project by Alexandre Hennequin')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Language: English. Change language' }));
    expect(screen.getByRole('menuitem', { name: 'English', selected: true })).toBeOnTheScreen();
    await renderIn(scheme, <LanguagePicker />);
  });

  it('ConfirmButton asks in place before confirming', async () => {
    const onConfirm = jest.fn();
    await renderIn(
      scheme,
      <ConfirmButton label="Delete" prompt="Sure?" confirmLabel="Yes, delete" onConfirm={onConfirm} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('Sure?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(onConfirm).toHaveBeenCalled();
  });
});

// WAI-ARIA checkbox pattern (https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/): Space toggles
// a focused checkbox. react-native-web only maps Space to presses for button-like roles.
describe('Checkbox keyboard on the web', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const spaceDown = (key = ' ') => ({ key, preventDefault: jest.fn() });

  it('Space ticks and unticks the box without scrolling the page', async () => {
    const onChange = jest.fn();
    await renderIn('dark', <Checkbox label="I agree" checked={false} onChange={onChange} />);
    const event = spaceDown();
    await fireEvent(screen.getByRole('checkbox', { name: 'I agree' }), 'keyDown', event);
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(event.preventDefault).toHaveBeenCalled();

    await renderIn('dark', <Checkbox label="Ticked" checked onChange={onChange} />);
    await fireEvent(screen.getByRole('checkbox', { name: 'Ticked' }), 'keyDown', spaceDown());
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('ignores other keys and a disabled box', async () => {
    const onChange = jest.fn();
    await renderIn('dark', <Checkbox label="I agree" checked={false} onChange={onChange} />);
    await fireEvent(screen.getByRole('checkbox', { name: 'I agree' }), 'keyDown', spaceDown('a'));
    await renderIn('dark', <Checkbox label="Off" checked={false} onChange={onChange} disabled />);
    await fireEvent(screen.getByRole('checkbox', { name: 'Off' }), 'keyDown', spaceDown());
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('focus ring on the web', () => {
  const original = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'web';
  });
  afterEach(() => {
    Platform.OS = original;
  });

  const ring = () => flat(screen.getByRole('button', { name: 'Go' }).props.style);

  it.each(SCHEMES)('shows a 2 px primary outline on keyboard focus in the %s look', async (scheme) => {
    await renderIn(scheme, <Button label="Go" onPress={noop} />);
    expect(ring().outlineColor).toBeUndefined();
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'focus', {
      target: { matches: (selector: string) => selector === ':focus-visible' },
    });
    expect(ring()).toMatchObject({
      outlineStyle: 'solid',
      outlineWidth: 2,
      outlineOffset: 2,
      outlineColor: colorsOf(scheme).primary,
    });
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'blur', {});
    expect(ring().outlineColor).toBeUndefined();
  });

  it('stays off for a mouse click', async () => {
    await renderIn('dark', <Button label="Go" onPress={noop} />);
    await fireEvent(screen.getByRole('button', { name: 'Go' }), 'focus', {
      target: { matches: () => false },
    });
    expect(ring().outlineColor).toBeUndefined();
  });

  it('shows on the password toggle by keyboard', async () => {
    await renderIn('dark', <Field label="Password" value="" onChangeText={noop} password />);
    const toggle = () => screen.getByRole('button', { name: 'Show password' });
    expect(flat(toggle().props.style).outlineColor).toBeUndefined();
    await fireEvent(toggle(), 'focus', {
      target: { matches: (selector: string) => selector === ':focus-visible' },
    });
    expect(flat(toggle().props.style)).toMatchObject({
      outlineWidth: 2,
      outlineOffset: 2,
      outlineColor: colorsOf('dark').primary,
    });
  });

  it('is drawn over the photo, inside a gallery tile, on keyboard focus', async () => {
    await renderIn('dark', <Tile uri="https://example.test/a.jpg" accessibilityLabel="Photo" onPress={noop} />);
    const tile = () => screen.getByRole('button', { name: 'Photo' });
    expect(screen.queryByTestId('tile-focus-ring')).toBeNull();
    await fireEvent(tile(), 'focus', {
      target: { matches: (selector: string) => selector === ':focus-visible' },
    });
    const ring = screen.getByTestId('tile-focus-ring');
    expect(tile().children.at(-1)).toBe(ring);
    expect(flat(ring.props.style)).toMatchObject({
      position: 'absolute',
      top: 2,
      left: 2,
      right: 2,
      bottom: 2,
      borderWidth: 2,
      borderColor: colorsOf('dark').primary,
    });
    // No second ring from the browser: Chrome paints its `auto` outline unless the style is set.
    expect(flat(tile().props.style)).toMatchObject({ outlineStyle: 'solid', outlineWidth: 0 });
    await fireEvent(tile(), 'blur', {});
    expect(screen.queryByTestId('tile-focus-ring')).toBeNull();
  });

  it('is on whenever a text field has focus', async () => {
    await renderIn('dark', <Field label="Email" value="" onChangeText={noop} />);
    await fireEvent(screen.getByLabelText('Email'), 'focus', { target: { matches: () => false } });
    expect(flat(screen.getByLabelText('Email').parent?.props.style).outlineColor).toBe(
      colorsOf('dark').primary,
    );
    // The browser's own ring is switched off: Chrome still paints an `auto`-style outline at
    // width 0, which showed as a second, black ring inside the primary one.
    expect(flat(screen.getByLabelText('Email').props.style)).toMatchObject({
      outlineStyle: 'solid',
      outlineWidth: 0,
    });
  });
});
