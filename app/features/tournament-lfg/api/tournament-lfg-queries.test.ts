import { addDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as PrivateUserNoteFactory from "~/db/seed/factories/PrivateUserNoteFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentLFGTeamFactory from "~/db/seed/factories/TournamentLFGTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { readQuery } from "~/utils/Test";
import * as queries from "./tournament-lfg-queries";

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const viewerId = () => users.id(2);
const otherPlayerId = () => users.id(3);

const lfgOf = (tournamentId: number, userId: number) =>
	readQuery(() => queries.tournamentLfg(String(tournamentId)), {
		user: userId,
	});

describe("tournamentLfg", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("while registration is open lists the viewer's own group apart from the others", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		const ownGroup = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: viewerId(),
		});
		const otherGroup = await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: otherPlayerId(),
		});

		const data = await lfgOf(tournament.id, viewerId());

		invariant(data.mode === "looking");
		expect(data.ownGroup?.id).toBe(ownGroup.id);
		expect(data.groups.map((group) => group.id)).toEqual([otherGroup.id]);
	});

	test("sorts the groups by the viewer's private notes on their members", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		for (const userId of users.ids(5).slice(1)) {
			await TournamentLFGTeamFactory.create({
				tournamentId: tournament.id,
				userId,
			});
		}
		const shownUserIds = async () => {
			const data = await lfgOf(tournament.id, viewerId());
			invariant(data.mode === "looking");

			return data.groups.map((group) => group.members[0].id);
		};
		const [first, second, third] = await shownUserIds();

		await PrivateUserNoteFactory.create({
			authorId: viewerId(),
			targetId: first,
			sentiment: "NEGATIVE",
		});
		await PrivateUserNoteFactory.create({
			authorId: viewerId(),
			targetId: third,
			sentiment: "POSITIVE",
		});

		expect(await shownUserIds()).toEqual([third, second, first]);
	});

	test("once registration has closed lists the sub posts", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		const data = await lfgOf(tournament.id, viewerId());

		expect(data.mode).toBe("subs");
	});

	test("a tournament without LFG is not found", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			enableSubs: false,
		});

		await expect(lfgOf(tournament.id, viewerId())).rejects.toMatchObject({
			status: 404,
		});
	});
});
