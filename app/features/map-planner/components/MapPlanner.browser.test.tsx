import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { toastQueue } from "~/components/elements/Toast";
import { UserProvider } from "~/features/auth/core/user";
import type { MapNoteTabDraft } from "~/features/map-notes/core/MapNote";
import { MAP_NOTES_URL } from "~/features/map-notes/map-notes-urls";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEncoding from "../core/PlanEncoding";
import { autosavedPlanPersisted } from "../plans-persisted";
import { planLinkPath } from "../plans-urls";
import { planOf, typicalPlan } from "../tests/fixtures";
import { MapPlanner } from "./MapPlanner";

afterEach(() => {
	vi.restoreAllMocks();
	window.history.replaceState(null, "", window.location.pathname);
	window.localStorage.removeItem(autosavedPlanPersisted.key);
});

async function renderPlanner(search = "") {
	window.history.replaceState(null, "", `${window.location.pathname}${search}`);
	const router = createBrowserRouter([
		{ path: "*", element: <MapPlanner noteTeams={[]} /> },
	]);

	return render(<RouterProvider router={router} />);
}

/** The tabs of the autosaved plan. */
function autosavedTabs() {
	const saved = PersistedState.read(autosavedPlanPersisted);
	if (!saved) return null;

	const decoded = PlanEncoding.decode(saved);
	return decoded.ok ? decoded.plan.tabs : null;
}

/** The board of the first tab of the autosaved plan. */
function autosavedPlan() {
	return autosavedTabs()?.[0].board ?? null;
}

function planStageId(encoded: string) {
	const decoded = PlanEncoding.decode(encoded);
	return decoded.ok ? decoded.plan.tabs[0].board.stageId : null;
}

function linkedPlan() {
	const plan = typicalPlan();
	plan.stageId = 3;
	plan.slots = plan.slots.map((player, slot) => (slot === 0 ? player : null));
	return plan;
}

describe("MapPlanner", () => {
	test("restores the autosaved plan with its map shown", async () => {
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(typicalPlan())),
		);

		const screen = await renderPlanner();

		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.not.toHaveAttribute("aria-label", "Add player");
		await expect
			.element(
				screen
					.getByTestId("plan-stage-picker-button")
					.getByRole("img", { name: "Sturgeon Shipyard" }),
			)
			.toBeInTheDocument();
	});

	test("the stage picker makes the map blank, one undo step", async () => {
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(typicalPlan())),
		);
		const screen = await renderPlanner();

		await screen.getByTestId("plan-stage-picker-button").click();
		await screen.getByTestId("plan-stage-blank").click();

		await vi.waitFor(() => expect(autosavedPlan()?.stageId).toBeNull());
		await expect
			.element(
				screen
					.getByTestId("plan-stage-picker-button")
					.getByRole("img", { name: "Sturgeon Shipyard" }),
			)
			.not.toBeInTheDocument();

		await screen.getByTestId("plan-undo-button").click();
		await vi.waitFor(() => expect(autosavedPlan()).toEqual(typicalPlan()));
	});

	test("autosaves after a change once a map is picked", async () => {
		const screen = await renderPlanner();
		expect(autosavedPlan()).toBeNull();

		await screen.getByTestId("plan-stage-3").click();

		await vi.waitFor(() => expect(autosavedPlan()?.stageId).toBe(3));
	});

	test("opens the plan of a link over the autosaved one, undo bringing that back", async () => {
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(typicalPlan())),
		);
		const path = planLinkPath(planOf(linkedPlan()))!;

		const screen = await renderPlanner(path.slice(path.indexOf("?")));

		await expect
			.element(screen.getByTestId("plan-slot-1"))
			.toHaveAttribute("aria-label", "Add player");
		await vi.waitFor(() => expect(window.location.search).toBe(""));
		await vi.waitFor(() => expect(autosavedPlan()).toEqual(linkedPlan()));

		await screen.getByTestId("plan-undo-button").click();

		await expect
			.element(screen.getByTestId("plan-slot-1"))
			.not.toHaveAttribute("aria-label", "Add player");
	});

	test("a stage and mode link opens an empty plan of that map", async () => {
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(typicalPlan())),
		);

		await renderPlanner("?stage=5&mode=TC");

		await vi.waitFor(() =>
			expect(autosavedPlan()).toEqual(
				PlanDocument.empty({ stageId: 5, mode: "TC" }),
			),
		);
	});

	test("tells when the plan of a link can't be opened", async () => {
		const addToast = vi.spyOn(toastQueue, "add");

		await renderPlanner("?plan=broken");

		await vi.waitFor(() =>
			expect(addToast).toHaveBeenCalledWith({
				message: "The plan in this link couldn't be opened",
				variant: "error",
			}),
		);
	});

	test("opens a plan file as one undo step", async () => {
		const screen = await renderPlanner();
		const file = new File(
			[PlanEncoding.encode(planOf(linkedPlan()))],
			"plan.json",
		);

		await userEvent.upload(screen.getByTestId("plan-file-input"), file);

		await vi.waitFor(() => expect(autosavedPlan()).toEqual(linkedPlan()));
		await screen.getByTestId("plan-undo-button").click();
		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.toHaveAttribute("aria-label", "Add player");
	});

	test("tells an old tldraw planner file apart", async () => {
		const addToast = vi.spyOn(toastQueue, "add");
		const screen = await renderPlanner();
		const file = new File(
			[JSON.stringify({ tldrawFileFormatVersion: 1, schema: {}, records: [] })],
			"plan.tldr",
		);

		await userEvent.upload(screen.getByTestId("plan-file-input"), file);

		await vi.waitFor(() =>
			expect(addToast).toHaveBeenCalledWith({
				message:
					"Plans from the old planner (.tldr files) can't be opened anymore",
				variant: "error",
			}),
		);
	});
});

