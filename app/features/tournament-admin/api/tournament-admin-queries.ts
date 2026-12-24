import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import * as TournamentAuditLogRepository from "~/features/tournament/TournamentAuditLogRepository.server";
import { AUDIT_LOG_PAGE_SIZE } from "~/features/tournament/TournamentAuditLogRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { TOURNAMENT_AUDIT_LOG_TYPES } from "~/features/tournament/tournament-constants";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	requireTournamentVisible,
	type TournamentTeamFull,
	tournamentDataCached,
	tournamentFromParams,
	tournamentTeamsFullCached,
	tournamentTeamsFullInSeedOrder,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as StationsBoard from "~/features/tournament-stations/core/StationsBoard";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { stationsBoardTopics } from "~/features/tournament-stations/tournament-stations-utils";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { redirect } from "~/utils/http";
import { notFound, paginate } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { tournamentAdminPage } from "~/utils/urls";
import { tournamentAuditSearchParams } from "../tournament-admin-search-params";

export type TournamentAdminSeedsData = Awaited<
	ReturnType<typeof tournamentAdminSeeds>
>;

export type TournamentAdminStationsData = Awaited<
	ReturnType<typeof tournamentAdminStations>
>;

export type TournamentStationsBoardData = Awaited<
	ReturnType<typeof tournamentStationsBoard>
>;

export type TournamentAuditLogData = Awaited<
	ReturnType<typeof tournamentAuditLog>
>;

export type ImportableTeamsData = Awaited<
	ReturnType<typeof tournamentImportableTeams>
>;

export type TournamentAuditFilters = SearchParamsValues<
	typeof tournamentAuditSearchParams.shape
>;

/** The teams of the admin teams page in seed order, with their members' Discord ids for its search and export. */
export const tournamentAdminTeams = query(async (tournamentId: string) => {
	"use server";

	const { tournament, user } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "organizerView" },
	);

	const teams = await tournamentTeamsFullInSeedOrder({ tournament, user });
	const discordIds = await UserRepository.findDiscordIdsByUserIds(
		teams.flatMap((team) => team.members.map((member) => member.userId)),
	);

	return {
		teams,
		memberDiscordIds: Object.fromEntries(discordIds),
	};
}, "tournamentAdminTeams");

/** The team whose registration the admin registration form edits, `null` for a new team (`tournamentTeamId` is `null`). */
export const tournamentAdminRegistration = query(
	async (tournamentId: string, tournamentTeamId: string | null) => {
		"use server";

		const parsedTeamId = v.safeParse(v.nullable(id), tournamentTeamId);
		if (!parsedTeamId.success) notFound();

		const { user } = await tournamentFromParams(
			{ id: tournamentId },
			{ for: "organizerView" },
		);

		if (typeof parsedTeamId.output !== "number") return { team: null };

		const team =
			(
				await tournamentTeamsFullCached({
					tournamentId: Number(tournamentId),
					user,
				})
			).find((t) => t.id === parsedTeamId.output) ?? null;

		return { team };
	},
	"tournamentAdminRegistration",
);

/** Teams (with rosters) of another tournament the admin registration form can import, fake players left out. */
export const tournamentImportableTeams = query(
	async (tournamentId: string, fromTournamentId: number) => {
		"use server";

		const parsedFromTournamentId = v.safeParse(id, fromTournamentId);
		if (!parsedFromTournamentId.success) notFound();

		const { tournament, user } = await tournamentFromParams(
			{ id: tournamentId },
			{ for: "organizerView" },
		);

		const { ctx } = await tournamentDataCached(parsedFromTournamentId.output);
		requireTournamentVisible({ ctx, user });

		const fromTournamentTeams = await tournamentTeamsFullCached({
			tournamentId: parsedFromTournamentId.output,
			user,
		});

		return {
			// fake players are shared by every test tournament, they are never copied nor recreated as placeholders
			teams: fromTournamentTeams.flatMap((team) => {
				const members = team.members.filter((member) => !member.isFakePlayer);
				if (members.length === 0) return [];

				return {
					id: team.id,
					name: team.name,
					avatarImgId: team.avatarImgId,
					pickupAvatarUrl: team.pickupAvatarUrl,
					linkedTeam: team.team
						? { id: team.team.id, logoUrl: team.team.logoUrl }
						: null,
					members: members.map((member) => ({
						userId: member.userId,
						username: member.username,
						inGameName: member.inGameName,
						tournamentName: member.tournamentName,
						isOwner: member.role === "OWNER",
						isPlaceholder: Boolean(member.isPlaceholder),
					})),
					mapPool: importableMapPool(team.mapPool, tournament),
				};
			}),
		};
	},
	"tournamentImportableTeams",
);

