// A bet's own page: editing, voiding and restoring. Figures follow app/routers/bets.py: a
// change to the day placed, bet type, perm size, each way, stake or a horse's day makes it a
// different bet, so its return is cleared; correcting wording keeps it. A void bet counts for
// nothing until it is restored.
import type { APIRequestContext, Locator, Page } from "@playwright/test";

import { chooseCompetition, expect, signIn, test, type TestData } from "../fixtures";
import { expectHomeTotals, expectLeaderboardRow, seedSlip } from "../money-helpers";

// A member's £10 win double, both legs on the first of two days, that returned £30.
async function openSettledDouble(page: Page, data: TestData, adminApi: APIRequestContext) {
	const member = await data.createUser();
	const competition = await data.createCompetition({ days: ["Day 1", "Day 2"], entrants: [member] });
	const id = await seedSlip(adminApi, competition, member, {
		day: competition.days[0],
		betType: "double",
		horses: [{ name: "First Synthetic" }, { name: "Second Synthetic" }],
		unitStakePence: 1000,
		returnPence: 3000,
	});
	await chooseCompetition(page, competition);
	await signIn(page, member);
	await page.goto(`/dashboard/bets/${id}`);
	await expectMoney(page, { staked: "£10.00", returned: "£30.00", profit: "+£20.00" });
	return { member, competition };
}

async function expectMoney(page: Page, expected: { staked: string; returned: string; profit: string }): Promise<void> {
	const card: Locator = page.locator(".MuiCard-root").filter({ has: page.getByText("Money", { exact: true }) });
	const line = (label: string): Locator => card.getByText(label, { exact: true }).locator("..");
	await expect(line("Staked")).toHaveText(`Staked${expected.staked}`);
	await expect(line("Returned")).toHaveText(`Returned${expected.returned}`);
	await expect(line("Profit")).toHaveText(`Profit${expected.profit}`);
}

const clearingEdits: {
	what: string;
	change: (page: Page) => Promise<void>;
	headline: string;
	stake: string;
	profit: string;
	left: string;
	// Profit on each of the two days once the return is gone: the stake, on the day placed.
	days: string[];
	countsOn: string;
}[] = [
	{
		what: "the stake",
		change: async (page) => {
			await page.getByRole("textbox", { name: "Stake per bet" }).fill("15");
		},
		headline: "£15 Double",
		stake: "£15.00",
		profit: "−£15.00",
		left: "£485.00 left",
		days: ["−£15.00", "—"],
		countsOn: "Day 1",
	},
	{
		what: "the bet type",
		change: async (page) => {
			await page.getByRole("combobox", { name: "Bet type" }).click();
			await page.getByRole("option", { name: "Accumulator" }).click();
		},
		headline: "£10 Accumulator",
		stake: "£10.00",
		profit: "−£10.00",
		left: "£490.00 left",
		days: ["−£10.00", "—"],
		countsOn: "Day 1",
	},
	{
		what: "each way",
		change: async (page) => {
			await page.getByLabel("Win only").check();
		},
		headline: "£10 e/w Double",
		stake: "£20.00",
		profit: "−£20.00",
		left: "£480.00 left",
		days: ["−£20.00", "—"],
		countsOn: "Day 1",
	},
	{
		what: "a horse's day",
		change: async (page) => {
			await page.getByRole("combobox", { name: "Day (horse 2)" }).click();
			await page.getByRole("option", { name: /Day 2$/ }).click();
		},
		headline: "£10 Double",
		stake: "£10.00",
		profit: "−£10.00",
		left: "£490.00 left",
		days: ["−£10.00", "—"],
		countsOn: "Day 2",
	},
];

