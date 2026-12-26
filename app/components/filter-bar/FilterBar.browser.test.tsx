import { createMemo, createSignal, For } from "solid-js";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { SendouButton } from "../elements/Button";
import { FilterBar } from "./FilterBar";

const LOGGED_IN = { user: { id: 1 } as unknown as LoggedInUser };

const MODES = ["SZ", "TC", "RM"];

function TestFilterBar(props: {
	initialMode?: string | null;
	initialWeapon?: string | null;
	initialRank?: string | null;
}) {
	const [mode, setMode] = createSignal<string | null>(
		() => props.initialMode ?? null,
	);
	const [weapon, setWeapon] = createSignal<string | null>(
		() => props.initialWeapon ?? null,
	);
	// unlike the other pills this one seeds a value when added from the menu
	const [rank, setRank] = createSignal<string | null>(
		() => props.initialRank ?? null,
	);

	return (
		<FilterBar
			pills={[
				{
					key: "mode",
					name: "Mode",
					get formattedValue() {
						return mode();
					},
					onRemove: () => setMode(null),
					get popover() {
						return (
							<div>
								<For each={MODES}>
									{(value) => (
										<button type="button" onClick={() => setMode(value)}>
											Set {value}
										</button>
									)}
								</For>
							</div>
						);
					},
				},
				{
					key: "weapon",
					name: "Weapon",
					get formattedValue() {
						return weapon();
					},
					onRemove: () => setWeapon(null),
					get popover() {
						return (
							<button type="button" onClick={() => setWeapon("Splattershot")}>
								Set Splattershot
							</button>
						);
					},
				},
				{
					key: "rank",
					name: "Rank",
					get formattedValue() {
						return rank();
					},
					onAdd: () => setRank("S+"),
					onRemove: () => setRank(null),
					get popover() {
						return (
							<button type="button" onClick={() => setRank("X")}>
								Set X
							</button>
						);
					},
				},
			]}
			onReset={
				mode() !== null || weapon() !== null || rank() !== null
					? () => {
							setMode(null);
							setWeapon(null);
							setRank(null);
						}
					: undefined
			}
			actions={<SendouButton>Save as default</SendouButton>}
		/>
	);
}

function TestHighlightsFilterBar() {
	const [highlights, setHighlights] = createSignal(true);

	return (
		<FilterBar
			pills={[
				{
					key: "highlights",
					name: "Highlights",
					get formattedValue() {
						return highlights() ? "Only" : null;
					},
					usableLoggedOut: true,
					onRemove: () => setHighlights(false),
					get popover() {
						return (
							<button
								type="button"
								onClick={() => setHighlights(!highlights())}
							>
								Toggle highlights
							</button>
						);
					},
				},
			]}
		/>
	);
}

function TestSlowResultsFilterBar() {
	const [type, setType] = createSignal<string | null>(null);
	const results = createMemo(() =>
		type() === null ? "all" : new Promise<string>(() => {}),
	);

	return (
		<>
			<FilterBar
				pills={[
					{
						key: "type",
						name: "Type",
						formattedValue: null,
						onAdd: () => setType("any"),
						onRemove: () => setType("none"),
						get popover() {
							return <div>Type options</div>;
						},
					},
				]}
			/>
			<div>Results: {results()}</div>
		</>
	);
}

