import type { NotNull } from "kysely";
import * as v from "valibot";
import { db } from "~/db/sql";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import { userSkills as _userSkills } from "~/features/mmr/tiered.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import {
	jsonArrayFrom,
	peakXpOverallSql,
	userAvatar,
	userByIdentifierQuery,
} from "~/utils/kysely.server";
import {
	avatarUrl,
	badgeUrl,
	SENDOU_INK_BASE_URL,
	userPage,
} from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetUserResponse } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	identifier: v.string(),
});

export const GET = async ({ params }: HandlerArgs) => {
	const t = await getFixedTForLanguage("en", ["weapons"]);
	const { identifier } = parseParams({ params, schema: paramsSchema });

	const user = notFoundIfNullish(
		await db
			.selectFrom("User")
			.leftJoin("PlusTier", "PlusTier.userId", "User.id")
			.leftJoin("SplatoonPlayer", "SplatoonPlayer.userId", "User.id")
			.select(({ eb }) => [
				"User.id",
				"User.country",
				"User.defaultName",
				"User.twitch",
				"User.youtubeId",
				"User.bsky",
				"User.customUrl",
				"User.discordId",
				userAvatar(eb).as("avatar"),
				"User.inGameName",
				"User.pronouns",
				"PlusTier.tier",
				jsonArrayFrom(
					eb
						.selectFrom("UserWeaponPool")
						.select(["UserWeaponPool.isFavorite", "UserWeaponPool.weaponSplId"])
						.whereRef("UserWeaponPool.userId", "=", "User.id")
						.orderBy("UserWeaponPool.sortOrder", "asc"),
				).as("weapons"),
				peakXpOverallSql().as("peakXp"),
				jsonArrayFrom(
					eb
						.selectFrom("TeamMemberWithSecondary")
						.innerJoin("Team", "Team.id", "TeamMemberWithSecondary.teamId")
						.select(["Team.id", "TeamMemberWithSecondary.role"])
						.whereRef("TeamMemberWithSecondary.userId", "=", "User.id")
						.orderBy("TeamMemberWithSecondary.isMainTeam", "desc")
						.orderBy("TeamMemberWithSecondary.createdAt", "asc"),
				).as("teams"),
			])
			.where("User.id", "=", userByIdentifierQuery(identifier))
			.where("User.isPlaceholder", "=", 0)
			.$narrowType<{ discordId: NotNull }>()
			.executeTakeFirst(),
	);

	const badges = await BadgeRepository.findByOwnerUserId(user.id, []);

	const season = Seasons.currentOrPrevious(new Date())!.nth;

	const { isAccurateTiers, userSkills } = await _userSkills(season);
	const skill =
		isAccurateTiers && userSkills[user.id] && !userSkills[user.id].approximate
			? userSkills[user.id]
			: null;

	const result: GetUserResponse = {
		id: user.id,
		name: user.defaultName,
		discordId: user.discordId,
		avatarUrl: user.avatar ? avatarUrl(user.avatar, "lg") : null,
		url: `${SENDOU_INK_BASE_URL}${userPage(user)}`,
		country: user.country,
		inGameName: user.inGameName,
		pronouns: user.pronouns,
		plusServerTier: user.tier as GetUserResponse["plusServerTier"],
		socials: {
			twitch: user.twitch,
			youtube: user.youtubeId,
			bsky: user.bsky,
			twitter: null, // deprecated field
		},
		currentRank: skill?.tier
			? {
					season,
					tier: skill.tier,
				}
			: null,
		peakXp: user.peakXp,
		weaponPool: user.weapons.map((weapon) => ({
			id: weapon.weaponSplId,
			name: t(`weapons:MAIN_${weapon.weaponSplId}`),
			isFiveStar: Boolean(weapon.isFavorite),
		})),
		badges: badges.map((badge) => ({
			name: badge.displayName,
			count: badge.count,
			gifUrl: badgeUrl({ code: badge.code, extension: "gif" }),
			imageUrl: badgeUrl({ code: badge.code }),
		})),
		teams: user.teams.map((team) => ({
			id: team.id,
			role: team.role,
		})),
	};

	return Response.json(result);
};
