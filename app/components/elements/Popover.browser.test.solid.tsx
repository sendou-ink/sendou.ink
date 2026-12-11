// twin-of: Popover.browser.test.tsx@cf0a08a3b7f6
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
import { SendouPopover } from "./Popover";
import { SendouSelect, SendouSelectItem } from "./Select";

function PopoverWithSelect() {
	return (
		<SendouPopover trigger={<button type="button">Filters</button>}>
			<SendouSelect
				label="Season"
				items={[{ id: 1, name: "Season 1" }]}
				placeholder="Pick a season"
			>
				{(item: { id: number; name: string }) => (
					<SendouSelectItem id={item.id}>{item.name}</SendouSelectItem>
				)}
			</SendouSelect>
		</SendouPopover>
	);
}

describe("SendouPopover", () => {
	test("stays open when a select nested inside it is opened", async () => {
		const screen = await render(() => <PopoverWithSelect />);

		await screen.getByRole("button", { name: "Filters" }).click();
		await screen.getByRole("button", { name: /Pick a season/ }).click();

		await expect
			.element(screen.getByRole("option", { name: "Season 1" }))
			.toBeVisible();
	});

	test("tabbing out closes the popover", async () => {
		const screen = await render(() => (
			<>
				<SendouPopover trigger={<button type="button">Open</button>}>
					<button type="button">Inside</button>
				</SendouPopover>
				<button type="button">After</button>
			</>
		));

		await screen.getByRole("button", { name: "Open" }).click();
		await expect.element(screen.getByRole("dialog")).toBeVisible();

		await userEvent.keyboard("{Tab}");
		await expect
			.element(screen.getByRole("button", { name: "Inside" }))
			.toHaveFocus();
		await expect.element(screen.getByRole("dialog")).toBeVisible();

		await userEvent.keyboard("{Tab}");
		await expect
			.element(screen.getByRole("button", { name: "After" }))
			.toHaveFocus();
		await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
	});
});
