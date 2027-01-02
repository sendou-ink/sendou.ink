import type { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { addFakeTeams } from "~/features/tournament-admin/core/fakeTeams.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentLFGRepository from "~/features/tournament-lfg/TournamentLFGRepository.server";
import { invariant } from "~/utils/invariant";
import { actAs } from "../core/actAs";
import { backdate } from "../core/backdate";
import { defineFactory } from "../core/defineFactory";
import { faker } from "../core/faker";
import * as ImageFactory from "./ImageFactory";

type InsertArgs = Omit<
	Parameters<typeof TournamentTeamRepository.insert>[0],
	"userId"
> & {
	/** The team's members, the first of them its owner. */
	memberUserIds: number[];
	/** Gives the team a logo, submitted by its owner. */
	hasAvatar?: boolean;
	/** Counterpick map pool, for tournaments whose map picking style asks teams for one. */
	mapPool?: MapPool;
	/** When the team registered, for one that should look older than now. */
	registeredAt?: Temporal.Instant;
};

type Options = {
	/** Has the team checked in to the tournament? */
	isCheckedIn?: boolean;
	/** Follow-up brackets (by index) the team has checked in to. */
	checkedInToBracketIdxs?: number[];
	/** Is the team looking for more players on the tournament's LFG page? */
	isLooking?: boolean;
	/** Teams this team has liked in the LFG matchmaking view. */
	likedTeamIds?: number[];
	/** The division (starting bracket) the organizer placed the team in, as the seeds page does. */
	startingBracketIdx?: number;
};

/**
 * Registered by the first of `memberUserIds`, the rest added like in production. A player looking for a
 * team is a placeholder team instead, see `TournamentLFGTeamFactory`.
 */
export const { create } = defineFactory({
	defaults: () => ({
		team: {
			name: faker.company.name(),
			prefersNotToHost: 0 as const,
			teamId: null,
		},
		avatarImgId: null,
	}),
	insert: async ({
		memberUserIds,
		hasAvatar,
		mapPool,
		registeredAt,
		...args
	}: InsertArgs) => {
		const [ownerUserId, ...additionalMemberUserIds] = memberUserIds;
		invariant(ownerUserId, "A team needs at least an owner");

		const avatarImgId = hasAvatar
			? (
					await ImageFactory.create(
						{ submitterUserId: ownerUserId },
						{ isValidated: true },
					)
				).id
			: args.avatarImgId;

		const team = await actAs(ownerUserId, () =>
			TournamentTeamRepository.insert({
				...args,
				avatarImgId,
				userId: ownerUserId,
			}),
		);
		invariant(team, "Owner is already in a team of the tournament");

		for (const userId of additionalMemberUserIds) {
			const joined = await actAs(ownerUserId, () =>
				TournamentTeamRepository.join({ newTeamId: team.id, userId }),
			);
			invariant(
				joined,
				`User ${userId} is already in a team of the tournament`,
			);
		}

		if (mapPool) {
			await TournamentTeamRepository.upsertCounterpickMaps({
				tournamentTeamId: team.id,
				mapPool,
			});
		}

		if (registeredAt) {
			await backdate("TournamentTeam", team.id, { createdAt: registeredAt });
		}

		return { id: team.id, ownerUserId, memberUserIds };
	},
	applyOptions: async (
		team,
		{
			isCheckedIn,
			checkedInToBracketIdxs,
			isLooking,
			likedTeamIds,
			startingBracketIdx,
		}: Options,
	) => {
		if (typeof startingBracketIdx === "number") {
			await TournamentTeamRepository.updateStartingBrackets([
				{ tournamentTeamId: team.id, startingBracketIdx },
			]);
		}

		if (isCheckedIn) {
			await actAs(team.ownerUserId, () =>
				TournamentTeamRepository.checkIn(team.id),
			);
		}

		for (const bracketIdx of checkedInToBracketIdxs ?? []) {
			await actAs(team.ownerUserId, () =>
				TournamentTeamRepository.checkIn(team.id, { bracketIdx }),
			);
		}

		if (isLooking) {
			await TournamentLFGRepository.startLooking({ teamId: team.id });
		}

		for (const targetTeamId of likedTeamIds ?? []) {
			await TournamentLFGRepository.insertLike({
				likerTeamId: team.id,
				targetTeamId,
			});
		}
	},
});

/** Fills a test tournament with fake teams as its organizer does on the admin page; needs `UserFactory.createFakePlayerPool` first. */
export async function createFakeTeams({
	tournamentId,
	count,
}: {
	tournamentId: number;
	count: number;
}) {
	const tournament = await tournamentFromDB(tournamentId);

	return actAs(tournament.ctx.author.id, () =>
		addFakeTeams({ tournament, count }),
	);
}
