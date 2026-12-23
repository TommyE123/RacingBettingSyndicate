// Entering what bets paid back. Figures follow app/ledger.py: profit is returns entered so far
// minus everything staked, a return counts on the day of the bet's last leg, and the budget
// is only ever taken up by stakes.
import { chooseCompetition, expect, signIn, test } from "../fixtures";
import { expectHomeTotals, expectLeaderboardRow, expectSlipRow, seedSlip } from "../money-helpers";

test.describe("entering returns", () => {
	test(
		"a member enters a winner and a loser, and the bets, home totals and leaderboard update",
		{ tag: ["@smoke", "@betslips", "@standings"] },
		async ({ page, data, adminApi }) => {
			const member = await data.createUser();
			const rival = await data.createUser();
			const competition = await data.createCompetition({ entrants: [member, rival] });
			const [day] = competition.days;
			await seedSlip(adminApi, competition, member, {
				day,
				horses: [{ name: "Winning Synthetic" }],
				unitStakePence: 1250,
			});
			await seedSlip(adminApi, competition, member, {
				day,
				horses: [{ name: "Losing Synthetic" }],
				unitStakePence: 750,
			});
			await seedSlip(adminApi, competition, rival, {
				day,
				horses: [{ name: "Rival Synthetic" }],
				unitStakePence: 500,
			});
			await chooseCompetition(page, competition);
			await signIn(page, member);

			await expectHomeTotals(page, {
				position: "2nd",
				profit: "−£20.00",
				returnedFromStaked: "£0.00 back from £20.00",
				leftToBet: "£480.00",
				returnsDue: 2,
			});

			await page.getByRole("main").getByRole("link", { name: "Enter returns" }).click();
			await expect(page.getByText("2 to enter · returns count on this day")).toBeVisible();

			// Each unsettled bet has its own box and buttons; the block holding a horse and one
			// "Returned" box is that bet's row.
			const dueRow = (horse: string) =>
				page
					.getByRole("main")
					.locator("div")
					.filter({ has: page.getByText(horse) })
					.filter({ has: page.getByRole("textbox", { name: "Returned" }) })
					.last();

			await dueRow("Winning Synthetic").getByRole("textbox", { name: "Returned" }).fill("40");
			await dueRow("Winning Synthetic").getByRole("button", { name: "Save" }).click();
			await expect(page.getByText("Already entered (1)")).toBeVisible();
			await expect(page.getByText("1 to enter · returns count on this day")).toBeVisible();

			await dueRow("Losing Synthetic").getByRole("button", { name: "Lost" }).click();
			await expect(page.getByText("Already entered (2)")).toBeVisible();
			await expect(page.getByText("Every bet has its return entered.")).toBeVisible();
			await expectSlipRow(page, "Winning Synthetic", {
				staked: "£12.50",
				returned: "£40.00",
				profit: "+£27.50",
				status: "Returned",
			});
			await expectSlipRow(page, "Losing Synthetic", {
				staked: "£7.50",
				returned: "£0.00",
				profit: "−£7.50",
				status: "Lost",
			});

			await expectHomeTotals(page, {
				position: "1st",
				profit: "+£20.00",
				returnedFromStaked: "£40.00 back from £20.00",
				leftToBet: "£480.00",
				returnsDue: 0,
			});

			await page.goto("/dashboard/leaderboard");
			await expectLeaderboardRow(page, member, {
				rank: 1,
				profit: "+£20.00",
				staked: "£20.00",
				returned: "£40.00",
				budget: "£480.00 left",
				returnsDue: "—",
				daysWon: "1",
				days: ["+£20.00"],
			});
			await expectLeaderboardRow(page, rival, {
				rank: 2,
				profit: "−£5.00",
				staked: "£5.00",
				returned: "£0.00",
				budget: "£495.00 left",
				returnsDue: "1",
				daysWon: "—",
				days: ["−£5.00"],
			});
			const main = page.getByRole("main");
			await expect(main.getByText("Syndicate profit").locator("..")).toHaveText("Syndicate profit+£15.00");
			await expect(main.getByText("Returns still due").locator("..")).toHaveText("Returns still due1");
		}
	);

	test(
		"an admin enters a member's return, which counts on the day of the last leg",
		{ tag: ["@smoke", "@admin", "@standings"] },
		async ({ page, data, adminApi }) => {
			const admin = await data.createUser("admin");
			const member = await data.createUser();
			const rival = await data.createUser();
			const competition = await data.createCompetition({ days: ["Day 1", "Day 2"], entrants: [member, rival] });
			const [first, second] = competition.days;
			await seedSlip(adminApi, competition, member, {
				day: first,
				betType: "double",
				horses: [{ name: "Early Synthetic" }, { name: "Late Synthetic", day: second }],
				unitStakePence: 1000,
			});
			await seedSlip(adminApi, competition, rival, {
				day: first,
				horses: [{ name: "Rival Synthetic" }],
				unitStakePence: 500,
			});
			await chooseCompetition(page, competition);
			await signIn(page, admin);

			await page.goto("/dashboard/returns");
			await page.getByRole("combobox", { name: "Whose returns" }).click();
			await page.getByRole("option", { name: member.displayName }).click();
			await expect(page.getByText("Late Synthetic")).toBeVisible();
			await page.getByRole("textbox", { name: "Returned" }).fill("30.00");
			await page.getByRole("button", { name: "Save" }).click();
			await expect(page.getByText(`All done for ${member.displayName}`)).toBeVisible();
			await expectSlipRow(page, "Late Synthetic", {
				staked: "£10.00",
				returned: "£30.00",
				profit: "+£20.00",
				status: "Returned",
			});

			await page.goto("/dashboard/leaderboard");
			await expectLeaderboardRow(page, member, {
				rank: 1,
				profit: "+£20.00",
				staked: "£10.00",
				returned: "£30.00",
				budget: "£490.00 left",
				returnsDue: "—",
				daysWon: "1",
				days: ["−£10.00", "+£30.00"],
			});
			await expectLeaderboardRow(page, rival, {
				rank: 2,
				profit: "−£5.00",
				staked: "£5.00",
				returned: "£0.00",
				budget: "£495.00 left",
				returnsDue: "1",
				daysWon: "1",
				days: ["−£5.00", "—"],
			});

			await signIn(page, member);
			await expectHomeTotals(page, {
				position: "1st",
				profit: "+£20.00",
				returnedFromStaked: "£30.00 back from £10.00",
				leftToBet: "£490.00",
				returnsDue: 0,
			});
		}
	);
});
