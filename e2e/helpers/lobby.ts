import type { Page } from "@playwright/test";
import { flushIfDirty } from "./factories";
import { postRetryingTransientFailures } from "./request";

/** How far the lobby is played, each a state to reach, so asking again changes nothing. */
type LobbyProgress = {
	/** Sign up once the lobby has started, in order, waiting for a spot in the room */
	lateWaitlistedUserIds?: number[];
	/** Sets played out and confirmed after the start, Alpha winning every map */
	playedSetCount?: number;
	/** Maps reported in the set after the played ones, by Alpha's first player as won by Alpha */
	reportedMapCount?: number;
	/** Leave the lobby once the above is done, in the middle of the set if they play one */
	leftUserIds?: number[];
};

/** Who plays the set being played on which side, and who of the room sits it out. All empty while no set is played. */
type SetTeams = {
	alphaUserIds: number[];
	bravoUserIds: number[];
	sittingOutUserIds: number[];
};

/**
 * Has the worker's server start the lobby and play it forward, where a test needs a lobby in some state and how it got
 * there is not what it is about. The lobby needs a start in the past and its room checked in. Open pages hear of the
 * change like of any other. Returns the teams of the set left being played.
 */
export async function progressLobby(
	page: Page,
	lobbyId: number,
	progress: LobbyProgress = {},
): Promise<SetTeams> {
	await flushIfDirty(page);

	const response = await postRetryingTransientFailures(
		page,
		"/progress-lobby",
		{ data: { lobbyId, ...progress }, timeout: 20_000 },
	);
	if (!response.ok()) {
		throw new Error(
			`Progressing lobby ${lobbyId} failed with status ${response.status()}`,
		);
	}

	return response.json();
}
