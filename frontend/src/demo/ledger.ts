// Standings and statistics, worked out from the slips every time, as the backend does (app/ledger.py):
//
// - A slip's stake counts on the day it was placed.
// - Its declared return counts on the day of its last leg (its "settle day").
// - An undeclared return counts as nothing yet, and is reported as pending.
// - Void slips are ignored.

import type {
  BetTypeStats,
  BudgetStatus,
  DailyWinner,
  Day,
  Entrant,
  HorseStats,
  PersonStats,
  Slip,
  SlipRef,
  StandingDay,
  StandingRow,
  Standings,
  Stats,
} from '@/types/api';

import { betTypes, horseKey } from './bets';

function rank(values: [number, number][]): Map<number, number> {
  const ordered = [...values].sort((a, b) => b[1] - a[1]);
  const ranks = new Map<number, number>();
  let previous: number | null = null;
  let position = 0;
  for (const [index, [userId, score]] of ordered.entries()) {
    if (score !== previous) {
      position = index + 1;
      previous = score;
    }
    ranks.set(userId, position);
  }
  return ranks;
}

export function budgetStatus(staked: number, budget: number): BudgetStatus {
  if (staked > budget) {
    return 'over';
  }
  return staked === budget ? 'complete' : 'under';
}

function bump<K>(map: Map<K, number>, key: K, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function sum<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

export function standings(
  budget: number,
  days: Day[],
  entrants: Entrant[],
  slips: Slip[],
  trophiesEnabled = true
): Standings {
  const dayOrder = [...days].sort((a, b) => a.date.localeCompare(b.date)).map((day) => day.id);
  const staked = new Map<number, number>();
  const returned = new Map<number, number>();
  const pending = new Map<number, number>();
  const slipCount = new Map<number, number>();
  const dayStaked = new Map<string, number>();
  const dayReturned = new Map<string, number>();

  for (const slip of slips) {
    bump(staked, slip.user_id, slip.stake_pence);
    bump(slipCount, slip.user_id, 1);
    bump(dayStaked, `${slip.user_id}:${slip.day_id}`, slip.stake_pence);
    if (slip.return_pence === null) {
      bump(pending, slip.user_id, 1);
    } else {
      bump(returned, slip.user_id, slip.return_pence);
      bump(dayReturned, `${slip.user_id}:${slip.settle_day_id}`, slip.return_pence);
    }
  }

  const profit = (userId: number): number => (returned.get(userId) ?? 0) - (staked.get(userId) ?? 0);
  const ranks = rank(entrants.map((entrant) => [entrant.user_id, profit(entrant.user_id)]));

  const rows: StandingRow[] = entrants.map((entrant) => {
    const uid = entrant.user_id;
    let cumulativeProfit = 0;
    let cumulativeStaked = 0;
    const perDay = dayOrder.map((dayId): StandingDay => {
      const stake = dayStaked.get(`${uid}:${dayId}`) ?? 0;
      const back = dayReturned.get(`${uid}:${dayId}`) ?? 0;
      cumulativeProfit += back - stake;
      cumulativeStaked += stake;
      return {
        day_id: dayId,
        staked_pence: stake,
        returned_pence: back,
        profit_pence: back - stake,
        cumulative_profit_pence: cumulativeProfit,
        cumulative_staked_pence: cumulativeStaked,
        rank: 0,
      };
    });
    return {
      user_id: uid,
      display_name: entrant.display_name,
      rank: ranks.get(uid) ?? 0,
      staked_pence: staked.get(uid) ?? 0,
      returned_pence: returned.get(uid) ?? 0,
      profit_pence: profit(uid),
      remaining_pence: budget - (staked.get(uid) ?? 0),
      budget_status: budgetStatus(staked.get(uid) ?? 0, budget),
      pending_returns: pending.get(uid) ?? 0,
      slip_count: slipCount.get(uid) ?? 0,
      days_won: 0,
      days: perDay,
    };
  });
  rows.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.display_name.toLowerCase().localeCompare(b.display_name.toLowerCase()) ||
      a.user_id - b.user_id
  );

  // Rank after each day, on profit to date, for the position chart.
  for (let dayIndex = 0; dayIndex < dayOrder.length; dayIndex += 1) {
    const dayRanks = rank(rows.map((row) => [row.user_id, row.days[dayIndex].cumulative_profit_pence]));
    for (const row of rows) {
      row.days[dayIndex].rank = dayRanks.get(row.user_id) ?? 0;
    }
  }

  // A day's winner is the best of those who staked or got a return that day.
  const dailyWinners: DailyWinner[] = [];
  for (const [dayIndex, dayId] of dayOrder.entries()) {
    const players = rows.filter((row) => row.days[dayIndex].staked_pence || row.days[dayIndex].returned_pence);
    if (players.length === 0) {
      continue;
    }
    const best = Math.max(...players.map((row) => row.days[dayIndex].profit_pence));
    dailyWinners.push({
      day_id: dayId,
      profit_pence: best,
      user_ids: players.filter((row) => row.days[dayIndex].profit_pence === best).map((row) => row.user_id),
    });
  }
  for (const row of rows) {
    row.days_won = dailyWinners.filter((winner) => winner.user_ids.includes(row.user_id)).length;
  }

  const leader = trophiesEnabled ? rows.filter((row) => row.rank === 1).map((row) => row.user_id) : [];
  const worst = rows.length > 0 ? Math.min(...rows.map((row) => row.profit_pence)) : 0;
  const last =
    trophiesEnabled && rows.length > 0 ? rows.filter((row) => row.profit_pence === worst).map((row) => row.user_id) : [];
  return {
    budget_pence: budget,
    trophies_enabled: trophiesEnabled,
    rows,
    daily_winners: dailyWinners,
    // Bob Addis Memorial Trophy: most profit. JFK Blowout Trophy: biggest loss.
    bob_addis_user_ids: leader,
    jfk_user_ids: last,
    totals: {
      staked_pence: sum(slips, (slip) => slip.stake_pence),
      returned_pence: sum(slips, (slip) => slip.return_pence ?? 0),
      pending_returns: slips.filter((slip) => slip.return_pence === null).length,
      slip_count: slips.length,
    },
  };
}

