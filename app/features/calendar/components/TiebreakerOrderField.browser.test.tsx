import * as React from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { TournamentTiebreaker } from "~/db/tables-json";
import { TiebreakerOrderSettingField } from "./BracketProgressionFormFields";

const ROUND_ROBIN_DEFAULT_ORDER: TournamentTiebreaker[] = [
	"WINS_AGAINST_TIED",
	"MAP_RECORD",
	"KNOCKOUTS",
];

const CUSTOM_ROUND_ROBIN_ORDER: TournamentTiebreaker[] = [
	"MAP_RECORD",
	"WINS_AGAINST_TIED",
	"KNOCKOUTS",
];

const SWISS_DEFAULT_ORDER: TournamentTiebreaker[] = [
	"LOSSES_AGAINST_TIED",
	"OPPONENT_SET_WIN_PERCENTAGE",
	"MAP_RECORD",
	"OPPONENT_MAP_WIN_PERCENTAGE",
];

async function renderField({
	type = "round_robin",
	order = [],
	onChange = vi.fn(),
}: {
	type?: "round_robin" | "swiss";
	order?: TournamentTiebreaker[];
	onChange?: (order: TournamentTiebreaker[]) => void;
} = {}) {
	const router = createMemoryRouter(
		[
			{
				path: "/",
				element: (
					<OrderSettingHarness
						type={type}
						initialOrder={order}
						onChange={onChange}
					/>
				),
			},
		],
		{ initialEntries: ["/"] },
	);

	return { screen: await render(<RouterProvider router={router} />), onChange };
}

function OrderSettingHarness({
	type,
	initialOrder,
	onChange,
}: {
	type: "round_robin" | "swiss";
	initialOrder: TournamentTiebreaker[];
	onChange: (order: TournamentTiebreaker[]) => void;
}) {
	const [order, setOrder] = React.useState(initialOrder);

	return (
		<TiebreakerOrderSettingField
			name="tiebreakers"
			type={type}
			value={order}
			onChange={(nextOrder) => {
				onChange(nextOrder);
				setOrder(nextOrder);
			}}
		/>
	);
}

describe("TiebreakerOrderSettingField", () => {
	test("round robin uses a checked default checkbox and opens the order inline", async () => {
		const { screen, onChange } = await renderField();
		const defaultCheckbox = screen.getByRole("checkbox", {
			name: "Use default tiebreaker order",
		});

		await expect.element(defaultCheckbox).toBeChecked();
		await expect
			.element(screen.getByRole("button", { name: /Move .* up/ }))
			.not.toBeInTheDocument();

		await defaultCheckbox.click();
		expect(onChange).toHaveBeenCalledWith(ROUND_ROBIN_DEFAULT_ORDER);
		await expect.element(defaultCheckbox).not.toBeChecked();
		await expect
			.element(screen.getByRole("button", { name: /Move .* up/ }).first())
			.toBeVisible();
		await expect
			.element(
				screen.getByRole("button", {
					name: "Drag to reorder Set wins and losses",
				}),
			)
			.not.toBeInTheDocument();
	});

	test("round robin resets the list without enabling default-order mode", async () => {
		const customOrder: TournamentTiebreaker[] = [
			"MAP_RECORD",
			"SET_RECORD",
			"WINS_AGAINST_TIED",
			"KNOCKOUTS",
		];
		const { screen, onChange } = await renderField({
			order: customOrder,
		});

		await screen
			.getByRole("button", { name: "Reset to default order" })
			.click();

		expect(onChange).toHaveBeenCalledWith(ROUND_ROBIN_DEFAULT_ORDER);
		await expect
			.element(
				screen.getByRole("checkbox", {
					name: "Use default tiebreaker order",
				}),
			)
			.not.toBeChecked();
		await expect
			.element(screen.getByRole("button", { name: /Move .* up/ }).first())
			.toBeVisible();
	});

	test("checking default-order mode clears the saved custom order", async () => {
		const { screen, onChange } = await renderField({
			order: CUSTOM_ROUND_ROBIN_ORDER,
		});
		const defaultCheckbox = screen.getByRole("checkbox", {
			name: "Use default tiebreaker order",
		});

		await defaultCheckbox.click();

		expect(onChange).toHaveBeenCalledWith([]);
		await expect.element(defaultCheckbox).toBeChecked();
		await expect
			.element(screen.getByRole("button", { name: /Move .* up/ }))
			.not.toBeInTheDocument();
	});

	test("Swiss shows its order while defaults are disabled and can reset", async () => {
		const { screen, onChange } = await renderField({ type: "swiss" });
		const defaultCheckbox = screen.getByRole("checkbox", {
			name: "Use default tiebreaker order",
		});

		await expect.element(defaultCheckbox).toBeChecked();
		await defaultCheckbox.click();
		expect(onChange).toHaveBeenCalledWith(SWISS_DEFAULT_ORDER);
		await expect
			.element(screen.getByRole("button", { name: /Move .* up/ }).first())
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Back to bracket settings" }))
			.not.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Customize tiebreaker order" }),
			)
			.not.toBeInTheDocument();
		await screen
			.getByRole("button", { name: "Reset to default order" })
			.click();

		expect(onChange).toHaveBeenLastCalledWith(SWISS_DEFAULT_ORDER);
		await expect.element(defaultCheckbox).not.toBeChecked();
		await expect
			.element(screen.getByRole("button", { name: /Move .* up/ }).first())
			.toBeVisible();
	});

	test("dragging with the keyboard changes order and preserves arrow controls", async () => {
		const { screen, onChange } = await renderField({
			order: CUSTOM_ROUND_ROBIN_ORDER,
		});
		const dragHandle = screen.getByRole("button", {
			name: "Drag to reorder Maps knocked out",
		});

		dragHandle.element().focus();
		await userEvent.keyboard("{Space}");
		await userEvent.keyboard("{ArrowUp}");
		await userEvent.keyboard("{Space}");

		expect(onChange).toHaveBeenCalledWith([
			"MAP_RECORD",
			"KNOCKOUTS",
			"WINS_AGAINST_TIED",
		]);
		await expect
			.element(
				screen.getByRole("button", {
					name: "Move Maps knocked out up",
				}),
			)
			.toBeVisible();
		await expect
			.element(
				screen.getByRole("button", {
					name: "Move Maps knocked out down",
				}),
			)
			.toBeVisible();
	});

	test("the up arrow still reorders tiebreakers", async () => {
		const { screen, onChange } = await renderField({
			order: CUSTOM_ROUND_ROBIN_ORDER,
		});

		await screen
			.getByRole("button", { name: "Move Wins against tied opponents up" })
			.click();

		expect(onChange).toHaveBeenCalledWith([
			"WINS_AGAINST_TIED",
			"MAP_RECORD",
			"KNOCKOUTS",
		]);
	});
});
