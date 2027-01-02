import { query } from "@solidjs/router";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import type { PlanPlayback } from "~/features/map-planner/core/PlanPlayback";
import { planLinkPath } from "~/features/map-planner/plans-urls";
import { planOf, typicalPlan } from "~/features/map-planner/tests/fixtures";
import { databaseTimestampToInstant } from "~/utils/dates";
import { render } from "~/utils/test-render";
import type * as queries from "../api/map-notes-queries";
import * as MapNote from "../core/MapNote";
import { MapNoteList } from "./MapNoteList";

const UNDRAWABLE_PLAN = "undrawable";
const VIEWER = { id: 1, username: "Viewer", customUrl: null, avatar: null };
const TEAMMATE = { id: 2, username: "Teammate", customUrl: null, avatar: null };

/** What the server has, deleting taking from it; it answers the list once `answered` settles. */
const notesServer = vi.hoisted(() => ({
	notes: [] as unknown[],
	answered: Promise.resolve(),
	loadedStageIds: [] as number[],
}));

vi.mock("../api/map-notes-queries", async () => {
	const router = await import("@solidjs/router");

	return {
		mapNotes: router.query(async (stageId: number) => {
			notesServer.loadedStageIds.push(stageId);
			await notesServer.answered;
			return notesServer.notes;
		}, "mapNotes"),
	};
});
vi.mock("../api/map-notes-mutations", async () => {
	const { revalidate } = await import("@solidjs/router");

	return {
		deleteMapNote: async (noteId: number) => {
			notesServer.notes = notesServer.notes.filter(
				(note) => (note as ListedNote).id !== noteId,
			);
			await revalidate("mapNotes");
		},
	};
});
/** The canvas left out: a viewer whose plan is on screen at once. */
vi.mock("~/features/map-planner/canvas/PlanViewer", () => ({
	create: ({
		plans,
		playback,
	}: {
		plans: string[];
		playback: PlanPlayback;
	}) => {
		if (plans.includes(UNDRAWABLE_PLAN)) throw new Error("Not a note's plan");

		playback.setOnScreen(true);
		return { destroy: () => playback.setOnScreen(false) };
	},
}));

type ListedNote = Awaited<ReturnType<typeof queries.mapNotes>>[number];
type MapNoteTab = ListedNote["tabs"][number];

let nextTabId = 1;

const tabOf = (overrides: Partial<MapNoteTab> = {}): MapNoteTab => ({
	id: nextTabId++,
	mode: "SZ",
	weapons: [[], []],
	title: null,
	text: null,
	plan: "plan",
	...overrides,
});

const noteOf = (id: number, ...tabs: MapNoteTab[]): ListedNote => ({
	id,
	createdAt: databaseTimestampToInstant(0),
	visibility: "PRIVATE",
	teamName: null,
	author: VIEWER,
	tabs,
});

afterEach(() => {
	// every test's list is a fresh load of the stage
	query.clear();
	vi.restoreAllMocks();
	window.history.replaceState(null, "", "/");
});

/** The list of a stage with the notes as what the server has, which answers once `answered` settles. */
async function renderList(
	savedNotes: ListedNote[],
	answered = Promise.resolve(),
) {
	notesServer.notes = savedNotes;
	notesServer.answered = answered;
	notesServer.loadedStageIds = [];

	const screen = await render(
		() => (
			<div style={{ width: "100vw" }}>
				<MapNoteList stageId={3} />
			</div>
		),
		{ user: { id: VIEWER.id } as LoggedInUser },
	);

	return { screen, loadedStageIds: notesServer.loadedStageIds };
}

