import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import type { getUser } from "~/features/auth/core/user.server";
import * as FriendRepository from "~/features/friends/FriendRepository.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import type { TierName } from "~/features/mmr/mmr-constants";
import { compareTwoTiers } from "~/features/mmr/mmr-utils";
import { userSkills } from "~/features/mmr/tiered.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { LUTI_DIVS } from "~/features/scrims/scrims-constants";
import type { LutiDiv } from "~/features/scrims/scrims-types";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { UserCardsById } from "~/features/user-card/user-card-types";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import type { SerializeFrom } from "~/utils/remix";
import { notFound } from "~/utils/remix.server";
import type {
	LFGGroup,
	LFGGroupMember,
	LFGOwnTeam,
} from "../components/LFGGroupCard";
import type { PlayerFilterStats } from "../core/TournamentLFGFilters";
import * as TournamentLFGRepository from "../TournamentLFGRepository.server";

export type SubEntry = Extract<
	LookingLoaderData,
	{ mode: "subs" }
>["subs"][number];

export type LookingLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { tournament, tournamentId, user } = await tournamentFromParams(
		params,
		{ for: "view" },
	);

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
			meta: { tournamentId },
		});
		await resolveNotifications({
			userIds: [user.id],
			type: "TO_LIKE_ACCEPTED",
			meta: { tournamentId },
		});
	}

	if (tournament.registrationOpen) {
		return lookingMode({ tournament, user });
	}

	return subsMode({ tournament, user });
};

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

	const { userCards } = await UserCardRepository.findAllByUserIds({
		userIds: cardUserIds,
	});

	return {
		mode: "looking" as const,
		userCards,
		friendIds: user ? await FriendRepository.findFriendIds(user.id) : [],
		filterStats: await filterStatsByUserId({
			players: groups.flatMap((group) => group.members),
			userCards,
		}),
		groups: otherGroups,
		ownGroup,
		ownTeam,
		likes,
		matchProfile: ownGroup || ownTeam ? null : await findOwnMatchProfile(user),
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

	const { userCards } = await UserCardRepository.findAllByUserIds({
		userIds: subs.map((sub) => sub.userId),
	});

	return {
		mode: "subs" as const,
		userCards,
		friendIds: user ? await FriendRepository.findFriendIds(user.id) : [],
		filterStats: await filterStatsByUserId({
			players: subs.map((sub) => ({ ...sub, id: sub.userId })),
			userCards,
		}),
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

/** What the page's filters are matched against, see `TournamentLFGFilters`. */
async function filterStatsByUserId({
	players,
	userCards,
}: {
	players: Array<{
		id: number;
		plusTier: number | null;
		weapons: Array<{ weaponSplId: MainWeaponId }> | null;
	}>;
	userCards: UserCardsById;
}): Promise<Partial<Record<number, PlayerFilterStats>>> {
	const userIds = players.map((player) => player.id);
	const profileWeaponIds =
		await UserRepository.findProfileWeaponIdsByUserIds(userIds);

	const currentSeason = Seasons.currentOrPrevious()?.nth;
	const tiersBySeason = new Map<number, Map<number, TierName>>();
	for (const season of Seasons.allStarted()) {
		const { userSkills: skills } = await userSkills(season);
		const tiers = new Map<number, TierName>();
		for (const userId of userIds) {
			const skill = skills[userId];
			if (skill && !skill.approximate) tiers.set(userId, skill.tier.name);
		}
		tiersBySeason.set(season, tiers);
	}

	const stats: Partial<Record<number, PlayerFilterStats>> = {};
	for (const player of players) {
		const seasonTiers = [...tiersBySeason.values()].flatMap((tiers) => {
			const tier = tiers.get(player.id);
			return tier ? [tier] : [];
		});

		stats[player.id] = {
			plusTier: player.plusTier,
			// read from the card so a div its owner hid stays hidden
			div: cardDiv(userCards, player.id),
			currentTier:
				currentSeason !== undefined
					? (tiersBySeason.get(currentSeason)?.get(player.id) ?? null)
					: null,
			peakTier:
				seasonTiers.toSorted((a, b) => compareTwoTiers(a, b))[0] ?? null,
			weaponIds: R.unique([
				...(player.weapons ?? []).map((weapon) => weapon.weaponSplId),
				...(profileWeaponIds.get(player.id) ?? []),
			]),
		};
	}

	return stats;
}

function cardDiv(userCards: UserCardsById, userId: number): LutiDiv | null {
	const divStat = userCards[userId]?.stats.find((stat) => stat.type === "DIV");
	if (divStat?.type !== "DIV") return null;

	return (LUTI_DIVS as readonly string[]).includes(divStat.value)
		? (divStat.value as LutiDiv)
		: null;
}
