import { query, revalidate } from "@solidjs/router";
import { Loading } from "solid-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import { testTournament } from "~/features/tournament-bracket/core/tests/test-utils";
import type {
	StationsBoardMatch,
	StationsBoardStation,
} from "~/features/tournament-stations/core/StationsBoard";
import { render } from "~/utils/test-render";
import { tournamentStationsBoard } from "../api/tournament-admin-queries";
import TournamentAdminBoardPage from "./to.$id.admin.board";

const mocks = vi.hoisted(() => ({
	board: {} as unknown,
	answer: Promise.withResolvers<unknown>(),
	moves: [] as unknown[],
}));

vi.mock("../api/tournament-admin-queries", async () => {
	const router = await import("@solidjs/router");

	return {
		tournamentStationsBoard: router.query(
			async () => mocks.board,
			"tournamentStationsBoard",
		),
	};
});
vi.mock("../api/tournament-admin-mutations", () => ({
	moveBoardMatch: (move: unknown) => {
		mocks.moves.push(move);
		return mocks.answer.promise;
	},
}));

const MATCH_ID = 10;

beforeEach(() => {
	query.clear();
	mocks.answer = Promise.withResolvers();
	mocks.moves = [];
});

describe("moving a match from its menu", () => {
	test("shows it in its new lane before the server has answered", async () => {
		const screen = await renderBoard({ streamChannelName: null });

		await moveToWaiting(screen);

		await expect.element(matchIn(screen, "waiting")).toBeVisible();
		expect(mocks.moves).toHaveLength(1);
		mocks.answer.resolve(undefined);
	});

	test("keeps the card in its new lane as the server's board replaces the shown one", async () => {
		const screen = await renderBoard({ streamChannelName: null });
		await moveToWaiting(screen);
		await expect.element(matchIn(screen, "waiting")).toBeVisible();
		const card = matchIn(screen, "waiting").element();

		answerWithBoard({ stations: [station([])], waiting: [match([1, 0])] });

		await expect
			.element(matchIn(screen, "waiting"))
			.toHaveTextContent(/Alpha\s*1/);
		expect(matchIn(screen, "waiting").element()).toBe(card);
	});

	test("puts it back when the server refuses the move", async () => {
		const screen = await renderBoard({ streamChannelName: null });

		await moveToWaiting(screen);
		await expect.element(matchIn(screen, "waiting")).toBeVisible();
		mocks.answer.reject(new Error("refused"));

		await expect.element(matchIn(screen, "station-1")).toBeVisible();
	});
});

test("keeps a move still in flight when older board data arrives", async () => {
	const screen = await renderBoard({ streamChannelName: null });

	await moveToWaiting(screen);
	await expect.element(matchIn(screen, "waiting")).toBeVisible();
	receiveBoard({ stations: [station([match([1, 0])])], waiting: [] });

	await expect
		.element(matchIn(screen, "waiting"))
		.toHaveTextContent(/Alpha\s*1/);
	await expect.element(matchIn(screen, "station-1")).not.toBeInTheDocument();
	mocks.answer.reject(new Error("refused"));
	await expect.element(matchIn(screen, "station-1")).toBeVisible();
});

test("keeps a move still in flight when the match is picked up after older board data arrived", async () => {
	const screen = await renderBoard({ streamChannelName: null });
	await moveToWaiting(screen);
	await expect.element(matchIn(screen, "waiting")).toBeVisible();
	receiveBoard({ stations: [station([match([1, 0])])], waiting: [] });
	await expect
		.element(matchIn(screen, "waiting"))
		.toHaveTextContent(/Alpha\s*1/);
	const handle = screen.getByTestId(`board-match-${MATCH_ID}-handle`);
	(handle.element() as HTMLElement).focus();

	await userEvent.keyboard("[Space]");

	await expect.element(matchIn(screen, "waiting")).toBeVisible();
	await expect.element(matchIn(screen, "station-1")).not.toBeInTheDocument();
	await userEvent.keyboard("[Escape]");
	mocks.answer.resolve(undefined);
});

