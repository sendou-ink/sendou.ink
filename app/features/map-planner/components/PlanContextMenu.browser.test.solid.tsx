// twin-of: PlanContextMenu.browser.test.tsx@713a5f7d29de
import { describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render.solid";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import { planOf, typicalPlan } from "../tests/fixtures";
import { PlanContextMenu, type PlanContextMenuTarget } from "./PlanContextMenu";

async function renderMenu(
	target: PlanContextMenuTarget,
	plan = planOf(typicalPlan()),
) {
	const editor = PlanEditor.create(plan);
	const onClose = vi.fn();
	const onSwitchWeapon = vi.fn();
	const onRenameTab = vi.fn();
	const towerPoint = (): PlanDocument.Point => [900, 600];

	const screen = await render(() => (
		<PlanContextMenu
			editor={editor}
			target={target}
			clientPoint={[100, 100]}
			onClose={onClose}
			onSwitchWeapon={onSwitchWeapon}
			onRenameTab={onRenameTab}
			towerPoint={towerPoint}
		/>
	));
	await expect.element(screen.getByTestId("plan-context-menu")).toBeVisible();
	return { screen, editor, onClose, onSwitchWeapon, onRenameTab };
}

describe("PlanContextMenu", () => {
	test("a status marks the player and closes the menu", async () => {
		const { screen, editor, onClose } = await renderMenu({
			type: "player",
			slot: 2,
		});

		await screen.getByTestId("plan-menu-status-dead").click();

		expect(editor.getDocument().slots[2]?.status).toBe("dead");
		expect(onClose).toHaveBeenCalled();
	});

	test("marks the player's current status", async () => {
		const { screen } = await renderMenu({ type: "player", slot: 6 });

		await expect
			.element(screen.getByTestId("plan-menu-status-dead"))
			.toHaveClass(/itemActive/);
	});

	test("Enable special puts the player in special", async () => {
		const { screen, editor } = await renderMenu({ type: "player", slot: 2 });

		await screen.getByTestId("plan-menu-special").click();

		expect(editor.getDocument().slots[2]?.specialActive).toBe(true);
	});

	test("Throw sub drops a sub marker of the player", async () => {
		const { screen, editor } = await renderMenu({ type: "player", slot: 3 });

		await screen.getByTestId("plan-menu-throw-sub").click();

		expect(editor.getDocument().markers.at(-1)).toMatchObject({
			kind: "sub",
			owner: 3,
		});
	});

	test("Show radius toggles the player's radius", async () => {
		const { screen, editor } = await renderMenu({ type: "player", slot: 2 });

		await screen.getByTestId("plan-menu-radius").click();

		expect(editor.getDocument().slots[2]?.radiusShown).toBe(true);
	});

	test("Hide takes the token off the map", async () => {
		const { screen, editor } = await renderMenu({ type: "player", slot: 2 });

		await screen.getByTestId("plan-menu-hide").click();

		expect(editor.getDocument().slots[2]?.hidden).toBe(true);
	});

	test("Carry Rainmaker gives the player the Rainmaker", async () => {
		const plan = typicalPlan();
		plan.objective = { mode: "RM", clearedCheckpoints: [], rainmaker: null };
		const { screen, editor } = await renderMenu(
			{ type: "player", slot: 2 },
			planOf(plan),
		);

		await screen.getByTestId("plan-menu-rainmaker").click();

		expect(PlanDocument.rainmakerCarrier(editor.getDocument())).toBe(2);
	});

	test("Carry Rainmaker is only offered in Rainmaker", async () => {
		const { screen } = await renderMenu({ type: "player", slot: 2 });

		await expect
			.element(screen.getByTestId("plan-menu-rainmaker"))
			.not.toBeInTheDocument();
	});

	test("Ride tower puts the player on the tower, snapped beside it", async () => {
		const plan = typicalPlan();
		plan.objective = {
			mode: "TC",
			clearedCheckpoints: [],
			tower: null,
			riders: [],
		};
		const { screen, editor } = await renderMenu(
			{ type: "player", slot: 2 },
			planOf(plan),
		);

		await screen.getByTestId("plan-menu-tower").click();

		expect(PlanDocument.towerRiders(editor.getDocument())).toEqual([2]);
		const [x, y] = editor.getDocument().slots[2]!.position!;
		expect(Math.round(Math.hypot(x - 900, y - 600))).toBe(58);
	});

	test("Get off tower takes the player off the tower", async () => {
		const plan = typicalPlan();
		plan.objective = {
			mode: "TC",
			clearedCheckpoints: [],
			tower: null,
			riders: [2],
		};
		const { screen, editor } = await renderMenu(
			{ type: "player", slot: 2 },
			planOf(plan),
		);

		await expect
			.element(screen.getByTestId("plan-menu-tower"))
			.toHaveTextContent("Get off tower");
		await screen.getByTestId("plan-menu-tower").click();

		expect(PlanDocument.towerRiders(editor.getDocument())).toEqual([]);
	});

	test("Ride tower is only offered in Tower Control", async () => {
		const { screen } = await renderMenu({ type: "player", slot: 2 });

		await expect
			.element(screen.getByTestId("plan-menu-tower"))
			.not.toBeInTheDocument();
	});

	test("Switch weapon opens the slot's weapon picker", async () => {
		const { screen, onSwitchWeapon } = await renderMenu({
			type: "player",
			slot: 4,
		});

		await screen.getByTestId("plan-menu-switch-weapon").click();

		expect(onSwitchWeapon).toHaveBeenCalledWith(4);
	});

	test("a marker's menu removes it", async () => {
		const { screen, editor } = await renderMenu({
			type: "marker",
			id: "mrk00002",
		});

		await screen.getByTestId("plan-menu-remove-marker").click();

		expect(editor.getDocument().markers.map((marker) => marker.id)).toEqual([
			"mrk00001",
			"mrk00003",
		]);
	});

	test("a drawing's menu brings it to the front", async () => {
		const { screen, editor } = await renderMenu({
			type: "drawings",
			ids: ["arrow000"],
		});

		await screen.getByTestId("plan-menu-bring-to-front").click();

		expect(editor.getDocument().drawings.at(-1)?.id).toBe("arrow000");
	});

	test("a drawing's menu can't send back what already is at the back", async () => {
		const { screen } = await renderMenu({
			type: "drawings",
			ids: ["stroke00", "stroke01"],
		});

		await expect
			.element(screen.getByTestId("plan-menu-send-to-back"))
			.toBeDisabled();
	});

	test("a drawing's menu deletes the drawings", async () => {
		const { screen, editor } = await renderMenu({
			type: "drawings",
			ids: ["rect0001", "text0001"],
		});

		await screen.getByTestId("plan-menu-delete-drawings").click();

		expect(
			editor
				.getDocument()
				.drawings.some((drawing) =>
					["rect0001", "text0001"].includes(drawing.id),
				),
		).toBe(false);
	});

	test("a zone's menu marks its owner and gives it to another team", async () => {
		const { screen, editor } = await renderMenu({ type: "zone", id: "0" });

		await expect
			.element(screen.getByTestId("plan-menu-zone-teamA"))
			.toHaveClass(/itemActive/);
		await screen.getByTestId("plan-menu-zone-teamB").click();

		expect(editor.getDocument().objective).toEqual({
			mode: "SZ",
			zones: { "0": 1 },
		});
	});

	test("a zone's menu makes it neutral", async () => {
		const { screen, editor } = await renderMenu({ type: "zone", id: "0" });

		await screen.getByTestId("plan-menu-zone-neutral").click();

		expect(editor.getDocument().objective).toEqual({ mode: "SZ", zones: {} });
	});

	test("a tab's menu starts naming it", async () => {
		const { screen, onRenameTab } = await renderMenu({
			type: "tab",
			id: "tab00001",
		});

		await screen.getByTestId("plan-menu-rename-tab").click();

		expect(onRenameTab).toHaveBeenCalledWith("tab00001");
	});

	test("a tab's menu duplicates the tab right after it", async () => {
		const { screen, editor } = await renderMenu(
			{ type: "tab", id: "tab00001" },
			planOf(typicalPlan(), PlanDocument.empty({ stageId: 3, mode: "TC" })),
		);

		await screen.getByTestId("plan-menu-duplicate-tab").click();

		expect(editor.getPlan().tabs.map((tab) => tab.board.stageId)).toEqual([
			typicalPlan().stageId,
			typicalPlan().stageId,
			3,
		]);
	});

	test("a tab's menu deletes it, also when it isn't the tab shown", async () => {
		const { screen, editor } = await renderMenu(
			{ type: "tab", id: "tab00002" },
			planOf(typicalPlan(), PlanDocument.empty({ stageId: 3, mode: "TC" })),
		);

		await screen.getByTestId("plan-menu-delete-tab").click();

		expect(editor.getPlan().tabs.map((tab) => tab.id)).toEqual(["tab00001"]);
	});

	test("a tab's menu can't delete the last tab", async () => {
		const { screen } = await renderMenu({ type: "tab", id: "tab00001" });

		await expect
			.element(screen.getByTestId("plan-menu-delete-tab"))
			.toBeDisabled();
	});
});