/** The teams of the admin seeds page in seed order, the seeding as last saved and the members' user cards. */
export const tournamentAdminSeeds = query(async (tournamentId: string) => {
	"use server";

	const { tournament, user } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "organizerView" },
	);

	const teams = await tournamentTeamsFullInSeedOrder({ tournament, user });

	const userIds = R.unique(
		teams.flatMap((team) => team.members.map((member) => member.userId)),
	);

	return {
		teams,
		seedingSnapshot: await TournamentRepository.findSeedingSnapshotById(
			tournament.ctx.id,
		),
		...(await UserCardRepository.findAllByUserIds({
			userIds,
		})),
	};
}, "tournamentAdminSeeds");

/** The stations of an ongoing LAN for its stations form, each telling whether unfinished matches are queued on it. */
export const tournamentAdminStations = query(async (tournamentId: string) => {
	"use server";

	const { tournament } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "organizerView" },
	);

	if (!tournament.isLan || tournament.ctx.isFinalized) {
		throw redirect(tournamentAdminPage(tournament.ctx.id));
	}

	const placements =
		await TournamentStationRepository.findMatchPlacementsByTournamentId(
			tournament.ctx.id,
		);
	const isUnfinished = (matchId: number) =>
		tournament.matchIdToBracketIdx(matchId) !== null &&
		tournament.matchStatusById(matchId) !== "COMPLETED";

	return {
		stations: (
			await TournamentStationRepository.findAllByTournamentId(tournament.ctx.id)
		).map((station) => ({
			...station,
			hasQueuedMatches: placements.some(
				(placement) =>
					placement.stationId === station.id && isUnfinished(placement.matchId),
			),
		})),
	};
}, "tournamentAdminStations");

/**
 * The stations board of an ongoing LAN, for its staff who may see it (editable by organizers and streamers), with
 * the topics whose broadcasts change it.
 */
export const tournamentStationsBoard = query(async (tournamentId: string) => {
	"use server";

	const user = requireUser();
	const { tournament } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);

	if (
		!tournament.isLan ||
		tournament.ctx.isFinalized ||
		!tournament.canSeeStationsBoard(user)
	) {
		throw redirect(
			tournamentLandingPage({
				tournamentId: tournament.ctx.id,
				status: tournament.status,
			}),
		);
	}

	const state = await tournamentStationsState(tournament);
	const board = StationsBoard.build({
		tournament,
		stations: state?.stations ?? [],
		placements: state?.placements ?? [],
		matchStarts: state?.etas.matchStarts ?? new Map(),
		now: Date.now(),
	});

	return {
		...board,
		canEdit: tournament.isOrganizerOrStreamer(user),
		topics: stationsBoardTopics(tournament),
	};
}, "tournamentStationsBoard");

/** One page of the tournament's audit log, filtered by event type and team, with the teams to filter by. */
export const tournamentAuditLog = query(
	async (tournamentId: string, filters: TournamentAuditFilters) => {
		"use server";

		const { tournament } = await tournamentFromParams(
			{ id: tournamentId },
			{ for: "organizerView" },
		);

		const parsedFilters = v.safeParse(auditFiltersSchema, filters);
		if (!parsedFilters.success) notFound();
		const { page, auditType, auditTeam } = parsedFilters.output;

		const events = await TournamentAuditLogRepository.findByTournamentId({
			tournamentId: tournament.ctx.id,
			type: auditType ?? undefined,
			tournamentTeamHistoryId: auditTeam ?? undefined,
			limit: AUDIT_LOG_PAGE_SIZE,
			offset: (page - 1) * AUDIT_LOG_PAGE_SIZE,
		});
		const totalCount = await TournamentAuditLogRepository.countByTournamentId({
			tournamentId: tournament.ctx.id,
			type: auditType ?? undefined,
			tournamentTeamHistoryId: auditTeam ?? undefined,
		});
		const teams = await TournamentAuditLogRepository.findTeamsByTournamentId(
			tournament.ctx.id,
		);

		return {
			events,
			teams,
			...paginate({
				url: new URL(
					tournamentAuditSearchParams.href(
						`${tournamentAdminPage(tournament.ctx.id)}/audit`,
						{ auditType, auditTeam },
					),
					"http://localhost",
				),
				page,
				pageSize: AUDIT_LOG_PAGE_SIZE,
				totalCount,
			}),
		};
	},
	"tournamentAuditLog",
);

const auditFiltersSchema = v.object({
	page: v.pipe(v.number(), v.integer(), v.minValue(1)),
	auditType: v.nullable(v.picklist(TOURNAMENT_AUDIT_LOG_TYPES)),
	auditTeam: v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
});

/** The team's picks if they are a complete, legal map pool in the tournament being registered to. */
function importableMapPool(
	mapPool: TournamentTeamFull["mapPool"],
	tournament: Tournament,
) {
	const teamPick = tournament.teamPickSettings;
	if (!mapPool || !teamPick) return null;

	const status = TeamPick.validateTeamPool({
		mapPool: new MapPool(mapPool),
		teamPick,
		pool: tournament.mapPool,
	});

	return status === "VALID" ? mapPool : null;
}