describe("MapNoteList", () => {
	test("loads the notes of its stage", async () => {
		const { screen, loadedStageIds } = await renderList([noteOf(1, tabOf())]);

		await expect.element(screen.getByTestId("map-note")).toBeInTheDocument();
		expect(loadedStageIds).toEqual([3]);
	});

	test("shows a spinner until the notes arrive", async () => {
		const { promise: answered, resolve: answer } =
			Promise.withResolvers<void>();
		const { screen } = await renderList([noteOf(1, tabOf())], answered);

		await expect
			.element(screen.getByRole("status", { name: "Loading notes" }))
			.toBeVisible();
		answer();

		await expect.element(screen.getByTestId("map-note")).toBeVisible();
		await expect
			.element(screen.getByTestId("map-notes-loading"))
			.not.toBeInTheDocument();
	});

	test("shows the mode, name, weapons and text of a note of one tab, with nothing to play", async () => {
		const { screen } = await renderList([
			noteOf(
				1,
				tabOf({
					title: "Opening",
					text: "Push right first",
					weapons: [[40], [1000, 2070]],
				}),
			),
		]);
		const note = screen.getByTestId("map-note");

		await expect
			.element(note.getByRole("heading", { name: "Opening" }))
			.toBeVisible();
		await expect.element(note.getByText("Push right first")).toBeVisible();
		await expect
			.element(note.getByRole("img", { name: "Splattershot", exact: true }))
			.toBeInTheDocument();
		await expect
			.element(note.getByRole("img", { name: "Splat Zones" }))
			.toBeInTheDocument();
		expect(note.getByRole("img").elements()).toHaveLength(4);
		await expect
			.element(note.getByTestId("map-note-play-button"))
			.not.toBeInTheDocument();
	});

	test("tells when a note's plan can't be drawn", async () => {
		const { screen } = await renderList([
			noteOf(1, tabOf({ plan: UNDRAWABLE_PLAN })),
		]);

		await expect
			.element(screen.getByText("The plan couldn't be drawn", { exact: false }))
			.toBeVisible();
	});

	test("a deleted note is gone from the list", async () => {
		const { screen } = await renderList([
			noteOf(1, tabOf({ text: "Push right first" })),
			noteOf(2, tabOf({ text: "Hold mid" })),
		]);

		await screen.getByTestId("map-note-delete-button").first().click();
		await screen.getByTestId("confirm-button").click();

		await expect.element(screen.getByText("Hold mid")).toBeVisible();
		await expect
			.element(screen.getByText("Push right first"))
			.not.toBeInTheDocument();
	});

	test("shows the author and team of a teammate's note, which can't be deleted", async () => {
		const { screen } = await renderList([
			{
				...noteOf(1, tabOf()),
				author: TEAMMATE,
				visibility: "TEAM",
				teamName: "Alpha",
			},
		]);
		const sharing = screen.getByTestId("map-note-sharing");

		await expect.element(sharing.getByText("Teammate")).toBeVisible();
		await expect.element(sharing.getByText("Alpha")).toBeVisible();
		await expect
			.element(screen.getByTestId("map-note-delete-button"))
			.not.toBeInTheDocument();
	});

	test("shows who the viewer's own shared note is shared with but not its author", async () => {
		const { screen } = await renderList([
			{ ...noteOf(1, tabOf()), visibility: "TEAM", teamName: "Alpha" },
		]);
		const sharing = screen.getByTestId("map-note-sharing");

		await expect.element(sharing.getByText("Alpha")).toBeVisible();
		await expect.element(sharing.getByText("Viewer")).not.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("map-note-delete-button"))
			.toBeVisible();
	});
});

