// The backend's bet rules (app/bets.py), so the demo prices a slip and rejects a bad one the same way.

import type { BetType } from '@/types/api';

const MAX_SELECTIONS = 20;

function type(
  key: string,
  label: string,
  min: number,
  max: number,
  fixedLines: number | null,
  description: string
): BetType {
  return { key, label, min_selections: min, max_selections: max, fixed_lines: fixedLines, description };
}

export const betTypes: BetType[] = [
  type('single', 'Single', 1, 1, 1, 'One horse'),
  type('double', 'Double', 2, 2, 1, 'Two horses in one bet'),
  type('treble', 'Treble', 3, 3, 1, 'Three horses in one bet'),
  type('accumulator', 'Accumulator', 2, MAX_SELECTIONS, 1, 'Every horse in one bet'),
  type('trixie', 'Trixie', 3, 3, 4, '3 doubles and a treble'),
  type('patent', 'Patent', 3, 3, 7, '3 singles, 3 doubles and a treble'),
  type('yankee', 'Yankee', 4, 4, 11, '6 doubles, 4 trebles and a 4-fold'),
  type('lucky15', 'Lucky 15', 4, 4, 15, '4 singles plus a Yankee'),
  type('canadian', 'Canadian', 5, 5, 26, '10 doubles, 10 trebles, 5 4-folds, a 5-fold'),
  type('lucky31', 'Lucky 31', 5, 5, 31, '5 singles plus a Canadian'),
  type('heinz', 'Heinz', 6, 6, 57, 'Every double up to the 6-fold'),
  type('lucky63', 'Lucky 63', 6, 6, 63, '6 singles plus a Heinz'),
  type('super_heinz', 'Super Heinz', 7, 7, 120, 'Every double up to the 7-fold'),
  type('goliath', 'Goliath', 8, 8, 247, 'Every double up to the 8-fold'),
  type(
    'perm',
    'Perm',
    1,
    MAX_SELECTIONS,
    null,
    'Every combination of one size, such as doubles from 5 or singles on 3'
  ),
];

/** A slip that does not add up. The message is shown to the member. */
export class BetError extends Error {}

function choose(n: number, k: number): number {
  let result = 1;
  for (let index = 1; index <= k; index += 1) {
    result = (result * (n - k + index)) / index;
  }
  return Math.round(result);
}

/** How many individual bets the slip contains. */
export function lineCount(betType: string, selections: number, foldSize: number | null): number {
  const rule = betTypes.find((candidate) => candidate.key === betType);
  if (!rule) {
    throw new BetError(`Unknown bet type '${betType}'`);
  }
  if (selections < rule.min_selections || selections > rule.max_selections) {
    const needed =
      rule.min_selections === rule.max_selections
        ? String(rule.min_selections)
        : `${rule.min_selections} to ${rule.max_selections}`;
    throw new BetError(`A ${rule.label} needs ${needed} horses; this slip has ${selections}`);
  }
  if (betType === 'perm') {
    if (foldSize === null || foldSize < 1 || foldSize > selections) {
      throw new BetError(`Choose a perm size from 1 to ${selections} (2 for doubles, and so on)`);
    }
    return choose(selections, foldSize);
  }
  if (foldSize !== null) {
    throw new BetError('Only a Perm takes a size');
  }
  return rule.fixed_lines ?? 1;
}

export function totalStake(unitStakePence: number, lines: number, eachWay: boolean): number {
  return unitStakePence * lines * (eachWay ? 2 : 1);
}

export function unitStakeFromTotal(totalPence: number, lines: number, eachWay: boolean): number {
  const parts = lines * (eachWay ? 2 : 1);
  if (totalPence % parts !== 0) {
    throw new BetError(`£${(totalPence / 100).toFixed(2)} does not split evenly into ${parts} bets of whole pence`);
  }
  return totalPence / parts;
}

const RACE_TIME = /^\s*(\d{1,2})\s*[:.]\s*(\d{2})\s*$/;

/** Reads a race time as written ("1:30", "13.30", "5:30") into 24-hour "HH:MM". */
export function normaliseRaceTime(text: string): string {
  const match = RACE_TIME.exec(text);
  const problem = `'${text}' is not a race time; write it like 2:10 or 14:10`;
  if (!match) {
    throw new BetError(problem);
  }
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    throw new BetError(problem);
  }
  // Racing runs in the afternoon and evening, so "1:30" to "9:59" mean pm.
  if (hour >= 1 && hour <= 9) {
    hour += 12;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** A spelling-tolerant key, so "Stumptown" and "STUMP TOWN" count as one horse. */
export function horseKey(name: string): string {
  // Lower case plus the common folds Python's casefold adds (so "Straße", "STRAẞE" and "Strasse" are one
  // horse, while a dotless "ı" stays distinct from "i"). This approximates casefold; rare folds such as
  // U+0345 are not covered, and the backend stays authoritative.
  const folded = name.normalize('NFKD').toLowerCase().replaceAll(/[ßẞ]/g, 'ss').replaceAll('ς', 'σ');
  return [...folded].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).join('');
}
