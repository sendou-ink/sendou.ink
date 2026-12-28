import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { Handler } from "~/modules/resource-routes/resource-route-handler.server";
import { callHandler } from "~/utils/Test";
import { GET as tournamentHandler } from "./api.tournament.$id";
import { GET as bracketHandler } from "./api.tournament.$id.brackets.$bidx";
import { GET as standingsHandler } from "./api.tournament.$id.brackets.$bidx.standings";
import { GET as castedHandler } from "./api.tournament.$id.casted";
import { GET as matchesHandler } from "./api.tournament.$id.matches";
import { GET as playersHandler } from "./api.tournament.$id.players";
import { GET as streamsHandler } from "./api.tournament.$id.streams";
import { GET as teamsHandler } from "./api.tournament.$id.teams";
import { GET as matchHandler } from "./api.tournament-match.$id";

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const outsiderId = () => users.id(2);
const playerIds = () => users.ids().slice(2);

const endpoints: Array<{
	path: string;
	handler: Handler;
}> = [
	{ path: "/tournament/:id", handler: tournamentHandler },
	{ path: "/tournament/:id/brackets/:bidx", handler: bracketHandler },
	{ path: "/tournament/:id/casted", handler: castedHandler },
	{ path: "/tournament/:id/matches", handler: matchesHandler },
	{ path: "/tournament/:id/players", handler: playersHandler },
	{ path: "/tournament/:id/streams", handler: streamsHandler },
	{ path: "/tournament/:id/teams", handler: teamsHandler },
];

describe("GET /api/tournament/:id/* of a draft tournament", () => {
	beforeEach(async () => {
		await users.create(6);
	});

	test.each(endpoints)(
		"$path responds 404 to anyone but its organizers",
		async ({ handler }) => {
			const draft = await TournamentFactory.create({
				authorId: organizerId(),
				isDraft: true,
			});
			const fetchAs = (userId: number) =>
				callHandler(handler, {
					user: userId,
					params: { id: String(draft.id), bidx: "0" },
				});

			await expect(fetchAs(outsiderId())).rejects.toThrow("404");
			expect(await fetchAs(organizerId())).toMatchObject({ status: 200 });
		},
	);

	test.each([
		{
			path: "/tournament/:id/brackets/:bidx/standings",
			handler: standingsHandler,
			params: (ids: StartedDraftIds) => ({
				id: String(ids.tournamentId),
				bidx: "0",
			}),
		},
		{
			path: "/tournament-match/:id",
			handler: matchHandler,
			params: (ids: StartedDraftIds) => ({ id: String(ids.matchId) }),
		},
	])(
		"$path of a started draft responds 404 to anyone but its organizers",
		async ({ handler, params }) => {
			const ids = await startedDraft();
			const fetchAs = (userId: number) =>
				callHandler(handler, {
					user: userId,
					params: params(ids),
				});

			await expect(fetchAs(outsiderId())).rejects.toThrow("404");
			expect(await fetchAs(organizerId())).toMatchObject({ status: 200 });
		},
	);
});

type StartedDraftIds = { tournamentId: number; matchId: number };

/** The factory starts the bracket past the start action, which refuses drafts, so the match guards can be reached. */
async function startedDraft(): Promise<StartedDraftIds> {
	const draft = await TournamentFactory.create({
		authorId: organizerId(),
		isDraft: true,
		minMembersPerTeam: 1,
	});
	for (const userId of playerIds()) {
		await TournamentTeamFactory.create(
			{ tournamentId: draft.id, memberUserIds: [userId] },
			{ isCheckedIn: true },
		);
	}
	const [firstMatch] = await TournamentFactory.startBracket(draft.id);

	return { tournamentId: draft.id, matchId: firstMatch.id };
}