async function renderWithPlan() {
	PersistedState.write(
		autosavedPlanPersisted,
		PlanEncoding.encode(planOf(typicalPlan())),
	);
	return renderPlanner();
}

describe("MapPlanner hotkeys", () => {
	beforeEach(async () => {
		await page.viewport(1280, 800);
	});

	test("a number key on an empty slot opens its weapon picker, the search focused", async () => {
		const screen = await renderPlanner();
		await screen.getByTestId("plan-stage-3").click();

		await userEvent.keyboard("2");

		await expect
			.element(screen.getByTestId("plan-weapon-search"))
			.toHaveFocus();
	});

	test("state letters change the selected player, and Ctrl+Z undoes them", async () => {
		const screen = await renderWithPlan();
		const slot = screen.getByTestId("plan-slot-0");

		await userEvent.keyboard("1");
		await expect.element(slot).toHaveAttribute("aria-pressed", "true");
		await userEvent.keyboard("d");
		await expect.element(slot).toHaveAttribute("data-status", "dead");

		await userEvent.keyboard("{Control>}z{/Control}");
		await expect.element(slot).toHaveAttribute("data-status", "normal");
	});

	test("hotkeys don't fire while typing a label, which Enter starts", async () => {
		const screen = await renderWithPlan();
		const label = screen.getByTestId("plan-slot-0-label");

		await userEvent.keyboard("1");
		await userEvent.keyboard("{Enter}");
		await expect.element(label).toHaveFocus();
		await userEvent.keyboard("d");

		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.toHaveAttribute("data-status", "normal");
	});

	test("select all and Delete remove every drawing", async () => {
		await renderWithPlan();

		await userEvent.keyboard("{Control>}a{/Control}");
		await userEvent.keyboard("{Delete}");

		await vi.waitFor(() => expect(autosavedPlan()?.drawings).toEqual([]));
	});

	test("a tool's key takes it in hand", async () => {
		const screen = await renderWithPlan();

		await userEvent.keyboard("p");

		await expect
			.element(screen.getByTestId("plan-tool-pen"))
			.toHaveAttribute("aria-pressed", "true");
	});

	test("? opens the cheat sheet", async () => {
		const screen = await renderWithPlan();

		await userEvent.keyboard("?");

		await expect.element(screen.getByTestId("plan-hotkey-sheet")).toBeVisible();
	});

	test("the full screen button and F put the page in full screen", async () => {
		const requestFullscreen = vi
			.spyOn(document.documentElement, "requestFullscreen")
			.mockResolvedValue();
		const screen = await renderWithPlan();

		await screen.getByTestId("plan-full-screen-button").click();
		await userEvent.keyboard("f");

		expect(requestFullscreen).toHaveBeenCalledTimes(2);
	});

	test("the callouts button and U show the callouts with their credit, and hide them again", async () => {
		const screen = await renderWithPlan();
		const button = screen.getByTestId("plan-callouts-button");

		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "true");
		await expect
			.element(screen.getByRole("link", { name: /Callouts List/ }))
			.toBeVisible();

		await userEvent.keyboard("u");
		await expect.element(button).toHaveAttribute("aria-pressed", "false");
		await expect
			.element(screen.getByRole("link", { name: /Callouts List/ }))
			.not.toBeInTheDocument();
	});

	test("a stage without callouts has the button disabled", async () => {
		const plan = typicalPlan();
		plan.stageId = 24;
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(plan)),
		);

		const screen = await renderPlanner();

		await expect
			.element(screen.getByTestId("plan-callouts-button"))
			.toBeDisabled();
	});
});

