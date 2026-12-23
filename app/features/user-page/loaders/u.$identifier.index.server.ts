import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { LoadedWidget } from "~/features/user-page/core/widgets/types";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { userPageUserId } from "~/features/user-page/user-page-context.server";
import { getServerTFunction } from "~/modules/i18n/i18next.server";
import type { GameBadgeId } from "~/modules/in-game-lists/game-badge-ids";

export const loader = async () => {
	const userId = userPageUserId();

	const userCards = await UserCardRepository.findAllByUserIds({
		userIds: [userId],
	});
	const widgets = await UserRepository.findWidgetsByUserId(userId);

	return {
		widgets,
		gameBadgeNames: shownGameBadgeNames(widgets),
		...userCards,
	};
};

/** Names of the in-game badges the widgets show by id, translated here so the page does not wait for the names of every badge. */
function shownGameBadgeNames(widgets: LoadedWidget[]): Record<string, string> {
	const t = getServerTFunction(["game-badges"]);

	return Object.fromEntries(
		widgets
			.flatMap((widget) =>
				widget.id === "game-badges" || widget.id === "game-badges-small"
					? widget.data
					: [],
			)
			.map((id) => [id, t(`game-badges:${id as GameBadgeId}`)]),
	);
}
