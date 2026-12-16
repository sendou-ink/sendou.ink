import * as R from "remeda";
import * as Articles from "~/features/articles/core/Articles.server";
import type { AuthenticatedUser } from "~/features/auth/core/user-context.server";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { ordinalToRoundedSp } from "~/features/mmr/mmr-utils";
import { rankedUserSkill } from "~/features/mmr/tiered.server";
import * as Scrim from "~/features/scrims/core/Scrim";
import * as ScrimPostRepository from "~/features/scrims/ScrimPostRepository.server";
import * as SendouQMatch from "~/features/sendouq-match/core/SendouQMatch";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	isTournamentVisible,
	tournamentSharedCached,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as VodRepository from "~/features/vods/VodRepository.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import type { CommonUser } from "~/utils/kysely.server";
import type { LinkEmbedData } from "./chat-types";
import type * as LinkEmbeds from "./core/LinkEmbeds";

const LATEST_RESULTS_SHOWN = 3;

/**
 * The card data of a link to this site as the user would see the page: `null` when there is
 * nothing to show (unknown id, a page they can't see such as a draft tournament or someone
 * else's scrim, a bye).
 */
export async function resolveLinkEmbed({
	target,
	user,
}: {
	target: LinkEmbeds.RemoteTarget;
	user: AuthenticatedUser | undefined;
}): Promise<LinkEmbedData | null> {
	switch (target.type) {
		case "user":
			return resolveUser(target.identifier);
		case "userSeasons":
			return user ? resolveUserSeasons(target.identifier) : null;
		case "userResults":
			return resolveUserResults(target.identifier);
		case "team":
			return resolveTeam(target.customUrl);
		case "organization":
			return resolveOrganization(target.slug);
		case "sendouqMatch":
			return resolveSendouQMatch(target.matchId);
		case "scrim":
			return user ? resolveScrim({ scrimId: target.scrimId, user }) : null;
		case "lobby":
			return resolveLobby(target);
		case "article":
			return resolveArticle(target.slug);
		case "vod":
			return resolveVod(target.vodId);
		case "badge":
			return resolveBadge(target.badgeId);
		case "trophy":
			return resolveTrophy(target.trophyId);
		case "tournament":
		case "tournamentTeam":
		case "tournamentMatch":
		case "tournamentBracket": {
			const tournament = await visibleTournament(target.tournamentId, user);
			if (!tournament) return null;

			if (target.type === "tournamentTeam") {
				return resolveTournamentTeam({
					tournament,
					tournamentTeamId: target.tournamentTeamId,
					user,
				});
			}
			if (target.type === "tournamentMatch") {
				return resolveTournamentMatch({ tournament, matchId: target.matchId });
			}
			if (target.type === "tournamentBracket") {
				return resolveTournamentBracket({
					tournament,
					bracketIdx: target.bracketIdx,
				});
			}

			return {
				type: "tournament",
				name: tournament.ctx.name,
				logoUrl: tournament.ctx.logoUrl,
				startsAt: dateToDatabaseTimestamp(tournament.ctx.startsAt),
				teamsCount: tournament.ctx.teams.length,
				status: tournamentStatus(tournament),
			};
		}
	}
}

async function resolveUser(identifier: string): Promise<LinkEmbedData | null> {
	const user = await UserRepository.findIdByIdentifier(identifier);
	if (!user) return null;

	const { userCards } = await UserCardRepository.findAllByUserIdsCached({
		userIds: [user.id],
	});
	const card = userCards[user.id];

	return card ? { type: "user", card } : null;
}

async function resolveTeam(customUrl: string): Promise<LinkEmbedData | null> {
	const team = await TeamRepository.findByCustomUrl(customUrl);
	if (!team) return null;

	return {
		type: "team",
		name: team.name,
		avatarUrl: team.avatarUrl,
		members: team.members.map(commonUserOf),
	};
}

async function visibleTournament(
	tournamentId: number,
	user: { id: number } | undefined,
) {
	let tournament: Tournament;
	try {
		tournament = await tournamentSharedCached(tournamentId);
	} catch (error) {
		if (error instanceof Response && error.status === 404) return null;
		throw error;
	}

	return isTournamentVisible({ ctx: tournament.ctx, user }) ? tournament : null;
}

async function resolveTournamentTeam({
	tournament,
	tournamentTeamId,
	user,
}: {
	tournament: Tournament;
	tournamentTeamId: number;
	user: { id: number } | undefined;
}): Promise<LinkEmbedData | null> {
	const teams = await tournamentTeamsFullCached({
		tournamentId: tournament.ctx.id,
		user,
	});
	const team = teams.find((candidate) => candidate.id === tournamentTeamId);
	if (!team) return null;

	return {
		type: "tournamentTeam",
		name: team.name,
		logoUrl: team.logoUrl ?? tournament.ctx.logoUrl,
		seed: tournament.teamById(team.id)?.seed ?? null,
		tournamentName: tournament.ctx.name,
		members: team.members.map((member) =>
			commonUserOf({ ...member, id: member.userId }),
		),
	};
}

