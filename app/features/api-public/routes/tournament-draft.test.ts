import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { LoaderFunctionArgs } from "~/utils/http";
import { wrappedLoader } from "~/utils/Test";
import { loader as tournamentLoader } from "./tournament.$id";
import { loader as bracketLoader } from "./tournament.$id.brackets.$bidx";
import { loader as standingsLoader } from "./tournament.$id.brackets.$bidx.standings";
import { loader as castedLoader } from "./tournament.$id.casted";
import { loader as matchesLoader } from "./tournament.$id.matches";
import { loader as playersLoader } from "./tournament.$id.players";
import { loader as streamsLoader } from "./tournament.$id.streams";
import { loader as teamsLoader } from "./tournament.$id.teams";
import { loader as matchLoader } from "./tournament-match.$id";

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const outsiderId = () => users.id(2);
const playerIds = () => users.ids().slice(2);

const endpoints: Array<{
	path: string;
	loader: (args: LoaderFunctionArgs) => unknown;
}> = [
	{ path: "/tournament/:id", loader: tournamentLoader },
	{ path: "/tournament/:id/brackets/:bidx", loader: bracketLoader },
	{ path: "/tournament/:id/casted", loader: castedLoader },
	{ path: "/tournament/:id/matches", loader: matchesLoader },
	{ path: "/tournament/:id/players", loader: playersLoader },
	{ path: "/tournament/:id/streams", loader: streamsLoader },
	{ path: "/tournament/:id/teams", loader: teamsLoader },
];

describe("GET /api/tournament/:id/* of a draft tournament", () => {
	beforeEach(async () => {
		await users.create(6);
	});

	test.each(endpoints)(
		"$path responds 404 to anyone but its organizers",
		async ({ loader }) => {
			const draft = await TournamentFactory.create({
				authorId: organizerId(),
				isDraft: true,
			});
			const fetchAs = (userId: number) =>
				wrappedLoader<Response>({ loader })({
					user: userId,
					params: { id: String(draft.id), bidx: "0" },
				});

			await expect(fetchAs(outsiderId())).rejects.toThrow("404");
			expect((await fetchAs(organizerId())).status).toBe(200);
		},
	);

	test.each([
		{
			path: "/tournament/:id/brackets/:bidx/standings",
			loader: standingsLoader,
			params: (ids: StartedDraftIds) => ({
				id: String(ids.tournamentId),
				bidx: "0",
			}),
		},
		{
			path: "/tournament-match/:id",
			loader: matchLoader,
			params: (ids: StartedDraftIds) => ({ id: String(ids.matchId) }),
		},
	])(
		"$path of a started draft responds 404 to anyone but its organizers",
		async ({ loader, params }) => {
			const ids = await startedDraft();
			const fetchAs = (userId: number) =>
				wrappedLoader<Response>({ loader })({
					user: userId,
					params: params(ids),
				});

			await expect(fetchAs(outsiderId())).rejects.toThrow("404");
			expect((await fetchAs(organizerId())).status).toBe(200);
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
