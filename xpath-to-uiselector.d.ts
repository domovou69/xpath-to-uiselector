// Type declarations for xpath-to-uiselector. The shapes are those of contract/report.schema.json in the repository.

/**
 * exact: the UiSelector finds the same elements in the same order; close: it can find something else, `warnings` say
 * what; unsupported: no UiSelector; ignored: not a locator for this tool.
 */
export type Status = 'exact' | 'close' | 'unsupported' | 'ignored';

/** Codes are stable, messages are not. */
export interface Reason<Code extends string> {
  code: Code;
  message: string;
}

interface WithLocator {
  strategy: '-android uiautomator';
  /** The UiSelector, with no `android=` prefix and no source escaping. */
  locator: string;
  /** Empty for exact. */
  warnings: string[];
}

export type Converted = (WithLocator & { status: 'exact' }) | (WithLocator & { status: 'close' });

export interface Unsupported {
  status: 'unsupported';
  reason: Reason<'no-equivalent' | 'invalid-xpath' | 'check-failed' | 'unreadable-string'>;
  /** How to rewrite the locator by hand. */
  hint?: string;
}

export interface Ignored {
  status: 'ignored';
  reason: Reason<'other-platform' | 'not-xpath' | 'already-converted'>;
  hint?: string;
}

export type ConvertResult =
  | (Converted & {
      /** The first element is still the right one, so the locator is exact in a findElement call. */
      findElement: boolean;
    })
  | Unsupported
  | Ignored;

export interface ConvertOptions {
  /**
   * For Appium 3 (UiAutomator2 server 10.x), CLI `--appium3`: no conversion that needs classNameMatches (contains /
   * starts-with / ends-with / matches / lower-case on @class, a choice of classes), because findElements loses
   * elements with it there. Default false: they convert as close.
   */
  appium3?: boolean;
  /**
   * Characters that stand for runtime values (the scanner uses private-use characters for `${x}`, `%s`, `" + x + "`).
   * They are kept as they are, quoted with \Q…\E inside a regex, and the result is close.
   */
  placeholders?: Set<string>;
  /**
   * Placeholder → placeholder for the same host expression minus one, where the string syntax evaluates expressions
   * (`${i}`, f-strings, C# `$"…"`). A runtime position `(//X)[${i}]` converts only through it, to `instance(${i - 1})`.
   */
  decrement?: Map<string, string>;
}

/** Convert one XPath: the exact UiSelector when there is one, else the closest one with warnings. */
export function convert(xpath: string, opts?: ConvertOptions): ConvertResult;

export interface Edit {
  /** The new literal with its quotes. */
  string: string;
  /** Present when the strategy call changes too. */
  call?: { from: string; to: string };
}

export type Blocked = Reason<'no-call' | 'call-not-supported' | 'client-not-supported' | 'string-not-writable' | 'needs-loose'>;

export interface RecordBase {
  /** Path relative to the scan root, with `/` separators on every platform. */
  file: string;
  /** From 1. */
  line: number;
  /** The locator as written in the file. */
  xpath: string;
}

/** One locator found in a file. An exact or close one has either `edit` or `blocked`. */
export type ScanRecord = RecordBase & (
  | (Converted & {
      /** The search the locator is used in (`findElement`, `find_elements`, `$`), when known. */
      call?: string;
    } & ({ edit: Edit; blocked?: undefined } | { blocked: Blocked; edit?: undefined }))
  | Unsupported
  | Ignored
);

export interface ScanOptions {
  /** Also change close locators; by default only exact ones are changed. */
  loose?: boolean;
  appium3?: boolean;
}

/** Scan one source text. `ext` is the file extension with the dot; `output` is the text after the changes. */
export function scanText(content: string, ext: string, opts?: ScanOptions & { file?: string }): { records: ScanRecord[]; output: string };

export interface Report {
  format: 1;
  tool: 'xpath-to-uiselector';
  version: string;
  mode: 'preview' | 'write';
  options: { loose: boolean; appium3: boolean };
  /** Files read. */
  files: number;
  summary: { exact: number; close: number; unsupported: number; ignored: number; edits: number; blocked: number };
  records: ScanRecord[];
  /** Files and folders that could not be read or written; the CLI exits 2. */
  errors: { file: string; error: string }[];
}

/** Scan a file or a folder. Writes nothing unless `write` is true. */
export function scanPath(path: string, opts?: ScanOptions & { write?: boolean }): Report;
