// The demo's sample data. Everything here is made up: the people, the horses, the stakes and the returns.
// It is generated from a fixed seed, so every visitor sees the same festival, with the days placed around
// today so the first two are already settled, the third is under way and the last is still to come.

import dayjs from 'dayjs';

import type { ApiUser, AuditEntry, BetType, Day, Sheet, Slip } from '@/types/api';

import { betTypes, normaliseRaceTime } from './bets';

export const COMPETITION_ID = 1;
export const BUDGET_PENCE = 25_000;
export const DEMO_MEMBER_ID = 2;
export const DEMO_ADMIN_ID = 1;

export interface DemoCompetition {
  id: number;
  name: string;
  budget_pence: number;
  trophies_enabled: boolean;
}

export interface DemoState {
  signedIn: boolean;
  users: ApiUser[];
  competitions: DemoCompetition[];
  days: (Day & { competition_id: number })[];
  entries: { competition_id: number; user_id: number }[];
  slips: Slip[];
  sheets: Sheet[];
  audit: AuditEntry[];
  betTypes: BetType[];
  nextSlipId: number;
  nextAuditId: number;
}

const PEOPLE: [string, string][] = [
  ['demo-admin', 'Demo Admin'],
  ['sam', 'Sam Sample'],
  ['jo', 'Jo Bloggs'],
  ['pat', 'Pat Placeholder'],
  ['chris', 'Chris Fictional'],
  ['robin', 'Robin Rivers'],
  ['kim', 'Kim Turf'],
  ['lee', 'Lee Longshot'],
];

const HORSES = [
  'Moonlit Gallop',
  'Fiddlers Folly',
  'Captain Placeholder',
  'Sample Star',
  'Imaginary Lad',
  'Pretend Princess',
  'Made Up Mare',
  'Lucky Lemon',
  "Tuesday's Child",
  'Rusty Spoon',
  'Biscuit Boy',
  'Northern Rumour',
  'Wet Wednesday',
  'Hot Toddy',
  'Slow Burner',
  'Paper Moon',
  'Cheddar Charlie',
  'Mudlark Mick',
  'Third Time Lucky',
  'Tea Break',
  'Quiet Riot',
  'Dancing Dumpling',
];

const RACE_TIMES = ['1:20', '1:55', '2:30', '3:05', '3:40', '4:15', '4:50'];

const DAY_LABELS = ['Opening day', 'Middle day', 'Moving day', 'The finale'];

// A small seeded generator (mulberry32), so the sample data never changes between visits.
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 1_831_565_813) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Recipe {
  bet: string;
  horses: number;
  unit: number;
  eachWay: boolean;
  fold?: number;
}

const RECIPES: Recipe[] = [
  { bet: 'single', horses: 1, unit: 500, eachWay: true },
  { bet: 'single', horses: 1, unit: 1000, eachWay: false },
  { bet: 'double', horses: 2, unit: 500, eachWay: false },
  { bet: 'treble', horses: 3, unit: 300, eachWay: false },
  { bet: 'trixie', horses: 3, unit: 200, eachWay: false },
  { bet: 'lucky15', horses: 4, unit: 100, eachWay: true },
  { bet: 'yankee', horses: 4, unit: 100, eachWay: false },
  { bet: 'accumulator', horses: 5, unit: 200, eachWay: false },
  { bet: 'perm', horses: 4, unit: 100, eachWay: false, fold: 2 },
];

function combinations(n: number, k: number): number {
  let result = 1;
  for (let index = 1; index <= k; index += 1) {
    result = (result * (n - k + index)) / index;
  }
  return Math.round(result);
}

const FIXED_LINES: Record<string, number> = {
  single: 1,
  double: 1,
  treble: 1,
  accumulator: 1,
  trixie: 4,
  lucky15: 15,
  yankee: 11,
};

