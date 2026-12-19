// The browser demo's stand-in for the backend. Every request the UI makes through `api()` lands here and is
// answered from sample data held in memory, so nothing leaves the page and a reload starts the data again.
// It mirrors the backend's routes and rules closely enough for the pages to work, without validating more
// than the pages need. Anything that would change shared things (people, competitions, photos) is refused.

import type { ApiUser, AuditEntry, CompetitionDetail, Slip, SlipInput } from '@/types/api';
import { DEMO_MAX_SLIP_ID, DEMO_ROLE_KEY } from '@/lib/demo';

import { BetError, lineCount, normaliseRaceTime, totalStake, unitStakeFromTotal } from './bets';
import { standings, statistics } from './ledger';
import { createDemoState, DEMO_ADMIN_ID, DEMO_MEMBER_ID, type DemoState } from './seed';

class HttpError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, detail: unknown) {
    super(typeof detail === 'string' ? detail : 'Request failed');
    this.status = status;
    this.detail = detail;
  }
}

const NOT_IN_DEMO = 'That is not available in the demo';
const MAX_STAKE_PENCE = 100_000_000;
const MAX_GIVEN_STAKE_PENCE = 10_000_000;
const MAX_RETURN_PENCE = 1_000_000_000;

let current: DemoState | undefined;

/** The sample data, created on first use. A page reload drops it and starts again. */
export function demoState(): DemoState {
  current ??= createDemoState();
  return current;
}

/** Starts the sample data again, as a reload would. */
export function resetDemoState(): void {
  current = undefined;
}

function viewingAs(state: DemoState): ApiUser {
  let role = 'member';
  try {
    role = globalThis.sessionStorage?.getItem(DEMO_ROLE_KEY) ?? 'member';
  } catch {
    // Storage can be blocked; the visitor is then a member.
  }
  const id = role === 'admin' ? DEMO_ADMIN_ID : DEMO_MEMBER_ID;
  return state.users.find((user) => user.id === id) as ApiUser;
}

interface Request {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
}

interface Reply {
  status?: number;
  body?: unknown;
}

type Handler = (state: DemoState, user: ApiUser, request: Request, match: RegExpExecArray) => Reply | undefined;

const fail = (status: number, detail: unknown): never => {
  throw new HttpError(status, detail);
};

function nameOf(state: DemoState, userId: number): string {
  return state.users.find((user) => user.id === userId)?.display_name ?? '?';
}

function liveStake(state: DemoState, userId: number, excludeSlipId?: number): number {
  return state.slips
    .filter((slip) => slip.user_id === userId && !slip.voided_at && slip.id !== excludeSlipId)
    .reduce((total, slip) => total + slip.stake_pence, 0);
}

function competitionOr404(state: DemoState, id: number): DemoState['competitions'][number] {
  return state.competitions.find((competition) => competition.id === id) ?? fail(404, 'Competition not found');
}

function slipOr404(state: DemoState, id: number): Slip {
  return state.slips.find((slip) => slip.id === id) ?? fail(404, 'Bet not found');
}

function requireManager(user: ApiUser, ownerId: number): void {
  if (user.id !== ownerId && user.role !== 'admin') {
    fail(403, 'Only the owner or an admin can do that');
  }
}

function present(state: DemoState, slip: Slip): Slip {
  const budget = state.competitions[0].budget_pence;
  return {
    ...slip,
    display_name: nameOf(state, slip.user_id),
    created_by_name: nameOf(state, slip.created_by),
    profit_pence: slip.return_pence === null ? null : slip.return_pence - slip.stake_pence,
    over_budget: liveStake(state, slip.user_id) > budget,
  };
}

function record(
  state: DemoState,
  user: ApiUser,
  action: string,
  entityType: string,
  entityId: number,
  detail: Record<string, unknown>
): void {
  const entry: AuditEntry = {
    id: state.nextAuditId,
    at: new Date().toISOString(),
    actor_user_id: user.id,
    actor_name: user.display_name,
    action,
    entity_type: entityType,
    entity_id: entityId,
    detail,
  };
  state.nextAuditId += 1;
  state.audit.push(entry);
}

