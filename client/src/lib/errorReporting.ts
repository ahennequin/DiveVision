/**
 * Unhandled errors go to hosted Sentry, only when `EXPO_PUBLIC_SENTRY_DSN` is set and the User has
 * not switched "Send anonymous error reports" off (docs/adr/0004-error-reporting.md).
 *
 * Nothing that identifies a person leaves the device: no user id, email or token, no URL (a page
 * URL can carry a sign-in token or a signed photo URL), no breadcrumbs, no session replay and no
 * performance tracing, and no session, client report or native crash envelope (they skip
 * `beforeSend`). The SDK is set up for JS errors only; `scrubEvent` is the last line of defence
 * and the switch is checked again right before sending.
 */
import * as Sentry from '@sentry/react-native';
import type { ErrorEvent, Event } from '@sentry/react-native';

import { getSupabase } from './supabase';

/** Key of the User's choice in Supabase auth metadata (`user_metadata`). */
export const ACCOUNT_KEY = 'error_reports';
/** Key of the device copy, used while signed out and until the account's value is known. */
export const DEVICE_KEY = 'divevision.errorReports';

const REDACTIONS: [RegExp, string][] = [
  // URLs first: they may contain the other patterns (emails, tokens in a query string or fragment).
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)\]]+/gi, '[url]'],
  [/[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  [/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[token]'],
  [/\bsb_(?:secret|publishable)_[\w-]+/g, '[token]'],
  [/\b(bearer)\s+[\w.~+/=-]{8,}/gi, '$1 [token]'],
  [
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
    '[id]',
  ],
];

export function scrubText(text: string): string {
  return REDACTIONS.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text);
}

/** Redacts every string inside `value`, keeping its shape. */
function scrub(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.map(scrub);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrub(item)]));
  }
  return value;
}

/** A script location without its query string or fragment (the file is useful, the rest is not). */
function trimLocation(location: unknown): unknown {
  return typeof location === 'string' ? location.split(/[?#]/)[0] : location;
}

type Frame = Record<string, unknown>;
type Stacktrace = { frames?: Frame[] };

/** Frames keep their file (without query or fragment) and line, never local variables. */
function cleanStacktrace(stacktrace: Stacktrace | undefined): Stacktrace | undefined {
  if (!stacktrace?.frames) return stacktrace;
  return {
    ...stacktrace,
    frames: stacktrace.frames.map(({ vars: _vars, ...frame }) => ({
      ...frame,
      filename: trimLocation(frame.filename),
      abs_path: trimLocation(frame.abs_path),
    })),
  };
}

/** Sentry `beforeSend`: strips everything that could identify a person or a photo. */
export function scrubEvent<T extends Event>(event: T): T {
  const {
    exception,
    // Identity, the page URL and request details, the host name, the trail of what the User did.
    user: _user,
    request: _request,
    server_name: _serverName,
    breadcrumbs: _breadcrumbs,
    transaction: _transaction,
    sdkProcessingMetadata: _metadata,
    ...rest
  } = event;
  const scrubbed = scrub(rest) as Record<string, unknown>;
  const contexts = { ...(scrubbed.contexts as Record<string, unknown> | undefined) };
  delete contexts.trace;
  scrubbed.contexts = contexts;
  if (exception?.values) {
    // The frames are cleaned on their own: scrubbing would replace a bundle's URL with "[url]".
    scrubbed.exception = {
      ...exception,
      values: exception.values.map((value) => ({
        ...(scrub({ ...value, stacktrace: undefined }) as object),
        stacktrace: cleanStacktrace(value.stacktrace as Stacktrace | undefined),
      })),
    };
  }
  return scrubbed as T;
}

// ---- The User's choice -------------------------------------------------------------------------

let enabled = true;

function deviceStore(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // e.g. storage blocked by the browser
  }
}

/** The last known choice on this device; on (the default) when there is none. */
export function readDeviceChoice(): boolean {
  try {
    return deviceStore()?.getItem(DEVICE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function writeDeviceChoice(value: boolean): void {
  try {
    deviceStore()?.setItem(DEVICE_KEY, value ? 'on' : 'off');
  } catch {
    // Remembering is best effort; the choice still holds for this session.
  }
}

/** Applies a choice now and keeps the device copy. */
export function setReportsEnabled(value: boolean): void {
  enabled = value;
  writeDeviceChoice(value);
}

export function reportsEnabled(): boolean {
  return enabled;
}

/** Makes the account's choice (from auth metadata) the current one, when it has one. */
export function applyAccountChoice(metadata: Record<string, unknown> | undefined): void {
  const value = metadata?.[ACCOUNT_KEY];
  if (typeof value === 'boolean') setReportsEnabled(value);
}

/** Saves the choice with the account, then applies it; the choice is unchanged if saving fails. */
export async function saveAccountChoice(value: boolean): Promise<void> {
  const { error } = await getSupabase().auth.updateUser({ data: { [ACCOUNT_KEY]: value } });
  if (error) throw error;
  setReportsEnabled(value);
}

// ---- Sentry ------------------------------------------------------------------------------------

/** Read by name: Expo inlines `process.env.EXPO_PUBLIC_*` only that way. */
export function readDsn(): string {
  return process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() ?? '';
}

type Options = Partial<Sentry.ReactNativeOptions>;

/** Starts Sentry if a DSN is set; returns whether it did. `extra` is for tests (a fake transport). */
export function initErrorReporting(dsn: string = readDsn(), extra: Options = {}): boolean {
  enabled = readDeviceChoice();
  if (!dsn) return false;
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    // Errors only: no performance traces (a sample rate, even 0, would turn tracing on), no session
    // replay, no logs, no trail of breadcrumbs.
    enableLogs: false,
    maxBreadcrumbs: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableNativeNagger: false,
    // Only events pass `beforeSend` (the switch and the scrubbing): no release-health sessions, no
    // reports of dropped events, and no native crash reports, which the native SDK sends unscrubbed.
    enableAutoSessionTracking: false,
    sendClientReports: false,
    enableNativeCrashHandling: false,
    beforeSend: (event: ErrorEvent) => (enabled ? scrubEvent(event) : null),
    ...extra,
  });
  return true;
}

/** Reports an error that a boundary caught (no-op when Sentry was not started). */
export function reportError(error: unknown): void {
  if (!enabled) return;
  Sentry.captureException(error);
}
