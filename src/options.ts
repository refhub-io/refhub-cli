// Parsers for number options. A value that isn't a whole number stops the command with a clear
// message before anything is sent (parseInt used to turn "abc" into NaN and send it).
import { InvalidArgumentError } from 'commander';

function wholeNumber(value: string): number | null {
  const text = value.trim();
  return /^-?\d+$/.test(text) ? Number(text) : null;
}

/** --page, --limit: 1 or more. */
export function parsePositiveInt(value: string): number {
  const n = wholeNumber(value);
  if (n === null || n < 1) throw new InvalidArgumentError('must be a positive whole number, e.g. 1 or 50');
  return n;
}

/** --position: any whole number. */
export function parseWholeNumber(value: string): number {
  const n = wholeNumber(value);
  if (n === null) throw new InvalidArgumentError('must be a whole number, e.g. 0 or 3');
  return n;
}
