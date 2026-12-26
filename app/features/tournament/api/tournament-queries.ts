import { query } from "@solidjs/router";
import { isAfter, subDays } from "date-fns";
import * as R from "remeda";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as ScheduleViews from "~/features/availability/core/ScheduleViews.server";
import * as TournamentDuration from "~/features/availability/core/TournamentDuration.server";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import * as RunComps from "~/features/img-export/core/RunComps";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import type { Standing } from "~/features/tournament-bracket/core/Bracket";
import type {
	BracketDerivedMeta,
	Tournament,
	TournamentStream,
} from "~/features/tournament-bracket/core/Tournament";
import {
	bracketsMetaCached,
	canSeeTournamentFriendCodes,
	fetchTournamentStreams,
	requireTournamentVisible,
	type TournamentLayoutData,
	tournamentDataCached,
	tournamentFromParams,
	tournamentTeamsFullCached,
	tournamentTeamsFullInSeedOrder,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchVodRepository from "~/features/tournament-bracket/TournamentMatchVodRepository.server";
import { tournamentTeamPageParamsSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as Series from "~/features/tournament-organization/core/Series";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { hasPermission } from "~/modules/permissions/utils";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { redirect } from "~/utils/http";
import {
	forbidden,
	notFound,
	notFoundIfNullish,
	parseParams,
} from "~/utils/http-errors.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { paginateItems } from "~/utils/pagination.server";
import { idObject } from "~/utils/schema";
import { tournamentTeamsPage } from "~/utils/urls";
import * as Standings from "../core/Standings";
import { type AllRoundsItem, tournamentTeamSets } from "../core/sets.server";
import * as TrophyMacro from "../core/TrophyMacro";
import * as SavedCalendarEventRepository from "../SavedCalendarEventRepository.server";
import * as TournamentRepository from "../TournamentRepository.server";
import * as TournamentTeamRepository from "../TournamentTeamRepository.server";
import { TOURNAMENT } from "../tournament-constants";
import { tournamentTeamsSearchParams } from "../tournament-search-params";
import {
	getBracketProgressionLabel,
	seedsByStartingBracket,
} from "../tournament-utils";
import { tournamentLandingPageOf } from "../tournament-utils.server";

export type TournamentLayoutQueryData = Awaited<
	ReturnType<typeof tournamentLayout>
>;

export type TournamentRegistrationData = Awaited<
	ReturnType<typeof tournamentRegistration>
>;

export type TournamentTeamPageData = Awaited<
	ReturnType<typeof tournamentTeamPage>
>;

export type TournamentTeamCompsData = Awaited<
	ReturnType<typeof tournamentTeamComps>
>;

/** How many rosters are rendered (and shipped) per page of the teams tab. */
const TEAMS_PAGE_SIZE = 50;

const pageSchema = v.pipe(v.number(), v.integer(), v.minValue(1));

/**
 * The tournament shown by every `/to/:id` page, its brackets' state left out ({@link tournamentBracketsState}): the
 * organizers alone see the stream queue's pairs not yet public and the prepared maps, the VoDs are there once the
 * tournament is over and recent. With the counts of the streams and helpdesk tab badges.
 */
export const tournamentLayout = query(async (tournamentId: string) => {
	"use server";

	const user = getUser();
	const parsedTournamentId = parseTournamentId(tournamentId);

	const tournament = await tournamentDataCached(parsedTournamentId);
	requireTournamentVisible({ ctx: tournament.ctx, user });

	const showVods =
		tournament.ctx.isFinalized &&
		isAfter(
			databaseTimestampToDate(tournament.ctx.startsAt),
			subDays(new Date(), TOURNAMENT.VOD_VISIBILITY_DAYS),
		);

	const layoutTournament: TournamentLayoutData = {
		// queued pairs (e.g. the next swiss round's, before it is published) and flagged entries are for the staff
		ctx: hasPermission(tournament.ctx, "MANAGE_MATCHES", user)
			? tournament.ctx
			: {
					...tournament.ctx,
					streamQueue: tournament.ctx.streamQueue.filter(StreamQueue.isPublic),
				},
	};

	return {
		tournament: layoutTournament,
		/** Count for the streams tab badge; the streams view loads the actual streams itself. */
		streamsCount: LiveStream.groupByStreamer(tournament.streams).length,
		/** Count for the helpdesk tab badge, for the organizers of a tournament with the helpdesk on. */
		helpdeskWaitingCount:
			hasPermission(tournament.ctx, "ORGANIZE", user) &&
			TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled
				? await HelpdeskInbox.waitingCountOfTournament({
						id: parsedTournamentId,
						isFinalized: Boolean(tournament.ctx.isFinalized),
					})
				: undefined,
		preparedMaps:
			hasPermission(tournament.ctx, "ORGANIZE", user) &&
			!tournament.ctx.isFinalized
				? await TournamentRepository.findPreparedMapsById(parsedTournamentId)
				: undefined,
		vods: showVods
			? await TournamentMatchVodRepository.findVodsByTournamentId(
					parsedTournamentId,
				)
			: undefined,
	};
}, "tournamentLayout");

/** State of the brackets, read apart from {@link tournamentLayout} as every set ending changes it. */
export const tournamentBracketsState = query(
	async (tournamentId: string): Promise<BracketDerivedMeta[]> => {
		"use server";

		const parsedTournamentId = parseTournamentId(tournamentId);

		const tournament = await tournamentDataCached(parsedTournamentId);
		requireTournamentVisible({ ctx: tournament.ctx, user: getUser() });

		return bracketsMetaCached(parsedTournamentId);
	},
	"tournamentBracketsState",
);

/** The queries of the tournament every `/to/:id` page shows, kept live on all of them. */
export const TOURNAMENT_LAYOUT_KEYS = [
	tournamentLayout.key,
	tournamentBracketsState.key,
];

/** Where `/to/:id` leads, always a redirect (see `tournamentLandingPage`). A document request is redirected by `tournamentLandingMiddleware`. */
export const tournamentLanding = query(async (tournamentId: string) => {
	"use server";

	throw redirect(await tournamentLandingPageOf({ id: tournamentId }));
}, "tournamentLanding");

/**
 * The info page's description (with the trophy model its trophy macro shows), the estimated end of a single day
 * tournament yet to start, and whether the viewer saved it to their calendar.
 */
export const tournamentInfo = query(async (tournamentId: string) => {
	"use server";

	const {
		tournament,
		tournamentId: parsedTournamentId,
		user,
	} = await tournamentFromParams({ id: tournamentId }, { for: "view" });

	const { description, trophyId } =
		await TournamentRepository.findDescriptionById(parsedTournamentId);
	const trophyModel =
		trophyId !== null && description && TrophyMacro.isUsedIn(description)
			? await TrophyRepository.findModelById(trophyId)
			: null;
	const endsAt =
		(await estimatedEnd(tournament)?.catch((error) => {
			logger.error("Failed to estimate the tournament's end", error);
			return null;
		})) ?? null;

	return {
		isSaved: user
			? await SavedCalendarEventRepository.isSaved({
					userId: user.id,
					tournamentId: parsedTournamentId,
				})
			: false,
		description,
		trophyModel,
		endsAt,
	};
}, "tournamentInfo");

/**
 * What the register page shows the logged in viewer: their own team in full, their friends and teammates to add (with
 * their availability during a tournament yet to start) and their sendou.ink teams to register as. `null` when logged out.
 */
export const tournamentRegistration = query(async (tournamentId: string) => {
	"use server";

	const {
		tournament,
		tournamentId: parsedTournamentId,
		user,
	} = await tournamentFromParams({ id: tournamentId }, { for: "view" });
	if (!user) return null;

	const teamMemberOf = tournament.teamMemberOfByUser(user);
	const friendPlayers = await SQGroupRepository.findFriendsAndTeammates(
		user.id,
	);
	const availability =
		(await rosterAvailability({
			tournament,
			userId: user.id,
			friendIds: friendPlayers.friends.map((friend) => friend.id),
		})?.catch((error) => {
			logger.error("Failed to resolve registration availability", error);
			return null;
		})) ?? null;
	const teams = await TeamRepository.findAllByMemberUserId(user.id);

	if (!teamMemberOf) {
		return {
			ownTeam: null,
			mapPool: null,
			friendPlayers,
			availability,
			teams,
		};
	}

	const ownTeam =
		(
			await tournamentTeamsFullCached({
				tournamentId: parsedTournamentId,
				user,
			})
		).find((team) => team.id === teamMemberOf.id) ?? null;

	return {
		ownTeam,
		mapPool: ownTeam?.mapPool ?? null,
		friendPlayers,
		availability,
		teams,
	};
}, "tournamentRegistration");

export const tournamentRules = query(async (tournamentId: string) => {
	"use server";

	const { tournamentId: parsedTournamentId } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);

	return {
		rules: await TournamentRepository.findRulesById(parsedTournamentId),
	};
}, "tournamentRules");

/**
 * One page (`page`, the page's `page` search param) of the teams tab's rosters in seed order, each with its seed
 * (and its starting bracket in a tournament with several). The members come with the sentiment of the viewer's private
 * note and, for who may see them, their friend codes. A page past the last redirects to the last.
 */
export const tournamentTeamList = query(
	async (tournamentId: string, page: number) => {
		"use server";

		const { tournament, user } = await tournamentFromParams(
			{ id: tournamentId },
			{ for: "view" },
		);
		const parsedPage = v.safeParse(pageSchema, page);
		if (!parsedPage.success) notFound();

		const teams = await tournamentTeamsFullInSeedOrder({ tournament, user });
		const seedInfoByTeamId = teamSeedInfo(tournament);

		const {
			items: pageTeams,
			currentPage,
			pagesCount,
		} = paginateItems({
			page: parsedPage.output,
			pageSize: TEAMS_PAGE_SIZE,
			items: teams,
			pageHref: (lastPage) =>
				tournamentTeamsSearchParams.href(
					tournamentTeamsPage(tournament.ctx.id),
					{ page: lastPage },
				),
		});

		const rosterFields = await UserCardRepository.findRosterFieldsByUserIds({
			userIds: pageTeams.flatMap((team) =>
				team.members.map((member) => member.userId),
			),
			include: {
				friendCode: canSeeTournamentFriendCodes({ ctx: tournament.ctx, user }),
			},
		});

		return {
			teams: pageTeams.map((team) => ({
				...team,
				members: team.members.map((member) => ({
					...member,
					...rosterFields(member.userId),
				})),
				seedInfo: seedInfoByTeamId.get(team.id),
			})),
			currentPage,
			pagesCount,
		};
	},
	"tournamentTeamList",
);

/**
 * The team page of `/to/:id/teams/:tid`: the team with its sets, record, placement and division, the invite link of
 * its add sub popover (for its own captain only) and the user cards of its members and opponents, with their friend
 * codes for who may see them. A team that didn't check in to a started tournament is not found.
 */
export const tournamentTeamPage = query(
	async (tournamentId: string, tournamentTeamId: string) => {
		"use server";

		const { tid: parsedTournamentTeamId } = parseTeamParams(
			tournamentId,
			tournamentTeamId,
		);

		const {
			tournament: fullTournament,
			tournamentId: parsedTournamentId,
			user,
		} = await tournamentFromParams({ id: tournamentId }, { for: "view" });
		const { data, ctx } = await tournamentDataCached(parsedTournamentId);

		const team = (
			await tournamentTeamsFullCached({
				tournamentId: parsedTournamentId,
				user,
			})
		).find((t) => t.id === parsedTournamentTeamId);
		const tournamentHasStarted = data.stage.length > 0;
		if (!team || (tournamentHasStarted && team.checkIns.length === 0)) {
			notFound();
		}

		const setHistory = await TournamentMatchRepository.findByTournamentTeamId(
			parsedTournamentTeamId,
		);
		const allRounds: AllRoundsItem[] = data.round.map((round) => {
			const stage = data.stage.find((s) => s.id === round.stageId);
			invariant(stage, "Stage not found for round");
			invariant(stage.name, "Stage from the database is missing a name");

			return {
				stageId: stage.id,
				stageName: stage.name,
				stageType: stage.type,
				roundNumber: round.number,
				section: round.section,
			};
		});

		const sets = tournamentTeamSets({ sets: setHistory, allRounds });
		const standingsResult = Standings.tournamentStandings(fullTournament);
		const overallStandings = Standings.flattenStandings(standingsResult);
		const undergroundBracketIdx = fullTournament.bracketsMeta.find(
			(bracket) => bracket.isUnderground,
		)?.idx;

		const { userCards } = await UserCardRepository.findAllByUserIdsCached({
			userIds: R.unique([
				...team.members.map((member) => member.userId),
				...sets.flatMap((set) =>
					set.opponent.roster.map((opponent) => opponent.id),
				),
			]),
			include: {
				friendCode: canSeeTournamentFriendCodes({ ctx, user }),
			},
		});

		return {
			userCards,
			tournamentTeamId: parsedTournamentTeamId,
			team: {
				...team,
				members: team.members.map((member) => ({
					...member,
					noteSentiment:
						userCards[member.userId]?.privateNote?.sentiment ?? null,
					friendCode: userCards[member.userId]?.friendCode ?? null,
				})),
			},
			// the invite link of the add sub popover, only the team's own captain gets it
			subInviteCode: canAddSubs(fullTournament, parsedTournamentTeamId, user)
				? await TournamentTeamRepository.findInviteCodeById(
						parsedTournamentTeamId,
					)
				: null,
			activePlayers:
				sets.length > 0
					? fullTournament.participatedPlayerUserIdsByTeamId(
							parsedTournamentTeamId,
						)
					: undefined,
			tournamentName: ctx.name,
			sets: sets.map((set) => ({
				...set,
				// the layout ships no bracket match data, so the names can't be derived in the view
				matchContextNames: fullTournament.matchContextNamesById(
					set.tournamentMatchId,
				),
			})),
			record:
				Standings.recordByTeamId(fullTournament).get(parsedTournamentTeamId) ??
				null,
			participatedUsersCount: fullTournament.participatedUserIds?.size ?? 0,
			division:
				standingsResult.type !== "single"
					? (standingsResult.standings.find((div) =>
							div.standings.some(
								(standing) => standing.team.id === parsedTournamentTeamId,
							),
						)?.div ?? null)
					: null,
			placement: overallStandings.find(
				(standing) => standing.team.id === parsedTournamentTeamId,
			)?.placement,
			undergroundPlacement:
				typeof undergroundBracketIdx === "number"
					? fullTournament
							.bracketByIdx(undergroundBracketIdx)
							?.standings.find(
								(standing) => standing.team.id === parsedTournamentTeamId,
							)?.placement
					: undefined,
		};
	},
	"tournamentTeamPage",
);

/** The queries of the pages showing the teams' rosters, the viewer's own team's on the register page included. */
export const TOURNAMENT_ROSTER_KEYS = [
	tournamentRegistration.key,
	tournamentTeamList.key,
	tournamentTeamPage.key,
];

/**
 * The weapon comps of a team's run for its image export, for its own members only: theirs and each opponent's, from
 * the reported weapons and scanned scoreboards (a comp missing players is left empty), with the viewer's earlier wins
 * in the tournament's series.
 */
export const tournamentTeamComps = query(
	async (tournamentId: string, tournamentTeamId: string) => {
		"use server";

		const user = requireUser();
		const { id: parsedTournamentId, tid: parsedTournamentTeamId } =
			parseTeamParams(tournamentId, tournamentTeamId);

		const tournament = await tournamentDataCached(parsedTournamentId);
		const team = notFoundIfNullish(
			tournament.ctx.teams.find(
				(candidate) => candidate.id === parsedTournamentTeamId,
			),
		);

		if (!team.memberUserIds.includes(user.id)) {
			forbidden();
		}

		const minMembersPerTeam = tournament.ctx.settings.minMembersPerTeam ?? 4;
		const fullCompOnly = (comp: MainWeaponId[]) =>
			comp.length >= minMembersPerTeam ? comp : [];

		const teamIdByUserId = new Map<number, number>();
		for (const eachTeam of tournament.ctx.teams) {
			for (const userId of eachTeam.memberUserIds) {
				teamIdByUserId.set(userId, eachTeam.id);
			}
		}

		const sets = await TournamentMatchRepository.findByTournamentTeamId(
			parsedTournamentTeamId,
		);
		const tournamentMatchIds = sets.map((set) => set.tournamentMatchId);
		const reportedByMatchId = R.groupBy(
			await ReportedWeaponRepository.findByTournamentMatchIds(
				tournamentMatchIds,
			),
			(row) => row.tournamentMatchId,
		);
		const scoreboardsByMatchId = R.groupBy(
			await ScannerIngestRepository.findScoreboardsByTournamentMatchIds(
				tournamentMatchIds,
			),
			(scoreboard) => scoreboard.tournamentMatchId,
		);

		const ownObservations: RunComps.CompObservation[] = [];
		const opponentComps: Array<{
			tournamentMatchId: number;
			comp: MainWeaponId[];
		}> = [];
		let mapOrderOffset = 0;

		for (const set of sets) {
			const reported = reportedByMatchId[set.tournamentMatchId] ?? [];
			const scoreboards = scoreboardsByMatchId[set.tournamentMatchId] ?? [];

			const opponentObservations: RunComps.CompObservation[] = [];

			for (let mapIndex = 0; mapIndex < set.matches.length; mapIndex++) {
				const mapOrder = mapOrderOffset + mapIndex;
				const ingestedPlayers =
					scoreboards.find((scoreboard) => scoreboard.mapIndex === mapIndex)
						?.data.players ?? [];
				const reportedForMap = reported.filter(
					(row) => row.mapIndex === mapIndex,
				);

				const observationsFor = (teamId: number) =>
					RunComps.mapObservations({
						mapOrder,
						reported: reportedForMap.filter(
							(row) => teamIdByUserId.get(row.userId) === teamId,
						),
						ingested: ingestedPlayers.filter(
							(player) => player.tournamentTeamId === teamId,
						),
					});

				ownObservations.push(...observationsFor(parsedTournamentTeamId));
				opponentObservations.push(...observationsFor(set.otherTeamId));
			}

			mapOrderOffset += set.matches.length;

			opponentComps.push({
				tournamentMatchId: set.tournamentMatchId,
				comp: fullCompOnly(RunComps.buildComp(opponentObservations)),
			});
		}

		return {
			ownComp: fullCompOnly(RunComps.buildComp(ownObservations)),
			opponentComps,
			previousSeriesWins: await previousSeriesWins({
				organizationId: tournament.ctx.organization?.id,
				tournamentName: tournament.ctx.name,
				tournamentId: parsedTournamentId,
				userId: user.id,
			}),
		};
	},
	"tournamentTeamComps",
);

/** The team an invite code (the join page's `code` search param) is for, `null` when it is for none. */
export const tournamentJoinTeam = query(async (inviteCode: string | null) => {
	"use server";

	const parsedInviteCode = v.safeParse(v.nullable(v.string()), inviteCode);
	if (!parsedInviteCode.success) notFound();

	const team = parsedInviteCode.output
		? await TournamentTeamRepository.findByInviteCode(parsedInviteCode.output)
		: null;

	return { teamId: team?.id ?? null };
}, "tournamentJoinTeam");

/** The results page's standings, each team with its roster, SPR and matches; from the results saved at finalization once finalized. */
export const tournamentResults = query(async (tournamentId: string) => {
	"use server";

	const { tournament, tournamentId: parsedTournamentId } =
		await tournamentFromParams({ id: tournamentId }, { for: "view" });

	const teams = await tournamentTeamsFullCached({
		tournamentId: parsedTournamentId,
	});

	const rosterByTeamId = new Map(
		teams.map((team) => [
			team.id,
			team.members.map((member) => ({
				userId: member.userId,
				username: member.username,
				country: member.country,
			})),
		]),
	);

	const matchesByTeamId = Standings.matchesPlayedByTeamId(tournament);

	const toRows = (standings: Standing[]) => {
		const sprByTeamId = Standings.sprByTeamId(standings);

		return standings.map((standing) => ({
			placement: standing.placement,
			spr: sprByTeamId.get(standing.team.id) ?? 0,
			team: {
				id: standing.team.id,
				name: standing.team.name,
				seed: standing.team.seed,
				logoUrl: standing.team.logoUrl,
			},
			roster: (rosterByTeamId.get(standing.team.id) ?? []).filter((member) =>
				standing.team.memberUserIds.includes(member.userId),
			),
			matches: matchesByTeamId.get(standing.team.id) ?? [],
		}));
	};

	const persistedStandings = tournament.ctx.isFinalized
		? Standings.standingsFromPersistedResults({
				tournament,
				results:
					await TournamentRepository.findResultsByTournamentId(
						parsedTournamentId,
					),
			})
		: null;
	const result =
		persistedStandings ?? Standings.tournamentStandings(tournament);

	return {
		standings:
			result.type === "single"
				? {
						type: "single" as const,
						standings: toRows(result.standings),
					}
				: {
						type: "multi" as const,
						standings: result.standings.map(({ div, standings }) => ({
							div,
							standings: toRows(standings),
						})),
					},
	};
}, "tournamentResults");

/**
 * The live streams of the tournament's players and casters with their user cards. For a viewer without Splattercolor
 * Screen, each stream also tells whether the match it shows allows it.
 */
export const tournamentStreams = query(async (tournamentId: string) => {
	"use server";

	const {
		tournament,
		tournamentId: parsedTournamentId,
		user,
	} = await tournamentFromParams({ id: tournamentId }, { for: "view" });

	const streams = await fetchTournamentStreams(parsedTournamentId);

	const showsScreenLegality = user
		? await MatchProfileRepository.hasNoScreenByUserId(user.id)
		: false;

	return {
		streams: showsScreenLegality
			? await withScreenLegality(streams, tournament)
			: streams.map((stream) => ({ ...stream, screenLegal: undefined })),
		...(await UserCardRepository.findAllByUserIds({
			userIds: streams.flatMap((stream) =>
				stream.userId !== null ? [stream.userId] : [],
			),
		})),
	};
}, "tournamentStreams");

function parseTournamentId(tournamentId: string) {
	return parseParams({ params: { id: tournamentId }, schema: idObject }).id;
}

function parseTeamParams(tournamentId: string, tournamentTeamId: string) {
	return parseParams({
		params: { id: tournamentId, tid: tournamentTeamId },
		schema: tournamentTeamPageParamsSchema,
	});
}

function estimatedEnd(tournament: Tournament) {
	if (tournament.isLeague) return null;
	if (tournament.ctx.startsAt <= new Date()) return null;
	const isMultiSession = tournament.ctx.settings.bracketProgression.some(
		(bracket) => bracket.startTime,
	);
	if (isMultiSession) return null;

	return TournamentDuration.estimatedEndsAt({
		name: tournament.ctx.name,
		organizationId: tournament.ctx.organization?.id ?? null,
		startsAt: dateToDatabaseTimestamp(tournament.ctx.startsAt),
		minMembersPerTeam: tournament.minMembersPerTeam,
		bracketTypes: tournament.ctx.settings.bracketProgression.map(
			(bracket) => bracket.type,
		),
		teamCount: tournament.ctx.teams.length,
	});
}

function rosterAvailability({
	tournament,
	userId,
	friendIds,
}: {
	tournament: Tournament;
	userId: number;
	friendIds: Array<number>;
}) {
	if (tournament.isLeague) return null;

	const startsAt = dateToDatabaseTimestamp(tournament.ctx.startsAt);
	if (tournament.ctx.startsAt <= new Date()) return null;

	return ScheduleViews.registrationAvailability({
		tournament: {
			id: tournament.ctx.id,
			name: tournament.ctx.name,
			organizationId: tournament.ctx.organization?.id ?? null,
			startsAt,
			minMembersPerTeam: tournament.minMembersPerTeam,
			bracketTypes: tournament.ctx.settings.bracketProgression.map(
				(bracket) => bracket.type,
			),
			teamCount: tournament.ctx.teams.length,
		},
		userIds: R.unique([userId, ...friendIds]),
		timezone: getViewerTimezone() ?? "UTC",
		viewerId: userId,
	});
}

function teamSeedInfo(tournament: Tournament) {
	const seedByTeamId = seedsByStartingBracket(tournament.ctx.teams);

	return new Map(
		tournament.ctx.teams.map((team) => {
			return [
				team.id,
				{
					seed: seedByTeamId.get(team.id)!,
					bracketLabel: tournament.isMultiStartingBracket
						? getBracketProgressionLabel(
								team.startingBracketIdx ?? 0,
								tournament.ctx.settings.bracketProgression,
							)
						: undefined,
				},
			] as const;
		}),
	);
}

function canAddSubs(
	tournament: Tournament,
	tournamentTeamId: number,
	user: { id: number } | undefined,
) {
	if (tournament.ownedTeamByUser(user)?.id !== tournamentTeamId) return false;

	return (
		tournament.hasStarted &&
		!tournament.everyBracketOver &&
		tournament.autonomousSubs &&
		tournament.teamMemberOfProgressStatus(user)?.type !== "THANKS_FOR_PLAYING"
	);
}

/** Wins of the user in the series this tournament belongs to, `null` if it belongs to none. */
async function previousSeriesWins({
	organizationId,
	tournamentName,
	tournamentId,
	userId,
}: {
	organizationId?: number;
	tournamentName: string;
	tournamentId: number;
	userId: number;
}) {
	if (!organizationId) return null;

	const organizationSeries =
		await TournamentOrganizationRepository.findAllSeriesByOrganizationIds([
			organizationId,
		]);
	const series = Series.findByEventName({
		series: organizationSeries,
		eventName: tournamentName,
	});
	if (!series) return null;

	return TournamentOrganizationRepository.findAllSeriesWinsByUserId({
		organizationId,
		eventNameFilter: Series.eventNameFilter({ series, organizationSeries }),
		userId,
		excludeTournamentId: tournamentId,
	});
}

/** Marks each stream with whether Splattercolor Screen can be played in the match it shows, `undefined` when it shows no match in progress. */
async function withScreenLegality(
	streams: TournamentStream[],
	tournament: Tournament,
) {
	const streamedMatchIds = streams.map(
		(stream) => streamedMatch(stream, tournament)?.id ?? null,
	);
	const noScreenByMatchId = await TournamentMatchRepository.findNoScreenByIds(
		streamedMatchIds.filter((matchId) => matchId !== null),
	);

	return streams.map((stream, i) => {
		const matchId = streamedMatchIds[i];
		const noScreen =
			matchId !== null ? noScreenByMatchId.get(matchId) : undefined;

		return {
			...stream,
			screenLegal: noScreen === undefined ? undefined : !noScreen,
		};
	});
}

/** The match in progress a stream shows: the one its team plays, or for a cast the one on stream on it. */
function streamedMatch(stream: TournamentStream, tournament: Tournament) {
	if (stream.teamId !== null) {
		return tournament.startedMatchByTeamId(stream.teamId);
	}

	const castedMatchId = tournament.ctx.streamQueue.find(
		(entry) => entry.isOnStream && LiveStream.isSameAccount(entry, stream),
	)?.matchId;
	if (!castedMatchId) return null;

	const bracketIdx = tournament.matchIdToBracketIdx(castedMatchId);
	if (bracketIdx === null) return null;

	const bracket = tournament.bracketByIdx(bracketIdx);
	if (bracket?.matchStatus(castedMatchId) !== "STARTED") return null;

	return bracket.data.match.find((match) => match.id === castedMatchId) ?? null;
}