test.describe("bet detail, edit, void and restore", () => {
	for (const edit of clearingEdits) {
		test(
			`editing ${edit.what} clears the return`,
			{ tag: ["@smoke", "@betslips"] },
			async ({ page, data, adminApi }) => {
				const { member } = await openSettledDouble(page, data, adminApi);

				await page.getByRole("button", { name: "Edit", exact: true }).click();
				await expect(page.getByText("This bet's return of £30.00 is already entered.")).toBeVisible();
				await edit.change(page);
				await page.getByRole("button", { name: "Save changes" }).click();

				await expect(page.getByRole("heading", { name: edit.headline, exact: true })).toBeVisible();
				await expectMoney(page, { staked: edit.stake, returned: "Not entered yet", profit: "—" });
				await expect(page.getByText("Return counts on").locator("..")).toContainText(edit.countsOn);
				await expect(page.getByText("Return: £30.00 → none")).toBeVisible();

				await page.goto("/dashboard/leaderboard");
				await expectLeaderboardRow(page, member, {
					rank: 1,
					profit: edit.profit,
					staked: edit.stake,
					returned: "£0.00",
					budget: edit.left,
					returnsDue: "1",
					daysWon: "1",
					days: edit.days,
				});
			}
		);
	}

	test(
		"correcting a horse's name, race time and note keeps the return",
		{ tag: ["@smoke", "@betslips"] },
		async ({ page, data, adminApi }) => {
			await openSettledDouble(page, data, adminApi);

			await page.getByRole("button", { name: "Edit", exact: true }).click();
			await page.getByRole("textbox", { name: "Horse" }).first().fill("Corrected Synthetic");
			await page.getByRole("textbox", { name: "Time" }).first().fill("3:15");
			await page.getByRole("textbox", { name: "Note (optional)" }).fill("Spelling fixed");
			await page.getByRole("button", { name: "Save changes" }).click();

			await expect(page.getByRole("listitem").filter({ hasText: "Corrected Synthetic" })).toContainText("15:15");
			await expectMoney(page, { staked: "£10.00", returned: "£30.00", profit: "+£20.00" });
			await expect(page.getByText("Bet edited by")).toBeVisible();
			await expect(page.getByText("Return: £30.00 → none")).toHaveCount(0);
		}
	);

	test(
		"voiding a bet frees its stake from the budget, and restoring takes it back",
		{ tag: ["@smoke", "@betslips", "@standings"] },
		async ({ page, data, adminApi }) => {
			const member = await data.createUser();
			const competition = await data.createCompetition({ budgetPence: 5000, entrants: [member] });
			const [day] = competition.days;
			const id = await seedSlip(adminApi, competition, member, {
				day,
				horses: [{ name: "Voided Synthetic" }],
				unitStakePence: 3000,
				returnPence: 4500,
			});
			await seedSlip(adminApi, competition, member, {
				day,
				horses: [{ name: "Kept Synthetic" }],
				unitStakePence: 1000,
			});
			await chooseCompetition(page, competition);
			await signIn(page, member);
			const withBoth = {
				position: "1st",
				profit: "+£5.00",
				returnedFromStaked: "£45.00 back from £40.00",
				leftToBet: "£10.00",
				returnsDue: 1,
			};
			await expectHomeTotals(page, withBoth);

			await page.goto(`/dashboard/bets/${id}`);
			await page.getByRole("button", { name: "Void", exact: true }).click();
			const dialog = page.getByRole("dialog", { name: "Void this bet?" });
			await dialog.getByLabel("Reason (optional)").fill("Entered twice");
			await dialog.getByRole("button", { name: "Void bet" }).click();
			await expect(
				page.getByText(/: Entered twice\. It does not count towards the budget or the leaderboard\./)
			).toBeVisible();

			await expectHomeTotals(page, {
				position: "1st",
				profit: "−£10.00",
				returnedFromStaked: "£0.00 back from £10.00",
				leftToBet: "£40.00",
				returnsDue: 1,
			});
			await page.goto("/dashboard/bets");
			await expect(page.getByRole("row", { name: /Kept Synthetic/ })).toBeVisible();
			await expect(page.getByRole("row", { name: /Voided Synthetic/ })).toHaveCount(0);

			await page.goto(`/dashboard/bets/${id}`);
			await page.getByRole("button", { name: "Restore" }).click();
			await expect(page.getByRole("button", { name: "Void", exact: true })).toBeVisible();
			await expectMoney(page, { staked: "£30.00", returned: "£45.00", profit: "+£15.00" });

			await expectHomeTotals(page, withBoth);
			await page.goto("/dashboard/leaderboard");
			await expectLeaderboardRow(page, member, {
				rank: 1,
				profit: "+£5.00",
				staked: "£40.00",
				returned: "£45.00",
				budget: "£10.00 left",
				returnsDue: "1",
				daysWon: "1",
				days: ["+£5.00"],
			});
		}
	);
});
