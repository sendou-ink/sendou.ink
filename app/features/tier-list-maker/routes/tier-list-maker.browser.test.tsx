import { flush } from "solid-js";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render";
import TierListMakerPage from "./tier-list-maker";

test("keeps the tier rows when the list is reset", async () => {
	const screen = await render(() => <TierListMakerPage />);
	await expect
		.element(screen.getByText("Drop items here").first())
		.toBeVisible();
	const rows = tierRows(screen.container);

	await screen.getByRole("button", { name: "Reset" }).click();
	await screen
		.getByRole("dialog")
		.getByRole("button", { name: "Reset" })
		.click();
	flush();

	const rowsAfter = tierRows(screen.container);
	expect(rows.every((row, i) => row === rowsAfter[i])).toBe(true);
});

test("keeps the focus on the handle of a renamed tier when its keyboard drag is cancelled", async () => {
	const screen = await render(() => <TierListMakerPage />);
	await screen.getByRole("button", { name: "A", exact: true }).click();
	await screen.getByRole("textbox", { name: "Tier name" }).fill("Great");
	await userEvent.keyboard("{Escape}");
	const handle = screen
		.getByRole("button", { name: "Reorder tier" })
		.nth(1)
		.element() as HTMLElement;
	handle.focus();

	await userEvent.keyboard("[Space][ArrowDown][Escape]");
	flush();

	expect(document.activeElement).toBe(handle);
});

function tierRows(container: HTMLElement) {
	return [...container.querySelectorAll("[data-tier-id]")];
}