describe("MapPlanner stage picker", () => {
	test("every stage's picture says its size, in the shape the pictures have, so nothing moves as they load", async () => {
		const screen = await renderPlanner();
		await expect.element(screen.getByTestId("plan-stage-0")).toBeVisible();

		const pictures = [
			...window.document.querySelectorAll<HTMLImageElement>(
				'[data-testid^="plan-stage-"]:not([data-testid="plan-stage-picker-button"]) img',
			),
		];
		expect(pictures.length).toBeGreaterThan(20);
		for (const picture of pictures) {
			// the stage pictures are 640×360
			expect(Number(picture.getAttribute("width"))).toBeGreaterThan(0);
			expect(
				Number(picture.getAttribute("height")) /
					Number(picture.getAttribute("width")),
			).toBeCloseTo(360 / 640, 3);
		}
	});
});

describe("MapPlanner stage and mode controls", () => {
	beforeEach(async () => {
		await page.viewport(1280, 800);
	});

	test("the next phase button goes through the layouts of a stage that changes during a game", async () => {
		const screen = await renderPlanner("?stage=7&mode=SZ");
		const button = screen.getByTestId("plan-next-phase-button");

		await button.click();
		await vi.waitFor(() => expect(autosavedPlan()?.variant).toBe("lowTide"));

		await button.click();
		await vi.waitFor(() => expect(autosavedPlan()?.variant).toBeUndefined());
	});

	test("a stage that stays as it is has no next phase button", async () => {
		const screen = await renderPlanner("?stage=0&mode=SZ");

		await expect
			.element(screen.getByTestId("plan-stage-picker-button"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("plan-next-phase-button"))
			.not.toBeInTheDocument();
	});

	test("the Rainmaker count button shows team A's count, then team B's, then none", async () => {
		const screen = await renderPlanner("?stage=0&mode=RM");
		const button = screen.getByTestId("plan-rainmaker-count-button");
		await expect.element(button).toHaveAttribute("aria-pressed", "false");

		await button.click();
		await expect
			.element(button)
			.toHaveAttribute("aria-label", expect.stringContaining("team A"));
		await expect.element(button).toHaveAttribute("aria-pressed", "true");

		await button.click();
		await expect
			.element(button)
			.toHaveAttribute("aria-label", expect.stringContaining("team B"));

		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "false");
	});

	test("the clam button shows where clams appear, and hides them again", async () => {
		const screen = await renderPlanner("?stage=0&mode=CB");
		const button = screen.getByTestId("plan-clam-spawns-button");

		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "true");

		await button.click();
		await expect.element(button).toHaveAttribute("aria-pressed", "false");
	});

	test("the clear button empties the map once confirmed", async () => {
		const screen = await renderWithPlan();

		await screen.getByTestId("plan-clear-button").click();
		await screen.getByTestId("confirm-button").click();

		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.toHaveAttribute("aria-label", "Add player");
		await vi.waitFor(() => expect(autosavedPlan()?.drawings).toEqual([]));
	});

	test("the Rainmaker and clam buttons are only there in their mode", async () => {
		const screen = await renderPlanner("?stage=0&mode=TC");

		await expect
			.element(screen.getByTestId("plan-stage-picker-button"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("plan-rainmaker-count-button"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("plan-clam-spawns-button"))
			.not.toBeInTheDocument();
	});
});

describe("MapPlanner tabs", () => {
	beforeEach(async () => {
		await page.viewport(1280, 800);
	});

	const renderWithTwoTabs = () => {
		const second = typicalPlan();
		second.slots[0] = null;
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(typicalPlan(), second)),
		);
		return renderPlanner();
	};

	test("the add button adds a copy of the tab shown and shows it", async () => {
		const screen = await renderWithPlan();

		await screen.getByTestId("plan-add-tab-button").click();

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.toHaveAttribute("aria-pressed", "true");
		await vi.waitFor(() => expect(autosavedTabs()).toHaveLength(2));
		expect(autosavedTabs()?.[1].board.slots).toEqual(typicalPlan().slots);
	});

	test("a click on a tab shows its board, an edit changing only that tab", async () => {
		const screen = await renderWithTwoTabs();
		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.not.toHaveAttribute("aria-label", "Add player");

		await screen.getByTestId("plan-tab-2").click();

		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.toHaveAttribute("aria-label", "Add player");

		await screen.getByTestId("plan-slot-1-remove").click();

		await vi.waitFor(() =>
			expect(autosavedTabs()?.[1].board.slots[1]).toBeNull(),
		);
		expect(autosavedTabs()?.[0].board).toEqual(typicalPlan());
	});

	test("a double click names a tab, undo taking the name back", async () => {
		const screen = await renderWithTwoTabs();

		await screen.getByTestId("plan-tab-2").dblClick();
		await userEvent.keyboard("Retake{Enter}");

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.toHaveTextContent("2Retake");
		await vi.waitFor(() => expect(autosavedTabs()?.[1].name).toBe("Retake"));

		await screen.getByTestId("plan-undo-button").click();

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.toHaveTextContent("2");
	});

	test("Escape leaves the name of a tab as it was", async () => {
		const screen = await renderWithTwoTabs();

		await screen.getByTestId("plan-tab-1").dblClick();
		await userEvent.keyboard("Retake{Escape}");

		await expect
			.element(screen.getByTestId("plan-tab-1"))
			.toHaveTextContent("1");
		expect(autosavedTabs()?.[0].name).toBe("");
	});

	test("a name typed after an Escape is saved by leaving the field", async () => {
		const screen = await renderWithTwoTabs();
		await screen.getByTestId("plan-tab-2").dblClick();
		await userEvent.keyboard("Nope{Escape}");

		await screen.getByTestId("plan-tab-2").dblClick();
		await userEvent.keyboard("Retake");
		await userEvent.tab();

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.toHaveTextContent("2Retake");
	});

	test("the delete button removes the tab shown, undo bringing it back", async () => {
		const screen = await renderWithTwoTabs();

		await screen.getByTestId("plan-remove-tab-button").click();

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("plan-slot-0"))
			.toHaveAttribute("aria-label", "Add player");
		await expect
			.element(screen.getByTestId("plan-remove-tab-button"))
			.toBeDisabled();

		await screen.getByTestId("plan-undo-button").click();

		await expect
			.element(screen.getByTestId("plan-tab-1"))
			.toHaveAttribute("aria-pressed", "true");
		await expect.element(screen.getByTestId("plan-tab-2")).toBeVisible();
	});

	test("a fresh planner whose stage picker is dismissed is a blank plan to work on", async () => {
		// the planner of the test before saves once more as it is taken down
		window.localStorage.removeItem(autosavedPlanPersisted.key);
		const screen = await renderPlanner();
		await expect
			.element(screen.getByTestId("plan-stage-blank"))
			.toHaveAttribute("aria-pressed", "true");
		expect(autosavedPlan()).toBeNull();

		await userEvent.keyboard("{Escape}");
		await expect
			.element(screen.getByTestId("plan-stage-blank"))
			.not.toBeInTheDocument();
		await screen.getByTestId("plan-add-tab-button").click();

		await vi.waitFor(() => expect(autosavedTabs()).toHaveLength(2));
		expect(autosavedTabs()?.map((tab) => tab.board.stageId)).toEqual([
			null,
			null,
		]);
	});

	test("a plan with the most tabs can't get another", async () => {
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(
				planOf(
					...Array.from({ length: PlanDocument.MAX_TABS }, () =>
						PlanDocument.empty({ stageId: 0, mode: "SZ" }),
					),
				),
			),
		);

		const screen = await renderPlanner();

		await expect
			.element(screen.getByTestId(`plan-tab-${PlanDocument.MAX_TABS}`))
			.toBeVisible();
		await expect
			.element(screen.getByTestId("plan-add-tab-button"))
			.toBeDisabled();
	});

	test("a tab's menu renames, duplicates and deletes it", async () => {
		const screen = await renderWithTwoTabs();
		const openMenu = () =>
			screen.getByTestId("plan-tab-2").click({ button: "right" });

		await openMenu();
		await screen.getByTestId("plan-menu-duplicate-tab").click();
		await expect.element(screen.getByTestId("plan-tab-3")).toBeVisible();

		await openMenu();
		await screen.getByTestId("plan-menu-delete-tab").click();
		await expect
			.element(screen.getByTestId("plan-tab-3"))
			.not.toBeInTheDocument();

		await openMenu();
		await screen.getByTestId("plan-menu-rename-tab").click();
		await expect
			.element(screen.getByTestId("plan-tab-name-input"))
			.toHaveFocus();
	});

	test("keys show the next and previous tab, add, name and delete one", async () => {
		const screen = await renderWithTwoTabs();
		const shownTab = (number: number) =>
			expect
				.element(screen.getByTestId(`plan-tab-${number}`))
				.toHaveAttribute("aria-pressed", "true");

		await userEvent.keyboard(".");
		await shownTab(2);
		await userEvent.keyboard(".");
		await shownTab(1);
		await userEvent.keyboard(",");
		await shownTab(2);

		await userEvent.keyboard("{Shift>}T{/Shift}");
		await shownTab(3);

		await userEvent.keyboard("{F2}");
		await userEvent.keyboard("Late push{Enter}");
		await expect
			.element(screen.getByTestId("plan-tab-3"))
			.toHaveTextContent("3Late push");

		await userEvent.keyboard("{Shift>}{Delete}{/Shift}");
		await expect
			.element(screen.getByTestId("plan-tab-3"))
			.not.toBeInTheDocument();
		await shownTab(2);
	});

	test("a link and a plan file carry every tab", async () => {
		const plan = planOf(typicalPlan(), linkedPlan());
		plan.tabs[1].name = "Retake";
		const path = planLinkPath(plan)!;

		const screen = await renderPlanner(path.slice(path.indexOf("?")));

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.toHaveTextContent("2Retake");
		await vi.waitFor(() => expect(autosavedTabs()).toEqual(plan.tabs));

		const writeText = vi
			.spyOn(navigator.clipboard, "writeText")
			.mockResolvedValue();
		await screen.getByTestId("plan-copy-link-button").click();

		expect(writeText).toHaveBeenCalledWith(
			new URL(path, window.location.origin).href,
		);
	});
});

