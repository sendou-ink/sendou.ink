import { sql } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { TournamentSettings } from "~/db/tables-json";
import { getUser } from "~/features/auth/core/user.server";
import { ordinalToSp } from "~/features/mmr/mmr-utils";
import * as Standings from "~/features/tournament/core/Standings";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import {
	getBracketProgressionLabel,
	seedsByStartingBracket,
	sortTeamsBySeeding,
} from "~/features/tournament/tournament-utils";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import {
	canSeeTournamentFriendCodes,
	isTournamentTeamInfoRevealed,
	requireTournamentVisible,
	tournamentDataCached,
	tournamentSharedCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { databaseTimestampToDate } from "~/utils/dates";
import { parseParams } from "~/utils/http-errors.server";
import {
	concatUserSubmittedImagePrefix,
	jsonArrayFrom,
	jsonObjectFrom,
	tournamentUsername,
	userAvatar,
} from "~/utils/kysely.server";
import { idObject } from "~/utils/schema";
import {
	avatarUrl,
	SENDOU_INK_BASE_URL,
	teamPage,
	tournamentTeamPage,
} from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentTeamsResponse } from "../schema";

export const middleware = publicApiMiddleware;

const ZERO_STATS: Standings.TeamRecord = {
	setWins: 0,
	setLosses: 0,
	mapWins: 0,
	mapLosses: 0,
};

export const GET = async ({ params }: HandlerArgs) => {
	const t = await getFixedTForLanguage("en", ["game-misc"]);
	const user = getUser();
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});

	const tournament = await tournamentDataCached(tournamentId);
	requireTournamentVisible({ ctx: tournament.ctx, user });
	const hasStarted = tournament.data.stage.length > 0;
	const revealInfo = isTournamentTeamInfoRevealed({ tournament, user });

	const teams = await db
		.selectFrom("TournamentTeam")
		.leftJoin("UserSubmittedImage", "avatarImgId", "UserSubmittedImage.id")
		.leftJoin("TournamentTeamCheckIn", (join) =>
			join
				.onRef(
					"TournamentTeam.id",
					"=",
					"TournamentTeamCheckIn.tournamentTeamId",
				)
				.on("TournamentTeamCheckIn.bracketIdx", "is", null),
		)
		.select(({ eb }) => [
			"TournamentTeam.id",
			"TournamentTeam.name",
			"TournamentTeam.seed",
			"TournamentTeam.startingBracketIdx",
			"TournamentTeam.createdAt",
			"TournamentTeamCheckIn.checkedInAt",
			concatUserSubmittedImagePrefix(eb.ref("UserSubmittedImage.url")).as(
				"avatarUrl",
			),
			jsonObjectFrom(
				eb
					.selectFrom("AllTeam")
					.leftJoin(
						"UserSubmittedImage",
						"AllTeam.avatarImgId",
						"UserSubmittedImage.id",
					)
					.whereRef("AllTeam.id", "=", "TournamentTeam.teamId")
					.select([
						"AllTeam.customUrl",
						concatUserSubmittedImagePrefix(eb.ref("UserSubmittedImage.url")).as(
							"logoUrl",
						),
						"AllTeam.deletedAt",
					]),
			).as("team"),
			jsonArrayFrom(
				eb
					.selectFrom("TournamentTeamMember")
					.innerJoin("User", "User.id", "TournamentTeamMember.userId")
					.leftJoin("SeedingSkill as RankedSeedingSkill", (join) =>
						join
							.onRef("User.id", "=", "RankedSeedingSkill.userId")
							.on("RankedSeedingSkill.type", "=", "RANKED"),
					)
					.leftJoin("SeedingSkill as UnrankedSeedingSkill", (join) =>
						join
							.onRef("User.id", "=", "UnrankedSeedingSkill.userId")
							.on("UnrankedSeedingSkill.type", "=", "UNRANKED"),
					)
					.select([
						"User.id as userId",
						tournamentUsername().as("username"),
						"User.discordId",
						userAvatar(eb).as("avatar"),
						"User.country",
						"User.pronouns",
						"TournamentTeamMember.inGameName",
						"TournamentTeamMember.role",
						"TournamentTeamMember.createdAt",
						"RankedSeedingSkill.ordinal as rankedOrdinal",
						"UnrankedSeedingSkill.ordinal as unrankedOrdinal",
					])
					.whereRef(
						"TournamentTeamMember.tournamentTeamId",
						"=",
						"TournamentTeam.id",
					)
					.orderBy(sql`"TournamentTeamMember"."role" = 'OWNER'`, "desc")
					.orderBy("TournamentTeamMember.createdAt", "asc"),
			).as("members"),
			jsonArrayFrom(
				eb
					.selectFrom("MapPoolMap")
					.select(["MapPoolMap.stageId", "MapPoolMap.mode"])
					.whereRef("MapPoolMap.tournamentTeamId", "=", "TournamentTeam.id"),
			).as("mapPool"),
		])
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where("TournamentTeam.isPlaceholder", "=", 0)
		.orderBy("TournamentTeam.createdAt", "asc")
		.execute();

	const friendCodes = canSeeTournamentFriendCodes({
		ctx: tournament.ctx,
		user,
	})
		? await TournamentRepository.findFriendCodesByTournamentId(tournamentId)
		: null;

	const seedByTeamId = hasStarted
		? seedsOfStartedTournament({ teams, settings: tournament.ctx.settings })
		: null;

	const fullTournament = hasStarted
		? await tournamentSharedCached(tournamentId)
		: null;
	const placementByTeamId = fullTournament
		? new Map(
				Standings.flattenStandings(
					Standings.tournamentStandings(fullTournament),
				).map((standing) => [standing.team.id, standing.placement]),
			)
		: null;
	const statsByTeamId = fullTournament
		? Standings.recordByTeamId(fullTournament)
		: null;

	const progression = tournament.ctx.settings.bracketProgression;
	const startingBracketIdxs = Progression.startingBrackets(progression);

	const result: GetTournamentTeamsResponse = teams.map((team) => {
		const startingBracketIdx = validStartingBracketIdx(
			team.startingBracketIdx,
			startingBracketIdxs,
		);
		const isOwnTeam = team.members.some((member) => member.userId === user?.id);
		const showTeamInfo = revealInfo || isOwnTeam;
		const pickupAvatarUrl = showTeamInfo ? team.avatarUrl : null;

		return {
			id: team.id,
			name: team.name,
			url: `${SENDOU_INK_BASE_URL}${tournamentTeamPage({ tournamentId, tournamentTeamId: team.id })}`,
			teamPageUrl:
				team.team?.customUrl && !team.team.deletedAt
					? `${SENDOU_INK_BASE_URL}${teamPage(team.team.customUrl)}`
					: null,
			seed: seedByTeamId ? (seedByTeamId.get(team.id) ?? null) : team.seed,
			startingBracketIdx,
			division:
				startingBracketIdxs.length > 1
					? getBracketProgressionLabel(startingBracketIdx, progression)
					: null,
			placement: placementByTeamId?.get(team.id) ?? null,
			stats: statsByTeamId ? (statsByTeamId.get(team.id) ?? ZERO_STATS) : null,
			registeredAt: databaseTimestampToDate(team.createdAt).toISOString(),
			checkedIn: Boolean(team.checkedInAt),
			seedingPower: {
				ranked: toSeedingPowerSP(
					team.members.map((member) => member.rankedOrdinal),
				),
				unranked: toSeedingPowerSP(
					team.members.map((member) => member.unrankedOrdinal),
				),
			},
			members: team.members.map((member) => {
				return {
					userId: member.userId,
					name: member.username,
					discordId: member.discordId,
					avatarUrl: member.avatar ? avatarUrl(member.avatar, "lg") : null,
					country: member.country,
					captain: member.role === "OWNER",
					inGameName: member.inGameName,
					pronouns: member.pronouns,
					friendCode: friendCodes?.[member.userId] ?? null,
					joinedAt: databaseTimestampToDate(member.createdAt).toISOString(),
				};
			}),
			logoUrl: team.team?.logoUrl ?? pickupAvatarUrl,
			mapPool:
				showTeamInfo && team.mapPool.length > 0
					? team.mapPool.map((map) => {
							return {
								mode: map.mode,
								stage: {
									id: map.stageId,
									name: t(`game-misc:STAGE_${map.stageId}`),
								},
							};
						})
					: null,
		};
	});

	return Response.json(result);
};

