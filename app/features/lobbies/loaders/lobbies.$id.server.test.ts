import { subMinutes } from "date-fns";
import { expect, test } from "vitest";
import { actAs } from "~/db/seed/core/actAs";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { wrappedLoader } from "~/utils/Test";
import * as LobbyMatchRepository from "../LobbyMatchRepository.server";
import { type LobbyLoaderData, loader } from "./lobbies.$id.server";

const SPLOOSH_O_MATIC_ID = 0;

const users = UserFactory.pool();
const loadLobby = wrappedLoader<LobbyLoaderData>({ loader });

test("leaderboard shows Sploosh-o-matic (weapon id 0) as a played weapon", async () => {
	await users.create(8);
	const lobby = await LobbyFactory.create(
		{
			hostUserId: users.id(1),
			startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
		},
		{
			signedUpUserIds: users.ids(8).slice(1),
			checkedInUserIds: users.ids(8),
			playedSetCount: 1,
		},
	);
	const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
	const playedMap = set!.games.find((game) => game.winnerSide)!;

	await actAs(users.id(1), () =>
		ReportedWeaponRepository.upsertOwnLobby({
			lobbySetId: set!.id,
			mapIndex: playedMap.index,
			weaponSplId: SPLOOSH_O_MATIC_ID,
		}),
	);

	const { leaderboard } = await loadLobby({
		user: users.id(1),
		params: { id: String(lobby.id) },
	});

	expect(
		leaderboard.find((row) => row.userId === users.id(1))?.weaponSplIds,
	).toEqual([SPLOOSH_O_MATIC_ID]);
});
