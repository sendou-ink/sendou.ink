import { flush, Loading } from "solid-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { TournamentProvider } from "~/features/tournament/tournament-context";
import { testTournament } from "~/features/tournament-bracket/core/tests/test-utils";
import type {
	StationsBoardMatch,
	StationsBoardStation,
} from "~/features/tournament-stations/core/StationsBoard";
import { render } from "~/utils/test-render";
import TournamentAdminBoardPage from "./to.$id.admin.board";

const mocks = vi.hoisted(() => ({
	board: {} as unknown,
	setBoard: (_board: unknown) => {},
	answer: Promise.withResolvers<unknown>(),
	moves: [] as unknown[],
}));

vi.mock("../api/tournament-admin-queries", async () => {
	const { createSignal } = await import("solid-js");
	const [refetched, setRefetched] = createSignal<unknown>(null);
	mocks.setBoard = setRefetched;

	return {
		tournamentStationsBoard: Object.assign(
			() => refetched() ?? Promise.resolve(mocks.board),
			{ key: "tournamentStationsBoard" },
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
	mocks.answer = Promise.withResolvers();
	mocks.moves = [];
	mocks.setBoard(null);
});

describe("moving a match from its menu", () => {
	test("shows it in its new lane before the server has answered", async () => {
		const screen = await renderBoard({ streamChannelName: null });

		await moveToWaiting(screen);

		await expect.element(matchIn(screen, "waiting")).toBeVisible();
		expect(mocks.moves).toHaveLength(1);
		mocks.answer.resolve(undefined);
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
	mocks.setBoard(structuredClone(mocks.board));
	flush();

	await expect.element(matchIn(screen, "waiting")).toBeVisible();
	await expect.element(matchIn(screen, "station-1")).not.toBeInTheDocument();
	mocks.answer.resolve(undefined);
	await expect.element(matchIn(screen, "station-1")).toBeVisible();
});

test("keeps a dropped match in its new lane when an earlier move was answered during the drag", async () => {
	const screen = await renderBoard({ streamChannelName: null });
	await moveToWaiting(screen);
	await expect.poll(() => mocks.moves).toHaveLength(1);
	const earlierMove = mocks.answer;
	mocks.answer = Promise.withResolvers();
	const handle = screen.getByTestId(`board-match-${MATCH_ID}-handle`);
	(handle.element() as HTMLElement).focus();

	await userEvent.keyboard("[Space]");
	await userEvent.keyboard("[ArrowDown]");
	await expect.element(matchIn(screen, "station-1")).toBeInTheDocument();
	mocks.setBoard(boardWithMatchWaiting());
	earlierMove.resolve(undefined);
	await earlierMove.promise;
	await new Promise((resolve) => setTimeout(resolve, 50));
	await userEvent.keyboard("[Space]");

	await expect.poll(() => mocks.moves).toHaveLength(2);
	await expect.element(matchIn(screen, "station-1")).toBeVisible();
	await expect.element(matchIn(screen, "waiting")).not.toBeInTheDocument();
	mocks.answer.resolve(undefined);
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
	const match: StationsBoardMatch = {
		id: MATCH_ID,
		roundName: "Round 1.1",
		bracketName: null,
		teams: [
			{ id: 1, name: "Alpha" },
			{ id: 2, name: "Bravo" },
		],
		score: [0, 0],
		isPlayable: true,
		slot: "NOW",
		isAutoAssigned: false,
		isHeld: false,
		isOnStream: streamChannelName !== null,
		startsIn: null,
	};
	const station: StationsBoardStation = {
		id: 1,
		name: "Station 1",
		locationNote: null,
		streamChannelName,
		matches: [match],
	};
	mocks.board = {
		stations: [station],
		waiting: [],
		canEdit: true,
		topics: [],
	};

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

function boardWithMatchWaiting() {
	const board = mocks.board as {
		stations: StationsBoardStation[];
		waiting: StationsBoardMatch[];
	};

	return {
		...board,
		stations: board.stations.map((station) => ({ ...station, matches: [] })),
		waiting: board.stations.flatMap((station) => station.matches),
	};
}

async function moveToWaiting(screen: Screen) {
	await screen.getByTestId(`board-match-${MATCH_ID}-move`).click();
	await screen.getByTestId("board-move-to-waiting").click();
}

function matchIn(screen: Screen, laneId: string) {
	return screen
		.getByTestId(`board-lane-${laneId}`)
		.getByTestId(`board-match-${MATCH_ID}`);
}