describe("FilterBar", () => {
	test("renders a set pill with its name and formatted value", async () => {
		const screen = await render(
			() => <TestFilterBar initialMode="SZ" />,
			LOGGED_IN,
		);

		await expect
			.element(screen.getByRole("button", { name: /Mode.*SZ/ }))
			.toBeVisible();
	});

	test("updates the pill value instantly when changed in the popover", async () => {
		const screen = await render(
			() => <TestFilterBar initialMode="SZ" />,
			LOGGED_IN,
		);

		await screen.getByRole("button", { name: "Mode SZ" }).click();
		await screen.getByRole("button", { name: "Set TC" }).click();

		await expect
			.element(screen.getByRole("button", { name: "Mode TC" }))
			.toBeVisible();
	});

	test("hides a pill at its default value behind the add filter menu", async () => {
		const screen = await render(() => <TestFilterBar />, LOGGED_IN);

		await expect
			.element(screen.getByRole("button", { name: /Mode/ }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: /Weapon/ }))
			.not.toBeInTheDocument();

		await screen.getByRole("button", { name: "Filter" }).click();

		await expect
			.element(screen.getByRole("menuitem", { name: "Weapon" }))
			.toBeVisible();
	});

	test("adding a pill opens its popover and keeps the pill visible while unset", async () => {
		const screen = await render(() => <TestFilterBar />, LOGGED_IN);

		await screen.getByRole("button", { name: "Filter" }).click();
		await screen.getByRole("menuitem", { name: "Weapon" }).click();

		await expect
			.element(screen.getByRole("button", { name: "Set Splattershot" }))
			.toBeVisible();

		await screen.getByRole("button", { name: "Set Splattershot" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Weapon.*Splattershot/ }))
			.toBeVisible();
	});

	test("removing a pill hides it again", async () => {
		const screen = await render(
			() => <TestFilterBar initialWeapon="Splattershot" />,
			LOGGED_IN,
		);

		await screen.getByRole("button", { name: "Remove Weapon filter" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Weapon/ }))
			.not.toBeInTheDocument();
	});

	test("adding a pill seeds its starting value via onAdd", async () => {
		const screen = await render(() => <TestFilterBar />, LOGGED_IN);

		await screen.getByRole("button", { name: "Filter" }).click();
		await screen.getByRole("menuitem", { name: "Rank" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Rank.*S\+/ }))
			.toBeVisible();
	});

	test("adds and removes a pill without waiting for the results it filters", async () => {
		const screen = await render(() => <TestSlowResultsFilterBar />, LOGGED_IN);

		await screen.getByRole("button", { name: "Filter" }).click();
		await screen.getByRole("menuitem", { name: "Type" }).click();

		await expect.element(screen.getByText("Type options")).toBeVisible();

		await userEvent.keyboard("{Escape}");
		await screen.getByRole("button", { name: "Remove Type filter" }).click();

		await expect
			.element(screen.getByRole("button", { name: "Remove Type filter" }))
			.not.toBeInTheDocument();
	});

	test("renders the reset button and the actions slot", async () => {
		const screen = await render(
			() => <TestFilterBar initialMode="SZ" />,
			LOGGED_IN,
		);

		await expect
			.element(screen.getByRole("button", { name: "Reset" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Save as default" }))
			.toBeVisible();
	});

	test("resetting hides an added pill that was left unset", async () => {
		const screen = await render(
			() => <TestFilterBar initialMode="SZ" />,
			LOGGED_IN,
		);

		await screen.getByRole("button", { name: "Filter", exact: true }).click();
		await screen.getByRole("menuitem", { name: "Weapon" }).click();

		// adding a pill opens its popover, which blocks the reset button beneath it
		await userEvent.keyboard("{Escape}");

		await screen.getByRole("button", { name: "Reset" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Weapon/ }))
			.not.toBeInTheDocument();
	});

	test("prompts a logged out user to log in instead of opening a pill", async () => {
		const screen = await render(() => <TestFilterBar initialMode="SZ" />);

		await screen.getByRole("button", { name: "Mode SZ" }).click();

		await expect
			.element(screen.getByText("Log in to use this"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Set SZ" }))
			.not.toBeInTheDocument();
	});

	test("prompts a logged out user to log in instead of opening the add filter menu", async () => {
		const screen = await render(() => <TestFilterBar />);

		await screen.getByRole("button", { name: "Filter" }).click();

		await expect
			.element(screen.getByText("Log in to use this"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("menuitem", { name: "Mode" }))
			.not.toBeInTheDocument();
	});

	test("keeps a pill marked usable logged out on the bar and out of the log in prompt", async () => {
		const screen = await render(() => <TestHighlightsFilterBar />);

		await screen.getByRole("button", { name: "Highlights Only" }).click();
		await screen.getByRole("button", { name: "Toggle highlights" }).click();

		// still there to be turned back on, without a remove button now that it is off
		await expect
			.element(screen.getByRole("button", { name: "Highlights", exact: true }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Remove Highlights filter" }))
			.not.toBeInTheDocument();
	});

	test("hides the add filter menu when every pill is visible", async () => {
		const screen = await render(
			() => (
				<TestFilterBar
					initialMode="SZ"
					initialWeapon="Splattershot"
					initialRank="X"
				/>
			),
			LOGGED_IN,
		);

		await expect
			.element(screen.getByRole("button", { name: "Filter", exact: true }))
			.not.toBeInTheDocument();
	});
});