function streaks(results: boolean[]): [number, number] {
  let bestWin = 0;
  let bestLoss = 0;
  let runWin = 0;
  let runLoss = 0;
  for (const won of results) {
    runWin = won ? runWin + 1 : 0;
    runLoss = won ? 0 : runLoss + 1;
    bestWin = Math.max(bestWin, runWin);
    bestLoss = Math.max(bestLoss, runLoss);
  }
  return [bestWin, bestLoss];
}

function slipRef(slip: Slip, multiple?: number): SlipRef {
  return {
    slip_id: slip.id,
    user_id: slip.user_id,
    bet_type: slip.bet_type,
    stake_pence: slip.stake_pence,
    return_pence: slip.return_pence,
    ...(multiple === undefined ? {} : { multiple }),
  };
}

// The slip with the highest score; the earliest wins a tie, as the backend does.
function best(slips: Slip[], score: (slip: Slip) => number): Slip {
  return slips.reduce((top, slip) => (score(slip) > score(top) ? slip : top));
}

// Rounds the exact value of the double half to even, as Python's round() does in the backend
// (32.125 is 32.12, and 25708 / 800 is 32.13, as it is not really a tie).
const round = (value: number, places: number): number => {
  const exact = value.toFixed(100);
  const dot = exact.indexOf('.');
  const rest = exact.slice(dot + 1 + places);
  const isTie = /^50*$/.test(rest);
  if (!isTie) {
    return Number(value.toFixed(places));
  }
  const kept = exact.slice(0, dot + 1 + places);
  const lastDigit = Number(kept.at(-1) === '.' ? kept.at(-2) : kept.at(-1));
  const down = Number(kept);
  return lastDigit % 2 === 0 ? down : Number((down + 10 ** -places).toFixed(places));
};