export function createDemoState(now = dayjs()): DemoState {
  const rng = random(20_260);
  const users: ApiUser[] = PEOPLE.map(([username, display_name], index) => ({
    id: index + 1,
    username,
    display_name,
    role: index === 0 ? 'admin' : 'member',
    is_active: true,
  }));
  const names = new Map(users.map((user) => [user.id, user.display_name]));

  const today = now.startOf('day');
  const days = DAY_LABELS.map((label, index) => ({
    id: index + 1,
    competition_id: COMPETITION_ID,
    date: today.add(index - 2, 'day').format('YYYY-MM-DD'),
    label,
  }));
  // Whole days are settled before today; today's results are half in; later days have none yet.
  const settledUpTo = 2;

  const slips: Slip[] = [];
  const pick = <T>(list: T[]): T => list[Math.floor(rng() * list.length)];

  for (const user of users) {
    // Everyone plays every day except now and then, so the standings have gaps to explain.
    for (const day of days) {
      if (rng() < 0.12) {
        continue;
      }
      const count = 1 + Math.floor(rng() * 2);
      for (let n = 0; n < count; n += 1) {
        const recipe = pick(RECIPES);
        const legs = Array.from({ length: recipe.horses }, (_, position) => {
          // Later legs can run on later days, never earlier.
          const legDay = days.filter((candidate) => candidate.id >= day.id);
          const chosen = position === 0 ? day : pick(legDay);
          return {
            position: position + 1,
            day_id: chosen.id,
            race_time: normaliseRaceTime(pick(RACE_TIMES)),
            horse_name: pick(HORSES),
            note: null,
          };
        });
        legs.sort((a, b) => a.day_id - b.day_id || a.race_time.localeCompare(b.race_time));
        for (const [index, leg] of legs.entries()) {
          leg.position = index + 1;
        }
        const lines = recipe.bet === 'perm' ? combinations(recipe.horses, recipe.fold ?? 2) : FIXED_LINES[recipe.bet];
        const stake = recipe.unit * lines * (recipe.eachWay ? 2 : 1);
        const settleDay = Math.max(...legs.map((leg) => leg.day_id));
        const settled = settleDay < settledUpTo + 1 || (settleDay === settledUpTo + 1 && rng() < 0.5);
        let returned: number | null = null;
        if (settled) {
          const roll = rng();
          if (roll < 0.62) {
            returned = 0;
          } else if (roll < 0.9) {
            returned = Math.round((stake * (0.6 + rng() * 2.4)) / 10) * 10;
          } else {
            returned = Math.round((stake * (5 + rng() * 20)) / 10) * 10;
          }
        }
        const created = dayjs(day.date)
          .hour(9 + Math.floor(rng() * 4))
          .minute(Math.floor(rng() * 60));
        slips.push({
          id: slips.length + 1,
          user_id: user.id,
          display_name: user.display_name,
          day_id: day.id,
          settle_day_id: settleDay,
          sheet_id: null,
          bet_type: recipe.bet,
          bet_label: betTypes.find((type) => type.key === recipe.bet)?.label ?? recipe.bet,
          fold_size: recipe.bet === 'perm' ? (recipe.fold ?? null) : null,
          each_way: recipe.eachWay,
          unit_stake_pence: recipe.unit,
          line_count: lines,
          stake_pence: stake,
          return_pence: returned,
          profit_pence: returned === null ? null : returned - stake,
          note: null,
          selections: legs,
          created_by: user.id,
          created_by_name: user.display_name,
          created_at: created.toISOString(),
          updated_at: created.toISOString(),
          voided_at: null,
          void_reason: null,
          over_budget: false,
        });
      }
    }
  }

  // Three sheets, each linked to its owner's slips for that day.
  const sheets: Sheet[] = [];
  for (const [owner, dayId] of [
    [2, 1],
    [3, 1],
    [2, 2],
  ] as const) {
    const linked = slips.filter((slip) => slip.user_id === owner && slip.day_id === dayId);
    if (linked.length === 0) {
      continue;
    }
    const sheetId = sheets.length + 1;
    for (const slip of linked) {
      slip.sheet_id = sheetId;
    }
    const total = linked.reduce((sum, slip) => sum + slip.stake_pence, 0);
    sheets.push({
      id: sheetId,
      user_id: owner,
      display_name: names.get(owner) ?? '?',
      day_id: dayId,
      content_type: 'image/svg+xml',
      size_bytes: 1800,
      stated_total_pence: total,
      entered_total_pence: total,
      slip_count: linked.length,
      note: 'Fictional sample sheet',
      uploaded_by: owner,
      uploaded_by_name: names.get(owner) ?? '?',
      created_at: dayjs(days[dayId - 1].date)
        .hour(9)
        .toISOString(),
    });
  }

  const audit: AuditEntry[] = slips.map((slip, index) => ({
    id: index + 1,
    at: slip.created_at,
    actor_user_id: slip.user_id,
    actor_name: slip.display_name,
    action: 'slip.created',
    entity_type: 'slip',
    entity_id: slip.id,
    detail: { competition_id: COMPETITION_ID, user_id: slip.user_id, stake_pence: slip.stake_pence },
  }));

  return {
    signedIn: true,
    users,
    competitions: [{ id: COMPETITION_ID, name: 'Demo Festival', budget_pence: BUDGET_PENCE, trophies_enabled: true }],
    days,
    entries: users.map((user) => ({ competition_id: COMPETITION_ID, user_id: user.id })),
    slips,
    sheets,
    audit,
    betTypes,
    nextSlipId: slips.length + 1,
    nextAuditId: audit.length + 1,
  };
}