async function resolveTournamentMatch({
	tournament,
	matchId,
}: {
	tournament: Tournament;
	matchId: number;
}): Promise<LinkEmbedData | null> {
	const match = await TournamentMatchRepository.findMatchById(matchId);
	if (!match || match.tournamentId !== tournament.ctx.id) return null;

	const teamOne = match.opponentOne?.id
		? tournament.teamById(match.opponentOne.id)
		: null;
	const teamTwo = match.opponentTwo?.id
		? tournament.teamById(match.opponentTwo.id)
		: null;
	if (!teamOne || !teamTwo) return null;

	const { bracketName, roundName } = tournament.matchContextNamesById(matchId);

	return {
		type: "tournamentMatch",
		tournamentName: tournament.ctx.name,
		logoUrl: tournament.ctx.logoUrl,
		roundName: roundName ?? null,
		bracketName,
		status: match.winnerSide
			? "FINISHED"
			: match.startedAt
				? "ONGOING"
				: "UPCOMING",
		teams: [
			{
				name: teamOne.name,
				logoUrl: teamOne.logoUrl,
				score: match.opponentOne?.score ?? 0,
				isWinner: match.winnerSide === "opponent1",
			},
			{
				name: teamTwo.name,
				logoUrl: teamTwo.logoUrl,
				score: match.opponentTwo?.score ?? 0,
				isWinner: match.winnerSide === "opponent2",
			},
		],
	};
}

// leaves out the rest of a member's row (weapons, roles…) the card doesn't show
function commonUserOf(user: CommonUser): CommonUser {
	return {
		id: user.id,
		username: user.username,
		customUrl: user.customUrl,
		avatar: user.avatar,
	};
}

function tournamentStatus(tournament: Tournament) {
	if (tournament.ctx.isFinalized) return "FINISHED";

	return tournament.hasStarted ? "ONGOING" : "UPCOMING";
}

function resolveTournamentBracket({
	tournament,
	bracketIdx: requestedIdx,
}: {
	tournament: Tournament;
	bracketIdx: number | null;
}): LinkEmbedData | null {
	const bracketIdx = tournament.resolveBracketIdx(requestedIdx, null);
	const meta = tournament.bracketMetaByIdx(bracketIdx);
	if (!meta) return null;

	const bracket = meta.preview ? null : tournament.bracketByIdx(bracketIdx);
	const neverPlayed = bracket
		? Engine.unneededBracketResetMatchIds(bracket.data)
		: new Set<number>();
	const sets = (bracket?.data.match ?? []).filter(
		(match) =>
			match.opponent1 !== null &&
			match.opponent2 !== null &&
			!neverPlayed.has(match.id),
	);
	const setsDone = sets.filter((match) => match.winnerSide).length;

	return {
		type: "tournamentBracket",
		tournamentName: tournament.ctx.name,
		logoUrl: tournament.ctx.logoUrl,
		bracketName: meta.name,
		bracketType: meta.type,
		setsDone,
		setsTotal: sets.length,
		status: meta.preview
			? "UPCOMING"
			: meta.everyMatchOver
				? "FINISHED"
				: "ONGOING",
	};
}

async function userByIdentifier(identifier: string) {
	const user = await UserRepository.findIdByIdentifier(identifier);
	if (!user) return null;

	const { userCards } = await UserCardRepository.findAllByUserIdsCached({
		userIds: [user.id],
	});
	const card = userCards[user.id];

	return card ? commonUserOf(card) : null;
}

async function resolveUserSeasons(
	identifier: string,
): Promise<LinkEmbedData | null> {
	const user = await userByIdentifier(identifier);
	if (!user) return null;

	const [season = null] =
		await LeaderboardRepository.findSeasonsParticipatedInByUserId(user.id);
	const skill =
		season !== null ? await rankedUserSkill({ season, userId: user.id }) : null;

	return {
		type: "userSeasons",
		user,
		season,
		rank: skill
			? {
					tier: skill.tier,
					sp: ordinalToRoundedSp(skill.ordinal),
					leaderboardPlacement: skill.leaderboardPlacement ?? null,
				}
			: null,
	};
}

async function resolveUserResults(
	identifier: string,
): Promise<LinkEmbedData | null> {
	const user = await userByIdentifier(identifier);
	if (!user) return null;

	const results = await UserRepository.findResultsByUserId(user.id, {
		limit: LATEST_RESULTS_SHOWN,
	});

	return {
		type: "userResults",
		user,
		results: results.map((result) => ({
			eventName: result.eventName,
			placement: result.placement,
			participantCount: result.participantCount,
			startsAt: result.startsAt,
			logoUrl: result.logoUrl ?? null,
		})),
	};
}