// What the audit log records about a slip's content.
function summary(slip: Slip): Record<string, unknown> {
  return {
    day_id: slip.day_id,
    bet_type: slip.bet_type,
    fold_size: slip.fold_size,
    each_way: slip.each_way,
    unit_stake_pence: slip.unit_stake_pence,
    line_count: slip.line_count,
    stake_pence: slip.stake_pence,
    note: slip.note,
    sheet_id: slip.sheet_id,
    selections: slip.selections.map((leg) => [leg.day_id, leg.race_time, leg.horse_name, leg.note]),
  };
}

// The parts of a slip a declared return depends on: changing one makes it a different bet.
function whatWasBet(slip: Slip): string {
  return JSON.stringify([
    slip.day_id,
    slip.bet_type,
    slip.fold_size,
    slip.each_way,
    slip.unit_stake_pence,
    slip.stake_pence,
    slip.selections.map((leg) => leg.day_id),
  ]);
}

// Checks the body as the backend does, then writes it onto the slip, replacing its selections.
function applySlip(state: DemoState, slip: Slip, body: SlipInput): void {
  const dates = new Map(state.days.map((day) => [day.id, day.date]));
  const placedOn = dates.get(body.day_id);
  if (placedOn === undefined) {
    fail(422, 'That day is not part of this competition');
  }
  try {
    const selections = body.selections.map((item, index) => {
      const position = index + 1;
      const legDate = dates.get(item.day_id);
      if (legDate === undefined) {
        fail(422, `Horse ${position}: that day is not part of this competition`);
      }
      // A bet is placed before its races, so no horse can run on an earlier day.
      if ((legDate as string) < (placedOn as string)) {
        fail(422, `Horse ${position}: that race is before the day the bet was placed`);
      }
      return {
        position,
        day_id: item.day_id,
        race_time: normaliseRaceTime(item.race_time),
        horse_name: item.horse_name.split(/\s+/).filter(Boolean).join(' '),
        note: item.note || null,
      };
    });
    const foldSize = body.fold_size ?? null;
    const lines = lineCount(body.bet_type, selections.length, foldSize);
    const hasUnit = body.unit_stake_pence !== null && body.unit_stake_pence !== undefined;
    const hasTotal = body.stake_pence !== null && body.stake_pence !== undefined;
    if (hasUnit === hasTotal) {
      fail(422, 'Give either the stake per bet or the total stake');
    }
    // As the backend does: whole pence, above zero, with a typo guard at the top (StakePence in app/schemas.py).
    const given = (hasUnit ? body.unit_stake_pence : body.stake_pence) as number;
    if (!Number.isInteger(given) || given < 1 || given > MAX_GIVEN_STAKE_PENCE) {
      fail(422, 'Stake: that stake is not allowed');
    }
    const unit = hasUnit
      ? (body.unit_stake_pence as number)
      : unitStakeFromTotal(body.stake_pence as number, lines, body.each_way);
    const total = hasUnit ? totalStake(unit, lines, body.each_way) : (body.stake_pence as number);
    if (total > MAX_STAKE_PENCE) {
      fail(422, 'That stake is too large');
    }
    if (body.sheet_id !== null && body.sheet_id !== undefined) {
      const sheet = state.sheets.find((candidate) => candidate.id === body.sheet_id);
      if (!sheet || sheet.user_id !== slip.user_id) {
        fail(422, 'That sheet does not belong to this person in this competition');
      }
    }
    const latest = selections.reduce((last, leg) => {
      const date = dates.get(leg.day_id) as string;
      const lastDate = dates.get(last.day_id) as string;
      return date > lastDate || (date === lastDate && leg.day_id > last.day_id) ? leg : last;
    });
    slip.day_id = body.day_id;
    slip.settle_day_id = latest.day_id;
    slip.bet_type = body.bet_type;
    slip.bet_label = state.betTypes.find((type) => type.key === body.bet_type)?.label ?? body.bet_type;
    slip.fold_size = body.bet_type === 'perm' ? foldSize : null;
    slip.each_way = body.each_way;
    slip.unit_stake_pence = unit;
    slip.line_count = lines;
    slip.stake_pence = total;
    slip.note = body.note || null;
    slip.sheet_id = body.sheet_id ?? null;
    slip.selections = selections;
  } catch (error) {
    if (error instanceof BetError) {
      fail(422, error.message);
    }
    throw error;
  }
}

