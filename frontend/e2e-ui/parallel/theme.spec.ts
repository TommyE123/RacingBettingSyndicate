import type { Page } from "@playwright/test";

import { expect, signIn, test } from "../fixtures";

async function expectScheme(page: Page, scheme: "dark" | "light"): Promise<void> {
	await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${scheme}\\b`));
}

// The service worker would otherwise serve the scripts the no-flash check holds back, out of page.route's reach.
test.use({ serviceWorkers: "block" });

test.describe("light and dark mode", () => {
	test("sign-in follows the OS preference until a mode is chosen", { tag: ["@auth"] }, async ({ page }) => {
		await page.emulateMedia({ colorScheme: "dark" });
		await page.goto("/auth/sign-in");
		await expectScheme(page, "dark");

		await page.emulateMedia({ colorScheme: "light" });
		await expectScheme(page, "light");
	});

	test("a chosen mode beats the OS preference and survives a reload", { tag: ["@auth"] }, async ({ page, data }) => {
		const member = await data.createUser();
		await signIn(page, member);
		await page.emulateMedia({ colorScheme: "light" });
		await page.goto("/dashboard");

		await page.getByRole("button", { name: "Switch to dark mode" }).click();
		await expectScheme(page, "dark");

		// Holding back the app's scripts shows what is painted before React runs: it must already be dark.
		await page.route("**/_next/static/**/*.js", (route) => route.abort());
		await page.reload();
		await expectScheme(page, "dark");
		await page.unroute("**/_next/static/**/*.js");

		await page.reload();
		await page.getByRole("button", { name: "Switch to light mode" }).click();
		await expectScheme(page, "light");
	});
});
