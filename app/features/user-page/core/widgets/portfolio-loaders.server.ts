import * as ArtRepository from "~/features/art/ArtRepository.server";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import * as FriendRepository from "~/features/friends/FriendRepository.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as LFGRepository from "~/features/lfg/LFGRepository.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as LiveStreamRepository from "~/features/live-streams/LiveStreamRepository.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { BANNED_MAPS } from "~/features/match-profile/banned-maps";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import type { TierName } from "~/features/mmr/mmr-constants";
import { ordinalToSp } from "~/features/mmr/mmr-utils";
import { userSkills as _userSkills } from "~/features/mmr/tiered.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as VodRepository from "~/features/vods/VodRepository.server";
import { modesShort } from "~/modules/in-game-lists/modes";
import { weaponCategories } from "~/modules/in-game-lists/weapon-ids";
import { toDBBoolean } from "~/utils/sql";
import type { ExtractWidgetSettings } from "./types";
import { cachedUserSQLeaderboardTopData } from "./utils.server";

export const WIDGET_LOADERS = {
	"trophies-owned": async (
		userId: number,
		settings: ExtractWidgetSettings<"trophies-owned">,
	) => {
		return TrophyRepository.findByOwnerUserId(userId, settings);
	},
	"trophies-authored": async (
		userId: number,
		settings: ExtractWidgetSettings<"trophies-authored">,
	) => {
		return TrophyRepository.findByCreatorUserId(
			userId,
			settings.favoriteTrophyIds,
		);
	},
	"badges-owned": async (
		userId: number,
		settings: ExtractWidgetSettings<"badges-owned">,
	) => {
		return BadgeRepository.findByOwnerUserId(userId, settings.favoriteBadgeIds);
	},
	"badges-authored": async (userId: number) => {
		return BadgeRepository.findByAuthorUserId(userId);
	},
	"badges-managed": async (userId: number) => {
		return BadgeRepository.findByManagersList([userId]);
	},
	teams: async (userId: number) => {
		return TeamRepository.findAllByMemberUserId(userId);
	},
	organizations: async (userId: number) => {
		return TournamentOrganizationRepository.findByUserId(userId);
	},
	"peak-sp": async (userId: number) => {
		const seasonsParticipatedIn =
			await LeaderboardRepository.findSeasonsParticipatedInByUserId(userId);

		if (seasonsParticipatedIn.length === 0) {
			return null;
		}

		let peakData: {
			peakSp: number;
			tierName: TierName;
			isPlus: boolean;
			season: number;
		} | null = null;
		let maxOrdinal = Number.NEGATIVE_INFINITY;

		for (const season of seasonsParticipatedIn) {
			const { userSkills } = await _userSkills(season);
			const skillData = userSkills[userId];

			if (!skillData || skillData.approximate) {
				continue;
			}

			if (skillData.ordinal > maxOrdinal) {
				maxOrdinal = skillData.ordinal;
				peakData = {
					peakSp: ordinalToSp(skillData.ordinal),
					tierName: skillData.tier.name,
					isPlus: skillData.tier.isPlus,
					season,
				};
			}
		}

		return peakData;
	},
	"top-10-seasons": async (userId: number) => {
		const cache = await cachedUserSQLeaderboardTopData();
		const userData = cache.get(userId);

		if (!userData || userData.TOP_10.times === 0) {
			return null;
		}

		return userData.TOP_10;
	},
	"top-100-seasons": async (userId: number) => {
		const cache = await cachedUserSQLeaderboardTopData();
		const userData = cache.get(userId);

		if (!userData || userData.TOP_100.times === 0) {
			return null;
		}

		return userData.TOP_100;
	},
	"peak-xp": async (userId: number) => {
		const placements = await XRankPlacementRepository.findPlacementsByUserId(
			userId,
			{
				limit: 1,
			},
		);

		if (!placements || placements.length === 0) {
			return null;
		}

		const peakPlacement = placements[0];
		const leaderboardEntry =
			// optimize, only check leaderboard if peak placement is high enough
			peakPlacement.power >= 3318.9
				? (await LeaderboardRepository.findAllXPLeaderboard()).find(
						(entry) => entry.id === userId,
					)
				: null;

		return {
			peakXp: peakPlacement.power,
			division: peakPlacement.region === "WEST" ? "Tentatek" : "Takoroka",
			topRating: leaderboardEntry?.placementRank ?? null,
		};
	},
	"peak-xp-weapon": async (
		userId: number,
		settings: ExtractWidgetSettings<"peak-xp-weapon">,
	) => {
		const placements = await XRankPlacementRepository.findPlacementsByUserId(
			userId,
			{
				weaponId: settings.weaponSplId,
				limit: 1,
			},
		);

		if (!placements || placements.length === 0) {
			return null;
		}

		const peakPlacement = placements[0];

		const leaderboard = await LeaderboardRepository.findWeaponXPLeaderboard(
			settings.weaponSplId,
		);
		const leaderboardPosition = leaderboard.findIndex(
			(entry) => entry.id === userId,
		);

		return {
			peakXp: peakPlacement.power,
			weaponSplId: settings.weaponSplId,
			leaderboardPosition:
				leaderboardPosition === -1 ? null : leaderboardPosition + 1,
		};
	},
	"highlighted-results": async (userId: number) => {
		const hasHighlightedResults =
			await UserRepository.hasHighlightedResultsByUserId(userId);

		const results = await UserRepository.findResultsByUserId(userId, {
			showHighlightsOnly: hasHighlightedResults,
			limit: 3,
		});

		return results;
	},
	"placement-results": async (
		userId: number,
		settings: ExtractWidgetSettings<"placement-results">,
	) => {
		return placementCounts(
			await UserRepository.findResultPlacementsByUserId(userId),
			settings,
		);
	},
	"lobby-results": async (
		userId: number,
		settings: ExtractWidgetSettings<"lobby-results">,
	) => {
		return placementCounts(
			await LobbyRepository.findResultPlacementsByUserId(userId),
			settings,
		);
	},
	"patron-since": async (userId: number) => {
		return UserRepository.findPatronStartedAtByUserId(userId);
	},
	"join-date": async (userId: number) => {
		return UserRepository.findJoinOrderByUserId(userId);
	},
	videos: async (userId: number) => {
		return VodRepository.findByUserId(userId, 3);
	},
	"lfg-posts": async (userId: number) => {
		return LFGRepository.findByAuthorUserId(userId);
	},
	"top-500-weapons": async (userId: number) => {
		const placements =
			await XRankPlacementRepository.findPlacementsByUserId(userId);

		if (!placements || placements.length === 0) {
			return null;
		}

		const uniqueWeaponIds = [...new Set(placements.map((p) => p.weaponSplId))];

		return uniqueWeaponIds.sort((a, b) => a - b);
	},
	"top-500-weapons-shooters": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "SHOOTERS");
	},
	"top-500-weapons-blasters": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "BLASTERS");
	},
	"top-500-weapons-rollers": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "ROLLERS");
	},
	"top-500-weapons-brushes": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "BRUSHES");
	},
	"top-500-weapons-chargers": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "CHARGERS");
	},
	"top-500-weapons-sloshers": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "SLOSHERS");
	},
	"top-500-weapons-splatlings": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "SPLATLINGS");
	},
	"top-500-weapons-dualies": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "DUALIES");
	},
	"top-500-weapons-brellas": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "BRELLAS");
	},
	"top-500-weapons-stringers": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "STRINGERS");
	},
	"top-500-weapons-splatanas": async (userId: number) => {
		return getTop500WeaponsByCategory(userId, "SPLATANAS");
	},
	"x-rank-peaks": async (
		userId: number,
		settings: ExtractWidgetSettings<"x-rank-peaks">,
	) => {
		return XRankPlacementRepository.findPeaksByUserId(
			userId,
			settings.division,
		);
	},
	builds: async (userId: number) => {
		const builds = await BuildRepository.findAllByUserId(userId, {
			showPrivate: false,
			limit: 3,
		});

		return builds;
	},
	art: async (userId: number, settings: ExtractWidgetSettings<"art">) => {
		const includeAuthored =
			settings.source === "ALL" || settings.source === "MADE-BY";
		const includeTagged =
			settings.source === "ALL" || settings.source === "MADE-OF";

		const arts = await ArtRepository.findArtsByUserId(userId, {
			includeAuthored,
			includeTagged,
		});

		return arts.slice(0, 3);
	},
	commissions: async (userId: number) => {
		return UserRepository.findCommissionsByUserId(userId);
	},
	"weapon-pool": async (
		userId: number,
		settings: ExtractWidgetSettings<"weapon-pool">,
	) => {
		if (settings.weaponPool.length === 0) {
			return MatchProfileRepository.findWeaponPoolByUserId(userId);
		}

		const tenStarWeaponSplIds =
			await XRankPlacementRepository.findTenStarWeaponSplIdsByUserId(userId);

		return settings.weaponPool.map((weapon) => ({
			weaponSplId: weapon.id,
			isFavorite: toDBBoolean(weapon.isFavorite),
			isTenStar: toDBBoolean(tenStarWeaponSplIds.includes(weapon.id)),
		}));
	},
	"custom-kits": async (
		_userId: number,
		settings: ExtractWidgetSettings<"custom-kits">,
	) => {
		return settings.kits;
	},
	"social-links": async (userId: number) => {
		return UserRepository.findSocialLinksByUserId(userId);
	},
	links: async (_userId: number, settings: ExtractWidgetSettings<"links">) => {
		return settings.links;
	},
	"game-badges": async (
		_userId: number,
		settings: ExtractWidgetSettings<"game-badges">,
	) => {
		return settings.badgeIds;
	},
	"game-badges-small": async (
		_userId: number,
		settings: ExtractWidgetSettings<"game-badges-small">,
	) => {
		return settings.badgeIds;
	},
	friends: async (userId: number) => {
		return FriendRepository.findFriendsByUserId(userId);
	},
	"luti-div": async (userId: number) => {
		return UserRepository.findDivByUserId(userId);
	},
	"map-mode-preferences": async (userId: number) => {
		const preferences =
			await MatchProfileRepository.findMapModePreferencesByUserId(userId);
		if (!preferences) return [];

		return modesShort.flatMap((mode) => {
			const preference = preferences.modes.find(
				(m) => m.mode === mode,
			)?.preference;
			if (preference === "AVOID") return [];

			const stages = (
				preferences.pool.find((p) => p.mode === mode)?.stages ?? []
			).filter((stageId) => !BANNED_MAPS[mode].includes(stageId));
			if (stages.length === 0) return [];

			return { mode, stages };
		});
	},
	"live-stream": async (userId: number) => {
		const streams = await LiveStreamRepository.findByUserId(userId);

		return (
			LiveStream.groupByStreamer(
				streams.map((stream) => ({ ...stream, userId })),
			).at(0) ?? null
		);
	},
};

const COUNTED_PLACEMENTS = [1, 2, 3];

function placementCounts(
	results: Array<{ placement: number }>,
	settings: { showTotal: boolean },
) {
	if (results.length === 0) return null;

	return {
		total: settings.showTotal ? results.length : null,
		placements: COUNTED_PLACEMENTS.map((placement) => ({
			placement,
			count: results.filter((result) => result.placement === placement).length,
		})),
	};
}

async function getTop500WeaponsByCategory(
	userId: number,
	categoryName?: string,
) {
	const placements =
		await XRankPlacementRepository.findPlacementsByUserId(userId);

	if (!placements || placements.length === 0) {
		return null;
	}

	const allWeaponIds = placements.map((p) => p.weaponSplId);
	const uniqueWeaponIds = [...new Set(allWeaponIds)];

	const category = weaponCategories.find((c) => c.name === categoryName);
	if (!category) {
		return null;
	}

	const categoryWeaponIds = uniqueWeaponIds.filter((id) =>
		(category.weaponIds as readonly number[]).includes(id),
	);

	if (categoryWeaponIds.length === 0) {
		return null;
	}

	return {
		weaponIds: categoryWeaponIds.sort((a, b) => a - b),
		total: category.weaponIds.length,
	};
}