function checkBudget(state: DemoState, slip: Slip, confirmed: boolean | undefined): void {
  const budget = state.competitions[0].budget_pence;
  const others = liveStake(state, slip.user_id, slip.id);
  const after = others + slip.stake_pence;
  if (after > budget && !confirmed) {
    const pounds = (pence: number): string => (pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 });
    fail(409, {
      code: 'over_budget',
      message: `This takes the total staked to £${pounds(after)}, over the £${pounds(budget)} budget. Save anyway to flag it.`,
      remaining_pence: budget - others,
      total_after_pence: after,
    });
  }
}

function syncSheets(state: DemoState): void {
  for (const sheet of state.sheets) {
    const linked = state.slips.filter((slip) => slip.sheet_id === sheet.id && !slip.voided_at);
    sheet.slip_count = linked.length;
    sheet.entered_total_pence = linked.reduce((total, slip) => total + slip.stake_pence, 0);
  }
}

function ledgerInputs(state: DemoState): Parameters<typeof standings> {
  const competition = state.competitions[0];
  const entrants = state.entries
    .filter((entry) => entry.competition_id === competition.id)
    .map((entry) => ({ user_id: entry.user_id, display_name: nameOf(state, entry.user_id) }));
  return [
    competition.budget_pence,
    state.days,
    entrants,
    state.slips.filter((slip) => !slip.voided_at),
    competition.trophies_enabled,
  ];
}

