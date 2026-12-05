import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { ComboSearchModule } from "./ComboSearchModule";

function renderComboSearchModule() {
	const router = createMemoryRouter(
		[{ path: "/", element: <ComboSearchModule /> }],
		{ initialEntries: ["/"] },
	);

	return render(<RouterProvider router={router} />);
}

describe("ComboSearchModule", () => {
	test("shows no weapons before a damage is typed", async () => {
		const screen = await renderComboSearchModule();

		expect(
			screen.container.querySelectorAll('[data-testid="combo-search-row"]')
				.length,
		).toBe(0);
	});

	test("lists weapons once a damage is typed", async () => {
		const screen = await renderComboSearchModule();

		await screen.getByTestId("combo-search-input").fill("70");

		await expect
			.element(screen.getByTestId("combo-search-row").first())
			.toBeVisible();
	});

	test("caps the damage at 99", async () => {
		const screen = await renderComboSearchModule();
		const input = screen.getByTestId("combo-search-input");

		await input.fill("150");

		await expect.element(input).toHaveValue("99");
	});

	test("accepts a zero and one decimal place", async () => {
		const screen = await renderComboSearchModule();
		const input = screen.getByTestId("combo-search-input");

		await input.fill("0.2");

		await expect.element(input).toHaveValue("0.2");
	});

	test("rejects a second decimal place", async () => {
		const screen = await renderComboSearchModule();
		const input = screen.getByTestId("combo-search-input");

		await input.fill("12.34");

		await expect.element(input).toHaveValue("");
	});
});
