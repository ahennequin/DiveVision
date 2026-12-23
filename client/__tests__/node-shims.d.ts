// The source-scanning test (`i18n-test.ts`) runs in Node; declare just the bits it uses
// rather than adding `@types/node` to the client.
declare const __dirname: string;
declare module 'fs' {
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function statSync(path: string): { isDirectory(): boolean };
}
declare module 'path' {
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
}