describe("MapNoteList note of many tabs", () => {
	async function renderNote() {
		const { screen } = await renderList([
			noteOf(
				1,
				tabOf({ title: "Opening", text: "Push right first" }),
				tabOf({ text: "Hold mid", weapons: [[40], []] }),
				tabOf(),
			),
		]);
		// the notes are fetched after the first render
		await expect.element(screen.getByTestId("map-note")).toBeInTheDocument();
		const step = (number: number) =>
			screen.getByTestId(`map-note-tab-${number}`);

		return {
			screen,
			step,
			stepButton: (number: number) => step(number).getByRole("button"),
			playButton: screen.getByTestId("map-note-play-button"),
		};
	}

	test("starts playing from the first tab, every tab with its name and a preview of its text", async () => {
		const { screen, step, stepButton, playButton } = await renderNote();

		expect(screen.getByTestId("map-note").elements()).toHaveLength(1);
		await expect.element(playButton).toHaveTextContent("1 / 3");
		await expect.element(step(1)).toHaveAttribute("data-open", "false");
		await expect
			.element(stepButton(1))
			.toHaveTextContent("1OpeningPush right first");
		await expect.element(stepButton(2)).toHaveTextContent("2Hold mid");
		await expect.element(stepButton(3)).toHaveTextContent("3Tab 3");
		await expect
			.element(stepButton(1))
			.toHaveAttribute("aria-expanded", "false");
		await expect.element(playButton).toHaveAccessibleName("Pause");
	});

	test("goes on to the next tab after a while, the texts staying as they are", async () => {
		const { step, stepButton, playButton } = await renderNote();

		await expect.element(playButton).toHaveTextContent("2 / 3");
		await expect.element(step(2)).toHaveAttribute("data-open", "false");
		await expect.element(stepButton(2)).toHaveTextContent("2Hold mid");
	});

	test("a tab pressed is held and shown in full", async () => {
		const { step, stepButton, playButton } = await renderNote();

		await stepButton(2).click();

		await expect.element(playButton).toHaveTextContent("2 / 3");
		await expect.element(step(2)).toHaveAttribute("data-open", "true");
		await expect
			.element(stepButton(2))
			.toHaveAttribute("aria-expanded", "true");
		await expect.element(stepButton(2)).toHaveTextContent("2Tab 2");
		await expect
			.element(step(2).getByRole("paragraph"))
			.toHaveTextContent("Hold mid");
		await expect
			.element(step(2).getByRole("img", { name: "Splattershot", exact: true }))
			.toBeInTheDocument();
		await expect.element(playButton).toHaveAccessibleName("Play");
	});

	test("a long text is cut in the preview and whole when its tab is pressed", async () => {
		const text = "long ".repeat(4000);
		const { screen } = await renderList([
			noteOf(1, tabOf({ text }), tabOf({ text: "Hold mid" })),
		]);
		const step = screen.getByTestId("map-note-tab-1");

		await expect.element(step).toBeVisible();
		expect(step.element().textContent?.length).toBeLessThan(300);

		await step.getByRole("button").click();

		await expect
			.element(step.getByRole("paragraph"))
			.toHaveTextContent(text.trim());
	});

	test("pressing the tab held goes on playing", async () => {
		const { stepButton, playButton } = await renderNote();
		await stepButton(2).click();

		await stepButton(2).click();

		await expect
			.element(stepButton(2))
			.toHaveAttribute("aria-expanded", "false");
		await expect.element(stepButton(2)).toHaveTextContent("2Hold mid");
		await expect.element(playButton).toHaveAccessibleName("Pause");
	});

	test("the play button holds the tab shown and goes on from it", async () => {
		const { stepButton, playButton } = await renderNote();

		await playButton.click();
		await expect
			.element(stepButton(1))
			.toHaveAttribute("aria-expanded", "true");

		await playButton.click();
		await expect
			.element(stepButton(1))
			.toHaveAttribute("aria-expanded", "false");
	});
});

describe("MapNoteList enlarged map", () => {
	test("the map pressed opens big with a link opening the note's tabs in the planner", async () => {
		const plan = planOf(
			typicalPlan(),
			PlanDocument.empty({ stageId: 9, mode: "TC" }),
		);
		const { screen } = await renderList([
			noteOf(
				1,
				...MapNote.draftsOf(plan, {}).map((draft) =>
					tabOf({ plan: draft.plan }),
				),
			),
		]);

		await screen.getByTestId("map-note-enlarge-button").click();

		const link = screen.getByTestId("map-note-planner-link");
		await expect.element(link).toHaveAttribute("href", planLinkPath(plan));
		await expect.element(link).toHaveAttribute("target", "_blank");
	});

	test("has no planner link for a note whose plan can't be read", async () => {
		const { screen } = await renderList([noteOf(1, tabOf())]);

		await screen.getByTestId("map-note-enlarge-button").click();

		await expect.element(screen.getByTestId("map-note-lightbox")).toBeVisible();
		await expect
			.element(screen.getByTestId("map-note-planner-link"))
			.not.toBeInTheDocument();
	});

	test("goes on from the tab the small map held and hands back where it got to when closed", async () => {
		const { screen } = await renderList([noteOf(1, tabOf(), tabOf(), tabOf())]);
		await screen.getByTestId("map-note-tab-2").getByRole("button").click();

		await screen.getByTestId("map-note-enlarge-button").click();
		const lightbox = screen.getByTestId("map-note-lightbox");
		const bigPlayButton = lightbox.getByTestId("map-note-play-button");
		await expect.element(bigPlayButton).toHaveTextContent("2 / 3");
		await expect.element(bigPlayButton).toHaveAccessibleName("Play");

		await bigPlayButton.click();
		await lightbox.click();

		await expect.element(lightbox).not.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("map-note-play-button"))
			.toHaveAccessibleName("Pause");
	});
});