describe("MapPlanner note saving", () => {
	beforeEach(async () => {
		await page.viewport(1280, 800);
	});

	/** The planner as a logged in user sees it, with what gets sent to be saved. */
	async function renderLoggedIn(
		boards: PlanDocument.PlanDocument[],
		noteTeams: React.ComponentProps<typeof MapPlanner>["noteTeams"] = [],
	) {
		PersistedState.write(
			autosavedPlanPersisted,
			PlanEncoding.encode(planOf(...boards)),
		);
		const saved: unknown[] = [];
		const router = createBrowserRouter([
			{ path: "*", element: <MapPlanner noteTeams={noteTeams} /> },
			{
				path: MAP_NOTES_URL,
				action: async ({ request }) => {
					// biome-ignore lint/plugin: stub action standing in for the route's, recording what is sent
					saved.push(await request.json());
					return { noteId: 1 };
				},
			},
		]);
		const screen = await render(
			<UserProvider
				user={
					{ id: 1, roles: [] } as unknown as React.ComponentProps<
						typeof UserProvider
					>["user"]
				}
			>
				<RouterProvider router={router} />
			</UserProvider>,
		);

		return { screen, saved };
	}

	test("is not offered to a logged out user", async () => {
		const screen = await renderWithPlan();

		await expect
			.element(screen.getByTestId("plan-copy-link-button"))
			.toBeVisible();
		await expect
			.element(screen.getByTestId("plan-notes-button"))
			.not.toBeInTheDocument();
	});

	test("saves the plan as a note with the text written for each tab", async () => {
		const secondBoard = PlanDocument.empty({ stageId: 7, mode: "RM" });
		const { screen, saved } = await renderLoggedIn([
			typicalPlan(),
			secondBoard,
		]);

		await screen.getByTestId("plan-notes-button").click();
		await screen.getByTestId("map-note-text-2").fill("Push right first");
		await screen.getByTestId("map-note-save-button").click();

		await expect
			.element(screen.getByTestId("map-note-panel"))
			.not.toBeInTheDocument();
		expect(saved).toHaveLength(1);
		const { _action, tabs, visibility } = saved[0] as {
			_action: string;
			tabs: MapNoteTabDraft[];
			visibility: unknown;
		};
		expect(_action).toBe("SAVE_NOTE");
		expect(visibility).toEqual({ type: "PRIVATE" });
		expect(tabs.map((tab) => tab.text)).toEqual([null, "Push right first"]);
		expect(tabs.map((tab) => planStageId(tab.plan))).toEqual([
			typicalPlan().stageId,
			7,
		]);
	});

	test("can't save a plan with a tab on a blank map", async () => {
		const { screen } = await renderLoggedIn([
			typicalPlan(),
			PlanDocument.empty({ stageId: null, mode: "SZ" }),
		]);

		await expect
			.element(screen.getByTestId("plan-notes-button"))
			.toBeDisabled();
	});

	test("saves the note shared with the team picked", async () => {
		const { screen, saved } = await renderLoggedIn(
			[typicalPlan()],
			[{ id: 7, name: "Alpha" }],
		);

		await screen.getByTestId("plan-notes-button").click();
		await screen.getByTestId("map-note-visibility-select").click();
		await screen.getByRole("option", { name: "Members of Alpha" }).click();
		await screen.getByTestId("map-note-save-button").click();

		await expect
			.element(screen.getByTestId("map-note-panel"))
			.not.toBeInTheDocument();
		expect((saved[0] as { visibility: unknown }).visibility).toEqual({
			type: "TEAM",
			teamId: 7,
		});
	});

	test("offers a public note only to a user with the role", async () => {
		const { screen } = await renderLoggedIn([typicalPlan()]);

		await screen.getByTestId("plan-notes-button").click();
		await screen.getByTestId("map-note-visibility-select").click();

		await expect
			.element(screen.getByRole("option", { name: "Public (supporters only)" }))
			.toHaveAttribute("aria-disabled", "true");
	});

	test("shows the tab of the text being written", async () => {
		const { screen } = await renderLoggedIn([
			typicalPlan(),
			PlanDocument.empty({ stageId: 7, mode: "RM" }),
		]);

		await screen.getByTestId("plan-notes-button").click();
		await screen.getByTestId("map-note-text-2").click();

		await expect
			.element(screen.getByTestId("plan-tab-2"))
			.toHaveAttribute("aria-pressed", "true");
	});

	test("keeps the texts when the panel is closed without saving", async () => {
		const { screen } = await renderLoggedIn([typicalPlan()]);

		await screen.getByTestId("plan-notes-button").click();
		await screen.getByTestId("map-note-text-1").fill("Hold mid");
		await screen.getByTestId("plan-notes-button").click();
		await expect
			.element(screen.getByTestId("map-note-panel"))
			.not.toBeInTheDocument();
		await screen.getByTestId("plan-notes-button").click();

		await expect
			.element(screen.getByTestId("map-note-text-1"))
			.toHaveValue("Hold mid");
	});
});

