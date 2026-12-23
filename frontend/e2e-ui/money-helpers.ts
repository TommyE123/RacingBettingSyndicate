// Helpers for the specs about money: seeding bets through the admin API, and reading the
// figures the home page, leaderboard and bet lists show for them.
import type { APIRequestContext, Locator, Page } from "@playwright/test";

import { expect, type TestCompetition, type TestDay, type TestUser } from "./fixtures";

export interface SeedSlip {
	// The day the bet was placed; the stake counts on it.
	day: TestDay;
	// One leg per horse; a leg without a day runs on the day the bet was placed.
	horses: { name: string; day?: TestDay }[];
	unitStakePence: number;
	betType?: "single" | "double";
	returnPence?: number;
}

// Enters a bet for a member, as an admin does from a paper sheet, and returns its ID.
export async function seedSlip(
	adminApi: APIRequestContext,
	competition: TestCompetition,
	user: TestUser,
	{ day, horses, unitStakePence, betType = "single", returnPence }: SeedSlip
): Promise<number> {
	const created = await adminApi.post(`/api/competitions/${competition.id}/slips`, {
		data: {
			user_id: user.id,
			day_id: day.id,
			bet_type: betType,
			unit_stake_pence: unitStakePence,
			selections: horses.map((horse) => ({
				day_id: (horse.day ?? day).id,
				race_time: "14:30",
				horse_name: horse.name,
			})),
		},
	});
	expect(created.status(), await created.text()).toBe(201);
	const { id } = (await created.json()) as { id: number };
	if (returnPence !== undefined) {
		const saved = await adminApi.put(`/api/slips/${id}/return`, { data: { return_pence: returnPence } });
		expect(saved.status(), await saved.text()).toBe(200);
	}
	return id;
}

export interface HomeTotals {
	position: string;
	profit: string;
	returnedFromStaked: string;
	leftToBet: string;
	returnsDue: number;
}

// Loads the home page and checks the signed-in member's four figures.
export async function expectHomeTotals(page: Page, totals: HomeTotals): Promise<void> {
	await page.goto("/dashboard");
	const main = page.getByRole("main");
	// A figure sits in the same block as its label.
	const figure = (label: string): Locator => main.getByText(label, { exact: true }).locator("..");
	await expect(figure("Position")).toHaveText(`Position${totals.position}`);
	await expect(figure("Profit / loss")).toHaveText(`Profit / loss${totals.profit}`);
	await expect(main.getByText(totals.returnedFromStaked, { exact: true })).toBeVisible();
	await expect(figure("Left to bet")).toHaveText(`Left to bet${totals.leftToBet}`);
	await expect(figure("Returns due")).toHaveText(`Returns due${totals.returnsDue}`);
}

// The cells of one person's leaderboard row, after its position and name.
export interface LeaderboardRow {
	rank: number;
	profit: string;
	staked: string;
	returned: string;
	budget: string;
	returnsDue: string;
	daysWon: string;
	// One per competition day: that day's profit, or "—" for a day with nothing on it.
	days: string[];
}

export async function expectLeaderboardRow(page: Page, user: TestUser, row: LeaderboardRow): Promise<void> {
	await expect(page.getByRole("row", { name: new RegExp(user.displayName) }).getByRole("cell")).toHaveText([
		String(row.rank),
		user.displayName,
		row.profit,
		row.staked,
		row.returned,
		row.budget,
		row.returnsDue,
		row.daysWon,
		...row.days,
	]);
}

// Checks the money and status cells of a bet in a list, found by one of its horses.
export async function expectSlipRow(
	page: Page,
	horse: string,
	expected: { staked: string; returned: string; profit: string; status: string }
): Promise<void> {
	const row = page.getByRole("row", { name: new RegExp(horse) });
	// The money and status columns are the four before the last (action) column, whether or
	// not the list has a "Who" column.
	const cells = row.getByRole("cell");
	await expect(row).toBeVisible();
	const first = (await cells.count()) - 5;
	await expect(cells.nth(first)).toHaveText(expected.staked);
	await expect(cells.nth(first + 1)).toHaveText(expected.returned);
	await expect(cells.nth(first + 2)).toHaveText(expected.profit);
	await expect(cells.nth(first + 3)).toHaveText(expected.status);
}
