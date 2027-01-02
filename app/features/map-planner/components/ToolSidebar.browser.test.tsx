import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanSelection from "../core/PlanSelection";
import * as PlanTools from "../core/PlanTools";
import { typicalPlan } from "../tests/fixtures";
import { ToolSidebar } from "./ToolSidebar";

async function renderSidebar() {
	const editor = PlanEditor.create(typicalPlan());
	const selection = PlanSelection.create();
	const tools = PlanTools.create();

	const screen = await render(() => (
		<ToolSidebar editor={editor} selection={selection} tools={tools} />
	));
	return { screen, editor, selection, tools };
}

describe("ToolSidebar", () => {
	test("picks the tool, colour and size of new drawings", async () => {
		const { screen, tools } = await renderSidebar();

		await screen.getByTestId("plan-tool-arrow").click();
		await screen.getByTestId("plan-color-red").click();
		await screen.getByTestId("plan-size-L").click();

		expect(tools.get()).toMatchObject({
			tool: "arrow",
			color: "#ff4d4d",
			size: "L",
		});
		await expect
			.element(screen.getByTestId("plan-tool-arrow"))
			.toHaveAttribute("aria-pressed", "true");
		await expect
			.element(screen.getByTestId("plan-color-red"))
			.toHaveAttribute("aria-pressed", "true");
	});

	test("with the ink tool, picks the team's ink instead of colour and size", async () => {
		const { screen, tools } = await renderSidebar();

		await screen.getByTestId("plan-tool-ink").click();

		await expect
			.element(screen.getByTestId("plan-color-red"))
			.not.toBeVisible();
		await expect
			.element(screen.getByTestId("plan-ink-teamA"))
			.toHaveAttribute("aria-pressed", "true");

		await screen.getByTestId("plan-ink-teamB").click();
		expect(tools.get().ink).toBe(2);
		await screen.getByTestId("plan-ink-neutral").click();
		expect(tools.get().ink).toBe(0);
	});

	test("with the ink tool, picks the brush's size and leaves the drawings' as it was", async () => {
		const { screen, tools } = await renderSidebar();

		await screen.getByTestId("plan-tool-ink").click();
		await expect
			.element(screen.getByTestId("plan-ink-size-M"))
			.toHaveAttribute("aria-pressed", "true");
		await screen.getByTestId("plan-ink-size-L").click();

		expect(tools.get()).toMatchObject({ inkSize: "L", size: "M" });
		await expect
			.element(screen.getByTestId("plan-ink-size-L"))
			.toHaveAttribute("aria-pressed", "true");
	});

	test("keeps its size when switching to and from the ink tool", async () => {
		const { screen } = await renderSidebar();
		const sidebar = screen.getByTestId("plan-tool-ink").element().parentElement!
			.parentElement!;
		const sizeOf = () => {
			const { width, height } = sidebar.getBoundingClientRect();
			return { width, height };
		};
		const before = sizeOf();

		await screen.getByTestId("plan-tool-ink").click();
		expect(sizeOf()).toEqual(before);
		await screen.getByTestId("plan-tool-select").click();
		expect(sizeOf()).toEqual(before);
	});

	test("shows and restyles the selected drawings, one undo step", async () => {
		const { screen, editor, selection } = await renderSidebar();
		selection.set({ type: "drawings", ids: ["arrow000", "arrow001"] });

		await expect
			.element(screen.getByTestId("plan-color-red"))
			.toHaveAttribute("aria-pressed", "true");

		await screen.getByTestId("plan-color-green").click();

		const colors = editor
			.getDocument()
			.drawings.filter((drawing) => drawing.id.startsWith("arrow"))
			.map((drawing) => drawing.color);
		expect(colors).toEqual([
			"#3ddc84",
			"#3ddc84",
			"#ff4d4d",
			"#ff4d4d",
			"#ffffff",
		]);
		editor.undo();
		expect(editor.getDocument()).toEqual(typicalPlan());
	});

	test("shows the selected drawings' line style and dashes them", async () => {
		const { screen, editor, selection, tools } = await renderSidebar();
		selection.set({ type: "drawings", ids: ["arrow004"] });

		await expect
			.element(screen.getByTestId("plan-line-style-dashed"))
			.toHaveAttribute("aria-pressed", "true");

		selection.set({ type: "drawings", ids: ["arrow000"] });
		await screen.getByTestId("plan-line-style-dotted").click();

		expect(
			editor
				.getDocument()
				.drawings.find((drawing) => drawing.id === "arrow000"),
		).toMatchObject({ lineStyle: "dotted" });
		expect(tools.get().lineStyle).toBe("dotted");
	});

	test("picking a colour or size leaves the focus in a label being typed", async () => {
		const { screen } = await renderSidebar();
		const field = document.createElement("textarea");
		document.body.append(field);
		field.focus();

		await screen.getByTestId("plan-color-pink").click();
		await screen.getByTestId("plan-size-S").click();

		expect(document.activeElement).toBe(field);
		field.remove();
	});

	test("deletes the selected drawings", async () => {
		const { screen, editor, selection } = await renderSidebar();
		await expect
			.element(screen.getByTestId("plan-delete-button"))
			.toBeDisabled();

		selection.set({ type: "drawings", ids: ["rect0001"] });
		await screen.getByTestId("plan-delete-button").click();

		expect(
			editor
				.getDocument()
				.drawings.some((drawing) => drawing.id === "rect0001"),
		).toBe(false);
	});
});