const routes: [string, RegExp, Handler][] = [
  // --- Auth ---
  ['GET', /^\/api\/auth\/me$/, (state, user) => (state.signedIn ? { body: user } : fail(401, 'Not signed in'))],
  [
    'POST',
    /^\/api\/auth\/login$/,
    (state, user) => {
      state.signedIn = true;
      return { body: user };
    },
  ],
  [
    'POST',
    /^\/api\/auth\/logout$/,
    (state) => {
      state.signedIn = false;
      return { status: 204 };
    },
  ],
  ['POST', /^\/api\/auth\/password$/, () => fail(403, 'Passwords cannot be changed in the demo')],

  // --- Competitions ---
  [
    'GET',
    /^\/api\/competitions$/,
    (state, user) => ({
      body: state.competitions.map((competition) => ({
        ...competition,
        entered: state.entries.some((entry) => entry.competition_id === competition.id && entry.user_id === user.id),
      })),
    }),
  ],
  ['GET', /^\/api\/bet-types$/, (state) => ({ body: state.betTypes })],
  [
    'GET',
    /^\/api\/competitions\/(\d+)$/,
    (state, user, _request, match) => {
      const competition = competitionOr404(state, Number(match[1]));
      const entrants = state.entries
        .filter((entry) => entry.competition_id === competition.id)
        .map((entry) => ({ user_id: entry.user_id, display_name: nameOf(state, entry.user_id) }))
        .sort(
          (a, b) => a.display_name.toLowerCase().localeCompare(b.display_name.toLowerCase()) || a.user_id - b.user_id
        );
      const detail: CompetitionDetail = {
        ...competition,
        entered: entrants.some((entrant) => entrant.user_id === user.id),
        days: state.days
          .filter((day) => day.competition_id === competition.id)
          .map(({ id, date, label }) => ({ id, date, label }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        entrants,
      };
      return { body: detail };
    },
  ],
  [
    'GET',
    /^\/api\/competitions\/(\d+)\/standings$/,
    (state, _user, _request, match) => {
      competitionOr404(state, Number(match[1]));
      return { body: standings(...ledgerInputs(state)) };
    },
  ],
  [
    'GET',
    /^\/api\/competitions\/(\d+)\/stats$/,
    (state, _user, _request, match) => {
      competitionOr404(state, Number(match[1]));
      return { body: statistics(...ledgerInputs(state)) };
    },
  ],

  // --- Slips ---
  [
    'GET',
    /^\/api\/competitions\/(\d+)\/slips$/,
    (state, _user, request, match) => {
      competitionOr404(state, Number(match[1]));
      const dates = new Map(state.days.map((day) => [day.id, day.date]));
      const filter = (name: string): number | null =>
        request.query.has(name) ? Number(request.query.get(name) ?? '') : null;
      const [userId, dayId, sheetId] = [filter('user_id'), filter('day_id'), filter('sheet_id')];
      const includeVoid = request.query.get('include_void') === 'true';
      const list = state.slips
        .filter(
          (slip) =>
            (userId === null || slip.user_id === userId) &&
            (dayId === null || slip.day_id === dayId) &&
            (sheetId === null || slip.sheet_id === sheetId) &&
            (includeVoid || !slip.voided_at)
        )
        .sort(
          (a, b) =>
            (dates.get(b.day_id) ?? '').localeCompare(dates.get(a.day_id) ?? '') ||
            b.created_at.localeCompare(a.created_at) ||
            b.id - a.id
        );
      return { body: list.map((slip) => present(state, slip)) };
    },
  ],
  [
    'POST',
    /^\/api\/competitions\/(\d+)\/slips$/,
    (state, user, request, match) => {
      const competition = competitionOr404(state, Number(match[1]));
      const body = request.body as unknown as SlipInput;
      const ownerId = body.user_id ?? user.id;
      if (ownerId !== user.id && user.role !== 'admin') {
        fail(403, 'Only admins can enter bets for someone else');
      }
      if (!state.entries.some((entry) => entry.competition_id === competition.id && entry.user_id === ownerId)) {
        fail(409, `${ownerId === user.id ? 'You are' : 'That person is'} not entered in this competition`);
      }
      // The static export has a detail page for each bet up to this number, so stop there rather than save a bet
      // whose page would not exist.
      if (state.nextSlipId > DEMO_MAX_SLIP_ID) {
        fail(409, 'This demo is full. Press "Reset demo" to start again.');
      }
      const now = new Date().toISOString();
      const slip: Slip = {
        id: state.nextSlipId,
        user_id: ownerId,
        display_name: nameOf(state, ownerId),
        day_id: body.day_id,
        settle_day_id: body.day_id,
        sheet_id: null,
        bet_type: body.bet_type,
        bet_label: '',
        fold_size: null,
        each_way: false,
        unit_stake_pence: 0,
        line_count: 0,
        stake_pence: 0,
        return_pence: null,
        profit_pence: null,
        note: null,
        selections: [],
        created_by: user.id,
        created_by_name: user.display_name,
        created_at: now,
        updated_at: now,
        voided_at: null,
        void_reason: null,
        over_budget: false,
      };
      applySlip(state, slip, body);
      checkBudget(state, slip, body.confirm_over_budget);
      state.nextSlipId += 1;
      state.slips.push(slip);
      syncSheets(state);
      record(state, user, 'slip.created', 'slip', slip.id, {
        competition_id: competition.id,
        user_id: ownerId,
        over_budget: liveStake(state, ownerId) > competition.budget_pence,
        ...summary(slip),
      });
      return { status: 201, body: present(state, slip) };
    },
  ],
  [
    'GET',
    /^\/api\/slips\/(\d+)$/,
    (state, _user, _request, match) => ({ body: present(state, slipOr404(state, Number(match[1]))) }),
  ],
  [
    'PUT',
    /^\/api\/slips\/(\d+)$/,
    (state, user, request, match) => {
      const slip = slipOr404(state, Number(match[1]));
      requireManager(user, slip.user_id);
      if (slip.voided_at) {
        fail(409, 'Restore this bet before editing it');
      }
      const body = request.body as unknown as SlipInput;
      if (body.user_id !== null && body.user_id !== undefined && body.user_id !== slip.user_id) {
        fail(422, 'A bet cannot be moved to someone else; void it and enter it again');
      }
      const before = summary(slip);
      const betBefore = whatWasBet(slip);
      const draft: Slip = structuredClone(slip);
      applySlip(state, draft, body);
      checkBudget(state, draft, body.confirm_over_budget);
      Object.assign(slip, draft);
      const after = summary(slip);
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        slip.updated_at = new Date().toISOString();
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of Object.keys(after)) {
          if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
            changes[key] = { from: before[key], to: after[key] };
          }
        }
        // A return declared for the old bet does not apply to a different one.
        if (slip.return_pence !== null && whatWasBet(slip) !== betBefore) {
          changes.return_pence = { from: slip.return_pence, to: null };
          slip.return_pence = null;
        }
        record(state, user, 'slip.updated', 'slip', slip.id, { changes });
      }
      syncSheets(state);
      return { body: present(state, slip) };
    },
  ],
  [
    'PUT',
    /^\/api\/slips\/(\d+)\/return$/,
    (state, user, request, match) => {
      const slip = slipOr404(state, Number(match[1]));
      requireManager(user, slip.user_id);
      if (slip.voided_at) {
        fail(409, 'This bet is void');
      }
      const value = request.body.return_pence;
      // Whole pence from nothing up to a typo guard, or null to clear it (ReturnPence in app/schemas.py).
      if (
        value !== null &&
        (!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_RETURN_PENCE)
      ) {
        fail(422, 'Return: that return is not allowed');
      }
      const returned = value === null ? null : (value as number);
      if (slip.return_pence !== returned) {
        record(state, user, returned === null ? 'slip.return_cleared' : 'slip.return_set', 'slip', slip.id, {
          changes: { return_pence: { from: slip.return_pence, to: returned } },
        });
        slip.return_pence = returned;
      }
      return { body: present(state, slip) };
    },
  ],
  [
    'POST',
    /^\/api\/slips\/(\d+)\/void$/,
    (state, user, request, match) => {
      const slip = slipOr404(state, Number(match[1]));
      requireManager(user, slip.user_id);
      if (slip.voided_at) {
        fail(409, 'This bet is already void');
      }
      slip.voided_at = new Date().toISOString();
      slip.void_reason = typeof request.body.reason === 'string' && request.body.reason ? request.body.reason : null;
      syncSheets(state);
      record(state, user, 'slip.voided', 'slip', slip.id, { reason: slip.void_reason });
      return { body: present(state, slip) };
    },
  ],
  [
    'POST',
    /^\/api\/slips\/(\d+)\/restore$/,
    (state, user, request, match) => {
      const slip = slipOr404(state, Number(match[1]));
      requireManager(user, slip.user_id);
      if (!slip.voided_at) {
        fail(409, 'This bet is not void');
      }
      const was = { voided_at: slip.voided_at, void_reason: slip.void_reason };
      slip.voided_at = null;
      slip.void_reason = null;
      try {
        checkBudget(state, slip, request.body.confirm_over_budget === true);
      } catch (error) {
        Object.assign(slip, was);
        throw error;
      }
      syncSheets(state);
      record(state, user, 'slip.restored', 'slip', slip.id, {});
      return { body: present(state, slip) };
    },
  ],
  [
    'GET',
    /^\/api\/slips\/(\d+)\/history$/,
    (state, _user, _request, match) => {
      const id = slipOr404(state, Number(match[1])).id;
      return { body: state.audit.filter((entry) => entry.entity_type === 'slip' && entry.entity_id === id) };
    },
  ],

  // --- Sheets (read-only: there are no uploads in the demo) ---
  [
    'GET',
    /^\/api\/competitions\/(\d+)\/sheets$/,
    (state, _user, request, match) => {
      competitionOr404(state, Number(match[1]));
      const dates = new Map(state.days.map((day) => [day.id, day.date]));
      const userId = request.query.get('user_id');
      const dayId = request.query.get('day_id');
      return {
        body: state.sheets
          .filter(
            (sheet) =>
              (userId === null || sheet.user_id === Number(userId)) &&
              (dayId === null || sheet.day_id === Number(dayId))
          )
          .sort(
            (a, b) =>
              (dates.get(b.day_id) ?? '').localeCompare(dates.get(a.day_id) ?? '') ||
              b.created_at.localeCompare(a.created_at) ||
              b.id - a.id
          ),
      };
    },
  ],
  [
    'GET',
    /^\/api\/sheets\/(\d+)$/,
    (state, _user, _request, match) => ({
      body: state.sheets.find((sheet) => sheet.id === Number(match[1])) ?? fail(404, 'Sheet not found'),
    }),
  ],

  // --- Admin (read-only) ---
  [
    'GET',
    /^\/api\/admin\/users$/,
    (state, user) => {
      if (user.role !== 'admin') {
        fail(403, 'Admins only');
      }
      return { body: state.users };
    },
  ],
  [
    'GET',
    /^\/api\/admin\/audit$/,
    (state, user, request) => {
      if (user.role !== 'admin') {
        fail(403, 'Admins only');
      }
      const limit = Number(request.query.get('limit') ?? 100);
      const before = request.query.get('before_id');
      const entity = request.query.get('entity_type');
      const actor = request.query.get('actor_user_id');
      return {
        body: state.audit
          .filter(
            (entry) =>
              (before === null || entry.id < Number(before)) &&
              (!entity || entry.entity_type === entity) &&
              (actor === null || entry.actor_user_id === Number(actor))
          )
          .sort((a, b) => b.id - a.id)
          .slice(0, limit),
      };
    },
  ],
];