async function resolveOrganization(
	slug: string,
): Promise<LinkEmbedData | null> {
	const organization = await TournamentOrganizationRepository.findBySlug(slug);
	if (!organization || organization.isArchived) return null;

	const nextEvent =
		await TournamentOrganizationRepository.findNextEventByOrganizationId(
			organization.id,
		);

	return {
		type: "organization",
		name: organization.name,
		avatarUrl: organization.avatarUrl ?? null,
		nextEvent: nextEvent
			? {
					name: nextEvent.name,
					tournamentId: nextEvent.tournamentId,
					eventId: nextEvent.eventId,
					startsAt: nextEvent.startsAt,
					logoUrl: nextEvent.logoUrl,
				}
			: null,
	};
}

async function resolveSendouQMatch(
	matchId: number,
): Promise<LinkEmbedData | null> {
	const match = await SQMatchRepository.findById(matchId);
	if (!match) return null;

	const score = SendouQMatch.score(match);
	const groupOf = (
		group: typeof match.groupAlpha,
		wins: number,
		otherWins: number,
	) => ({
		teamName: group.team?.name ?? null,
		members: group.members.map(commonUserOf),
		score: wins,
		isWinner: score.isDecisive && wins > otherWins,
	});

	return {
		type: "sendouqMatch",
		matchId: match.id,
		createdAt: match.createdAt,
		status: match.isCanceled
			? "CANCELED"
			: match.isLocked || match.confirmedAt
				? "CONFIRMED"
				: score.isDecisive
					? "REPORTED"
					: "ONGOING",
		groups: [
			groupOf(match.groupAlpha, score.alphaWins, score.bravoWins),
			groupOf(match.groupBravo, score.bravoWins, score.alphaWins),
		],
	};
}

async function resolveScrim({
	scrimId,
	user,
}: {
	scrimId: number;
	user: AuthenticatedUser;
}): Promise<LinkEmbedData | null> {
	const post = await ScrimPostRepository.findById(scrimId);
	if (!post || !Scrim.isAccepted(post)) return null;
	if (!Scrim.isParticipating(post, user.id) && !user.roles.includes("STAFF")) {
		return null;
	}

	const acceptedRequest = post.requests.find((request) => request.isAccepted);
	if (!acceptedRequest) return null;

	const sideOf = (side: {
		team: { name: string; avatarUrl: string | null } | null;
		users: Array<CommonUser & { isOwner: boolean }>;
	}) => ({
		name: Scrim.sideDisplayName(side),
		avatarUrl: side.team?.avatarUrl ?? null,
		members: side.users.map(commonUserOf),
	});

	return {
		type: "scrim",
		startsAt: post.startsAt,
		status: post.canceled
			? "CANCELED"
			: post.startsAt < databaseTimestampNow()
				? "PLAYED"
				: "BOOKED",
		sides: [sideOf(post), sideOf(acceptedRequest)],
	};
}

async function resolveLobby({
	lobbyId,
	shareKey,
}: {
	lobbyId: number;
	shareKey: string | null;
}): Promise<LinkEmbedData | null> {
	const lobby = await LobbyRepository.findById(lobbyId, { shareKey });
	if (!lobby) return null;

	return {
		type: "lobby",
		name: lobby.name,
		hostUsername: lobby.hostUsername,
		label: lobby.label,
		modes: lobby.modes,
		startsAt: lobby.startsAt,
		playerCount: lobby.participants.filter(
			(participant) => participant.status !== "WAITLISTED",
		).length,
		roomSize: lobby.roomSize,
		status: lobby.endedAt
			? "FINISHED"
			: lobby.startsAt > databaseTimestampNow()
				? "UPCOMING"
				: "ONGOING",
	};
}

function resolveArticle(slug: string): LinkEmbedData | null {
	const article = Articles.findBySlug(slug);
	if (!article) return null;

	return {
		type: "article",
		slug,
		title: article.title,
		description: article.description,
		authors: article.authors.map((author) => author.name),
		date: article.date.getTime(),
	};
}

async function resolveVod(vodId: number): Promise<LinkEmbedData | null> {
	const vod = await VodRepository.findVodById(vodId);
	if (!vod) return null;

	return {
		type: "vod",
		title: vod.title,
		youtubeId: vod.youtubeId,
		publishedAt: vod.youtubePublishedAt,
		pov:
			typeof vod.pov === "object" && vod.pov !== null
				? commonUserOf(vod.pov)
				: (vod.pov ?? null),
		weapons: R.unique(vod.matches.flatMap((match) => match.weapons)),
	};
}

async function resolveBadge(badgeId: number): Promise<LinkEmbedData | null> {
	const badge = await BadgeRepository.findById(badgeId);
	if (!badge) return null;

	return {
		type: "badge",
		displayName: badge.displayName,
		code: badge.code,
		hue: badge.hue,
		ownerCount: badge.owners.length,
		author: badge.author ? commonUserOf(badge.author) : null,
	};
}

async function resolveTrophy(trophyId: number): Promise<LinkEmbedData | null> {
	const trophy = await TrophyRepository.findById(trophyId);
	if (!trophy) return null;

	return {
		type: "trophy",
		name: trophy.name,
		model: trophy.model,
		code: trophy.code ?? null,
		ownerCount: trophy.owners.length,
		organizationName: trophy.organization?.name ?? null,
	};
}