/**
 * Seeds as the site shows them once the tournament has started: all teams are put in seed order, then
 * those who did not check in are left out and the rest numbered per starting bracket, the same
 * derivation the tournament pages do.
 */
function seedsOfStartedTournament({
	teams,
	settings,
}: {
	teams: Array<{
		id: number;
		seed: number | null;
		createdAt: number;
		startingBracketIdx: number | null;
		checkedInAt: number | null;
		members: Array<{
			userId: number;
			rankedOrdinal: number | null;
			unrankedOrdinal: number | null;
		}>;
	}>;
	settings: TournamentSettings;
}) {
	const isMultiStartingBracket =
		Progression.startingBrackets(settings.bracketProgression).length > 1;

	const teamsInSeedOrder = sortTeamsBySeeding(
		teams.map((team) => ({
			id: team.id,
			seed: team.seed,
			createdAt: team.createdAt,
			checkedInAt: team.checkedInAt,
			startingBracketIdx: isMultiStartingBracket
				? team.startingBracketIdx
				: null,
			memberUserIds: team.members.map((member) => member.userId),
			avgSeedingSkillOrdinal:
				R.mean(
					team.members
						.map((member) =>
							settings.isRanked ? member.rankedOrdinal : member.unrankedOrdinal,
						)
						.filter((ordinal) => typeof ordinal === "number"),
				) ?? null,
		})),
		settings.minMembersPerTeam ?? 4,
	);

	return seedsByStartingBracket(
		teamsInSeedOrder.filter((team) => team.checkedInAt),
	);
}

/** A missing or stale index (the bracket no longer being a starting one) falls back to the first bracket, like the site does. */
function validStartingBracketIdx(
	startingBracketIdx: number | null,
	startingBracketIdxs: number[],
) {
	if (
		typeof startingBracketIdx !== "number" ||
		!startingBracketIdxs.includes(startingBracketIdx)
	) {
		return 0;
	}

	return startingBracketIdx;
}

function toSeedingPowerSP(ordinals: (number | null)[]) {
	const avg = R.mean(ordinals.filter((ordinal) => typeof ordinal === "number"));

	if (typeof avg !== "number") return null;

	return ordinalToSp(avg);
}