function handle(state: DemoState, request: Request): Reply {
  const user = viewingAs(state);
  for (const [method, pattern, handler] of routes) {
    if (method !== request.method) {
      continue;
    }
    const match = pattern.exec(request.path);
    if (match) {
      return handler(state, user, request, match) ?? {};
    }
  }
  // Writing people, competitions, days, entries or sheets would change things a visitor should not.
  if (request.method !== 'GET' && /^\/api\/(admin|sheets|competitions\/\d+\/sheets)/.test(request.path)) {
    return fail(403, NOT_IN_DEMO);
  }
  // Logged so the demo smoke test fails when the UI starts calling a route the mock does not know.
  console.error('The demo mock has no route for', request.method, request.path);
  return fail(404, 'Not found');
}

/** Answers one API call, as `fetch` would: the same URL, the same JSON, the same status codes. */
export function demoFetch(input: string, init: RequestInit = {}): Promise<Response> {
  // As fetch does: a request that was already cancelled is rejected, not answered.
  if (init.signal?.aborted) {
    return Promise.reject(init.signal.reason as Error);
  }
  const url = new URL(input, 'http://demo.invalid');
  let body: Record<string, unknown> = {};
  if (typeof init.body === 'string' && init.body) {
    body = JSON.parse(init.body) as Record<string, unknown>;
  }
  let status = 200;
  let payload: unknown;
  try {
    const reply = handle(demoState(), {
      method: (init.method ?? 'GET').toUpperCase(),
      path: url.pathname,
      query: url.searchParams,
      body,
    });
    status = reply.status ?? 200;
    payload = reply.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    status = error.status;
    payload = { detail: error.detail };
  }
  if (status === 204 || payload === undefined) {
    return Promise.resolve(new Response(null, { status }));
  }
  return Promise.resolve(
    new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })
  );
}