export function statistics(
  budget: number,
  days: Day[],
  entrants: Entrant[],
  slips: Slip[],
  trophiesEnabled = true
): Stats {
  const dayDates = new Map(days.map((day) => [day.id, day.date]));
  const table = standings(budget, days, entrants, slips, trophiesEnabled);
  const settled = slips.filter((slip) => slip.return_pence !== null);
  const winners = settled.filter((slip) => slip.return_pence);

  const records: Stats['records'] = {
    biggest_return: null,
    best_multiple: null,
    biggest_losing_stake: null,
    best_day: null,
    worst_day: null,
    biggest_single_stake: null,
  };
  if (winners.length > 0) {
    records.biggest_return = slipRef(best(winners, (slip) => slip.return_pence ?? 0));
    const multiple = best(winners, (slip) => (slip.return_pence ?? 0) / slip.stake_pence);
    records.best_multiple = slipRef(multiple, round((multiple.return_pence ?? 0) / multiple.stake_pence, 2));
  }
  const losers = settled.filter((slip) => slip.return_pence === 0);
  if (losers.length > 0) {
    records.biggest_losing_stake = slipRef(best(losers, (slip) => slip.stake_pence));
  }
  if (slips.length > 0) {
    records.biggest_single_stake = slipRef(best(slips, (slip) => slip.stake_pence));
  }
  const dayResults = table.rows.flatMap((row) =>
    row.days
      .filter((day) => day.staked_pence || day.returned_pence)
      .map((day) => ({ user_id: row.user_id, day_id: day.day_id, profit_pence: day.profit_pence }))
  );
  if (dayResults.length > 0) {
    records.best_day = dayResults.reduce((top, item) => (item.profit_pence > top.profit_pence ? item : top));
    records.worst_day = dayResults.reduce((low, item) => (item.profit_pence < low.profit_pence ? item : low));
  }

  const people: PersonStats[] = entrants.map((entrant) => {
    const mine = slips.filter((slip) => slip.user_id === entrant.user_id);
    const mineSettled = mine
      .filter((slip) => slip.return_pence !== null)
      .sort(
        (a, b) =>
          (dayDates.get(a.settle_day_id) ?? '').localeCompare(dayDates.get(b.settle_day_id) ?? '') ||
          a.created_at.localeCompare(b.created_at) ||
          a.id - b.id
      );
    const [winStreak, lossStreak] = streaks(mineSettled.map((slip) => Boolean(slip.return_pence)));
    const counts = new Map<string, number>();
    for (const slip of mine) {
      counts.set(slip.bet_type, (counts.get(slip.bet_type) ?? 0) + 1);
    }
    const favourite = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const staked = sum(mine, (slip) => slip.stake_pence);
    const eachWay = sum(
      mine.filter((slip) => slip.each_way),
      (slip) => slip.stake_pence
    );
    const winning = mineSettled.filter((slip) => slip.return_pence).length;
    return {
      user_id: entrant.user_id,
      slip_count: mine.length,
      settled_count: mineSettled.length,
      winning_count: winning,
      strike_rate: mineSettled.length > 0 ? round(winning / mineSettled.length, 3) : null,
      longest_winning_run: winStreak,
      longest_losing_run: lossStreak,
      favourite_bet_type: favourite,
      average_stake_pence: mine.length > 0 ? Math.floor(staked / mine.length) : 0,
      each_way_share: staked > 0 ? round(eachWay / staked, 3) : null,
      biggest_stake_share_of_budget:
        mine.length > 0 ? round(Math.max(...mine.map((slip) => slip.stake_pence)) / budget, 3) : null,
    };
  });

  const betTypeStats: BetTypeStats[] = [];
  for (const rule of betTypes) {
    const ofType = slips.filter((slip) => slip.bet_type === rule.key);
    if (ofType.length === 0) {
      continue;
    }
    const typeSettled = ofType.filter((slip) => slip.return_pence !== null);
    betTypeStats.push({
      bet_type: rule.key,
      label: rule.label,
      slip_count: ofType.length,
      staked_pence: sum(ofType, (slip) => slip.stake_pence),
      returned_pence: sum(ofType, (slip) => slip.return_pence ?? 0),
      settled_staked_pence: sum(typeSettled, (slip) => slip.stake_pence),
      settled_returned_pence: sum(typeSettled, (slip) => slip.return_pence ?? 0),
      winning_count: typeSettled.filter((slip) => slip.return_pence).length,
      settled_count: typeSettled.length,
    });
  }

  const styles = [false, true].map((eachWay) => {
    const group = slips.filter((slip) => slip.each_way === eachWay);
    return {
      each_way: eachWay,
      slip_count: group.length,
      staked_pence: sum(group, (slip) => slip.stake_pence),
      returned_pence: sum(group, (slip) => slip.return_pence ?? 0),
    };
  });

  // Horses: spelling-tolerant, shown with the most common spelling.
  const spellings = new Map<string, Map<string, number>>();
  const backers = new Map<string, Set<number>>();
  const horseSlips = new Map<string, number>();
  const horsesByUser = new Map<number, Set<string>>();
  for (const slip of slips) {
    const onThisSlip = new Set<string>();
    for (const selection of slip.selections) {
      const key = horseKey(selection.horse_name);
      if (!key) {
        continue;
      }
      const names = spellings.get(key) ?? new Map<string, number>();
      const name = selection.horse_name.trim();
      names.set(name, (names.get(name) ?? 0) + 1);
      spellings.set(key, names);
      onThisSlip.add(key);
    }
    for (const key of onThisSlip) {
      backers.set(key, (backers.get(key) ?? new Set()).add(slip.user_id));
      horseSlips.set(key, (horseSlips.get(key) ?? 0) + 1);
      horsesByUser.set(slip.user_id, (horsesByUser.get(slip.user_id) ?? new Set()).add(key));
    }
  }
  const horses: HorseStats[] = [...horseSlips.keys()]
    .map((key) => {
      const names = [...(spellings.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
      return {
        horse_name: names[0][0],
        backer_count: backers.get(key)?.size ?? 0,
        slip_count: horseSlips.get(key) ?? 0,
        user_ids: [...(backers.get(key) ?? [])].sort((a, b) => a - b),
        spellings: names.map(([name]) => name).sort(),
      };
    })
    .sort(
      (a, b) =>
        b.backer_count - a.backer_count ||
        b.slip_count - a.slip_count ||
        a.horse_name.toLowerCase().localeCompare(b.horse_name.toLowerCase())
    );
  const lonePicks = horses.filter((horse) => horse.backer_count === 1);

  const pairs: Stats['copycats'] = [];
  const userIds = [...horsesByUser.keys()].sort((a, b) => a - b);
  for (const [index, first] of userIds.entries()) {
    for (const second of userIds.slice(index + 1)) {
      const a = horsesByUser.get(first) ?? new Set<string>();
      const b = horsesByUser.get(second) ?? new Set<string>();
      const shared = [...a].filter((key) => b.has(key)).length;
      if (shared > 0) {
        pairs.push({
          user_ids: [first, second],
          shared_count: shared,
          overlap: round(shared / new Set([...a, ...b]).size, 3),
        });
      }
    }
  }
  pairs.sort((a, b) => b.shared_count - a.shared_count || b.overlap - a.overlap || a.user_ids[0] - b.user_ids[0]);

  // Comeback: the biggest climb from a worst position at any day's end to the latest one.
  const comebacks = table.rows
    .filter((row) => row.days.length >= 2)
    .map((row) => {
      const ranked = row.days.map((day) => day.rank);
      return { user_id: row.user_id, places_climbed: Math.max(...ranked.slice(0, -1)) - (ranked.at(-1) ?? 0) };
    })
    .filter((item) => item.places_climbed > 0)
    .sort((a, b) => b.places_climbed - a.places_climbed);

  return {
    records,
    people,
    bet_types: betTypeStats,
    styles,
    horses: horses.slice(0, 25),
    lone_picks: lonePicks.slice(0, 25),
    copycats: pairs.slice(0, 10),
    comebacks: comebacks.slice(0, 5),
    horse_count: horses.length,
  };
}