test("keeps a dropped match in its new lane when an earlier move was answered during the drag", async () => {
	const screen = await renderBoard({ streamChannelName: null });
	await moveToWaiting(screen);
	await expect.poll(() => mocks.moves).toHaveLength(1);
	const handle = screen.getByTestId(`board-match-${MATCH_ID}-handle`);
	(handle.element() as HTMLElement).focus();

	await userEvent.keyboard("[Space]");
	await userEvent.keyboard("[ArrowDown]");
	await expect.element(matchIn(screen, "station-1")).toBeInTheDocument();
	answerWithBoard({ stations: [station([])], waiting: [match([1, 0])] });
	mocks.answer = Promise.withResolvers();
	await expect
		.element(matchIn(screen, "station-1"))
		.toHaveTextContent(/Alpha\s*1/);
	await userEvent.keyboard("[Space]");

	await expect.poll(() => mocks.moves).toHaveLength(2);
	await expect.element(matchIn(screen, "station-1")).toBeVisible();
	await expect.element(matchIn(screen, "waiting")).not.toBeInTheDocument();
	mocks.answer.reject(new Error("refused"));
	await expect.element(matchIn(screen, "waiting")).toBeVisible();
});

describe("moving the match played on stream", () => {
	test("closes the confirmation and keeps the move once confirmed, before the server has answered", async () => {
		const screen = await renderBoard({ streamChannelName: "dapple" });

		await moveToWaiting(screen);
		expect(mocks.moves).toHaveLength(0);
		await screen.getByTestId("confirm-button").click();

		await expect.poll(() => mocks.moves).toHaveLength(1);
		await expect
			.element(screen.getByTestId("confirm-button"))
			.not.toBeInTheDocument();
		await expect.element(matchIn(screen, "waiting")).toBeVisible();
		mocks.answer.resolve(undefined);
	});

	test("puts the match back when cancelled", async () => {
		const screen = await renderBoard({ streamChannelName: "dapple" });

		await moveToWaiting(screen);
		await expect.element(matchIn(screen, "waiting")).toBeInTheDocument();
		await screen.getByRole("button", { name: "Close" }).click();

		await expect.element(matchIn(screen, "station-1")).toBeVisible();
		expect(mocks.moves).toHaveLength(0);
	});
});

type Screen = Awaited<ReturnType<typeof renderBoard>>;

function renderBoard({
	streamChannelName,
}: {
	streamChannelName: string | null;
}) {
	mocks.board = board({
		stations: [
			station([match([0, 0], streamChannelName !== null)], streamChannelName),
		],
		waiting: [],
	});

	const pageProps = {
		params: { id: "1" },
	} as unknown as Parameters<typeof TournamentAdminBoardPage>[0];

	return render(() => <TournamentAdminBoardPage {...pageProps} />, {
		wrapper: (props) => (
			<TournamentProvider tournament={testTournament({ ctx: { id: 1 } })}>
				<Loading>{props.children}</Loading>
			</TournamentProvider>
		),
	});
}

/** Answers the move with the board it left, as the router reads one from a mutation's answer. */
function answerWithBoard(lanes: BoardLanes) {
	mocks.answer.resolve(Promise.resolve().then(() => receiveBoard(lanes)));
}

function receiveBoard(lanes: BoardLanes) {
	query.set(tournamentStationsBoard.keyFor("1"), board(lanes) as never);
	revalidate(tournamentStationsBoard.key, false);
}

interface BoardLanes {
	stations: StationsBoardStation[];
	waiting: StationsBoardMatch[];
}

const board = (lanes: BoardLanes) => ({ ...lanes, canEdit: true, topics: [] });

const station = (
	matches: StationsBoardMatch[],
	streamChannelName: string | null = null,
): StationsBoardStation => ({
	id: 1,
	name: "Station 1",
	locationNote: null,
	streamChannelName,
	matches,
});

const match = (
	score: [number, number],
	isOnStream = false,
): StationsBoardMatch => ({
	id: MATCH_ID,
	roundName: "Round 1.1",
	bracketName: null,
	teams: [
		{ id: 1, name: "Alpha" },
		{ id: 2, name: "Bravo" },
	],
	score,
	isPlayable: true,
	slot: "NOW",
	isAutoAssigned: false,
	isHeld: false,
	isOnStream,
	startsIn: null,
});

async function moveToWaiting(screen: Screen) {
	await screen.getByTestId(`board-match-${MATCH_ID}-move`).click();
	await screen.getByTestId("board-move-to-waiting").click();
}

function matchIn(screen: Screen, laneId: string) {
	return screen
		.getByTestId(`board-lane-${laneId}`)
		.getByTestId(`board-match-${MATCH_ID}`);
}
