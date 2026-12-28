import { query } from "@solidjs/router";
import * as R from "remeda";
import type { getUser } from "~/features/auth/core/user.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as TeamEligibility from "~/features/tournament/core/TeamEligibility.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { notFound } from "~/utils/http-errors.server";
import type {
	LFGGroup,
	LFGGroupMember,
	LFGOwnTeam,
} from "../components/LFGGroupCard";
import * as TournamentLFGRepository from "../TournamentLFGRepository.server";

export type TournamentLfgData = Awaited<ReturnType<typeof tournamentLfg>>;

export type SubEntry = Extract<
	TournamentLfgData,
	{ mode: "subs" }
>["subs"][number];

/**
 * The `/to/:id/looking` page: while registration is open the queue of groups looking for members (the viewer's own
 * group or registered team, the likes it gave and got), after it the sub posts. Viewing it resolves the viewer's
 * notifications of likes received and accepted.
 */
export const tournamentLfg = query(async (tournamentId: string) => {
	"use server";

	const {
		tournament,
		tournamentId: parsedTournamentId,
		user,
	} = await tournamentFromParams({ id: tournamentId }, { for: "view" });

	if (!tournament.lfgEnabled) {
		notFound();
	}

	if (tournament.isInvitational) {
		notFound();
	}

	if (user) {
		await resolveNotifications({
			userIds: [user.id],
			type: "TO_LIKE_RECEIVED",
			meta: { tournamentId: parsedTournamentId },
		});
		await resolveNotifications({
			userIds: [user.id],
			type: "TO_LIKE_ACCEPTED",
			meta: { tournamentId: parsedTournamentId },
		});
	}

	if (tournament.registrationOpen) {
		return lookingMode({ tournament, user });
	}

	return subsMode({ tournament, user });
}, "tournamentLfg");

async function lookingMode({
	tournament,
	user,
}: {
	tournament: Tournament;
	user: ReturnType<typeof getUser>;
}) {
	const rawGroups =
		await TournamentLFGRepository.findLookingTeamsByTournamentId(
			tournament.ctx.id,
		);

	const groups: LFGGroup[] = rawGroups.map((group) => {
		const members = transformMembers(group.members);

		return {
			id: group.id,
			isPlaceholder: Boolean(group.isPlaceholder),
			teamName: group.isPlaceholder ? null : (group.teamName ?? null),
			teamAvatarUrl: group.isPlaceholder ? null : (group.teamAvatarUrl ?? null),
			note: group.note ?? null,
			members,
			permissions: group.permissions,
		};
	});

	const ownGroup =
		groups.find((g) => g.members.some((m) => m.id === user?.id)) ?? null;

	const otherGroups = groups.filter((g) => g.id !== ownGroup?.id);

	const likes = ownGroup
		? await TournamentLFGRepository.findAllLikesByTeamId(ownGroup.id)
		: { given: [], received: [] };

	const ownTeam = await resolveOwnTeam({
		user,
		tournament,
		ownGroup,
	});

	const cardUserIds = R.unique([
		...groups.flatMap((group) => group.members.map((member) => member.id)),
		...(ownTeam?.members ?? []).map((member) => member.id),
	]);

	return {
		mode: "looking" as const,
		...(await UserCardRepository.findAllByUserIds({
			userIds: cardUserIds,
		})),
		groups: otherGroups,
		ownGroup,
		ownTeam,
		likes,
		matchProfile: ownGroup || ownTeam ? null : await findOwnMatchProfile(user),
		joinQueueIneligibleReason:
			user && !ownGroup && !ownTeam
				? await TeamEligibility.ineligibleReason({
						tournament,
						userId: user.id,
					})
				: null,
	};
}

async function subsMode({
	tournament,
	user,
}: {
	tournament: Tournament;
	user: ReturnType<typeof getUser>;
}) {
	const rawSubGroups = await TournamentLFGRepository.findSubGroups(
		tournament.ctx.id,
	);

	const subs = rawSubGroups.map((group) => {
		const member = group.members[0];
		const weapons = toWeapons(member.weapons);

		const languages = member.languages ?? [];

		return {
			teamId: group.id,
			userId: member.id,
			username: member.username,
			avatar: member.avatar,
			customUrl: member.customUrl,
			vc: member.vc,
			languages,
			plusTier: member.plusTier,
			weapons,
			message: group.message ?? null,
		};
	});

	const hasOwnSubPost = subs.some((sub) => sub.userId === user?.id);

	return {
		mode: "subs" as const,
		...(await UserCardRepository.findAllByUserIds({
			userIds: subs.map((sub) => sub.userId),
		})),
		subs,
		hasOwnSubPost,
		matchProfile: hasOwnSubPost ? null : await findOwnMatchProfile(user),
	};
}

async function resolveOwnTeam({
	user,
	tournament,
	ownGroup,
}: {
	user: ReturnType<typeof getUser>;
	tournament: Tournament;
	ownGroup: LFGGroup | null;
}): Promise<LFGOwnTeam | null> {
	if (!user) return null;
	if (ownGroup) return null;

	const teamLite = tournament.teamMemberOfByUser(user);
	if (!teamLite) return null;

	const teamsFull = await tournamentTeamsFullCached({
		tournamentId: tournament.ctx.id,
		user,
	});
	const team = teamsFull.find((t) => t.id === teamLite.id);
	if (!team) return null;

	const plusTiers = await UserRepository.findPlusTiersByUserIds(
		team.members.map((m) => m.userId),
	);

	const members: LFGGroupMember[] = team.members.map((m) => ({
		id: m.userId,
		username: m.username,
		avatar: m.avatar,
		customUrl: m.customUrl,
		languages: [],
		vc: null,
		role: m.role,
		isStayAsSub: false,
		weapons: null,
		plusTier: plusTiers.get(m.userId) ?? null,
	}));

	return {
		id: team.id,
		isPlaceholder: false,
		teamName: team.name,
		teamAvatarUrl: team.pickupAvatarUrl,
		note: null,
		members,
		usersRole: members.find((m) => m.id === user.id)?.role ?? null,
	};
}

async function findOwnMatchProfile(user: ReturnType<typeof getUser>) {
	if (!user) return null;

	const { vc, languages, weaponPool } =
		await MatchProfileRepository.findSettingsByUserId(user.id);

	return { vc, languages: languages ?? [], weaponPool };
}

type MemberRow = Awaited<
	ReturnType<typeof TournamentLFGRepository.findLookingTeamsByTournamentId>
>[number]["members"][number];

function transformMembers(rawMembers: MemberRow[]): LFGGroupMember[] {
	return rawMembers.map((m) => {
		const languages = m.languages ?? [];

		const weapons = toWeapons(m.weapons);

		return {
			id: m.id,
			username: m.username,
			avatar: m.avatar,
			customUrl: m.customUrl,
			languages,
			vc: m.vc,
			role: m.role,
			isStayAsSub: m.isStayAsSub === 1,
			weapons,
			plusTier: m.plusTier,
		};
	});
}

function toWeapons(weapons: MemberRow["weapons"]) {
	if (weapons.length === 0) return null;

	return weapons.map((weapon) => ({
		weaponSplId: weapon.weaponSplId,
		isFavorite: Boolean(weapon.isFavorite),
		isTenStar: Boolean(weapon.isTenStar),
	}));
}
