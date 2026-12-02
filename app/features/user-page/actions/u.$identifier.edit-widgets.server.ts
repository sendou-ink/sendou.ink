import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import type { StoredWidget } from "~/features/user-page/core/widgets/types";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { isSupporter } from "~/modules/permissions/utils";
import { userPage } from "~/utils/urls";
import { widgetsEditSchema } from "../user-page-schemas";

export const action = defineAction(
	{ body: async () => widgetsEditSchema(isSupporter(requireUser())) },
	async ({ body }) => {
		const user = requireUser();

		const widgets = (body.widgets as StoredWidget[]).map((widget) => {
			if (widget.id === "trophies-owned") {
				return withAllowedFavoriteTrophies(widget, isSupporter(user));
			}
			if (widget.id === "trophies-authored" && !isSupporter(user)) {
				return { ...widget, settings: { favoriteTrophyIds: [] } };
			}

			return widget;
		});

		await UserRepository.upsertWidgets(user.id, widgets);

		return redirect(userPage(user));
	},
);

/** Favorite trophies are a supporter perk, and a hidden trophy can't be a favorite. */
function withAllowedFavoriteTrophies(
	widget: Extract<StoredWidget, { id: "trophies-owned" }>,
	userIsSupporter: boolean,
): StoredWidget {
	const hiddenTrophyIds = new Set(widget.settings.hiddenTrophyIds);

	return {
		...widget,
		settings: {
			...widget.settings,
			favoriteTrophyIds: userIsSupporter
				? widget.settings.favoriteTrophyIds.filter(
						(trophyId) => !hiddenTrophyIds.has(trophyId),
					)
				: [],
		},
	};
}