describe("MapPlanner on a narrow screen", () => {
	beforeEach(async () => {
		await page.viewport(375, 667);
	});

	test("the action bar folds away behind a button, leaving the stage picker", async () => {
		const screen = await renderWithPlan();

		await expect
			.element(screen.getByTestId("plan-stage-picker-button"))
			.toBeVisible();
		await expect
			.element(screen.getByTestId("plan-copy-link-button"))
			.not.toBeVisible();

		await screen.getByTestId("plan-more-actions-button").click();

		await expect
			.element(screen.getByTestId("plan-copy-link-button"))
			.toBeVisible();
	});

	test("the tools fold away behind the tool in hand, folding again once one is picked", async () => {
		const screen = await renderWithPlan();
		const pen = screen.getByTestId("plan-tool-pen");
		await expect.element(pen).not.toBeVisible();

		await screen.getByTestId("plan-tools-expand-button").click();
		await pen.click();

		await expect.element(pen).not.toBeVisible();
		await expect.element(pen).toHaveAttribute("aria-pressed", "true");
	});

	test("the tools unfold without moving the button that unfolds them", async () => {
		const screen = await renderWithPlan();
		const expandButton = screen.getByTestId("plan-tools-expand-button");
		const foldedBox = expandButton.element().getBoundingClientRect();

		await expandButton.click();
		await expect.element(screen.getByTestId("plan-tool-pen")).toBeVisible();

		const unfoldedBox = expandButton.element().getBoundingClientRect();
		expect(unfoldedBox.x).toBe(foldedBox.x);
		expect(unfoldedBox.width).toBe(foldedBox.width);
	});
});
