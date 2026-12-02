import { requireUser } from "~/features/auth/core/user.server";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";

export const loader = async () => {
	const user = requireUser();

	const currentWidgets = await UserRepository.findStoredWidgetsByUserId(
		user.id,
	);

	const badgesOwnedWidget = currentWidgets.find((w) => w.id === "badges-owned");
	const ownedBadges = await BadgeRepository.findByOwnerUserId(
		user.id,
		badgesOwnedWidget?.settings.favoriteBadgeIds ?? [],
	);

	const ownedTrophies = (
		await TrophyRepository.findByOwnerUserIdIncludingHidden(user.id)
	).map((trophy) => ({
		id: trophy.id,
		name: trophy.name,
		model: trophy.model,
		tier: trophy.tier,
		code: trophy.code,
	}));

	const authoredTrophies = (
		await TrophyRepository.findByCreatorUserId(user.id)
	).map((trophy) => ({
		id: trophy.id,
		name: trophy.name,
		model: trophy.model,
		tier: trophy.tier,
		code: trophy.code,
	}));

	return { currentWidgets, ownedBadges, ownedTrophies, authoredTrophies };
};
