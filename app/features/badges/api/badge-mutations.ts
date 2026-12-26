"use server";

import { redirect } from "@solidjs/web";
import * as R from "remeda";
import { notify } from "~/features/notifications/core/notify.server";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import { defineMutation } from "~/form/mutation.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { badgePage } from "~/utils/urls";
import * as BadgeRepository from "../BadgeRepository.server";
import {
	editBadgeManagersSchema,
	editBadgeOwnersSchema,
} from "../badges-schemas";
import * as BadgeOwners from "../core/BadgeOwners";
import * as queries from "./badge-queries";

const BADGE_KEYS = [
	queries.badges.key,
	queries.badgeDetails.key,
	userPageQueries.userWidgets.key,
];

/** Replaces the badge's managers, by staff, and goes to the badge's page. */
export const replaceManagers = defineMutation(
	editBadgeManagersSchema,
	async ({ badgeId, managerIds }) => {
		const badge = notFoundIfNullish(await BadgeRepository.findById(badgeId));

		requireRole("STAFF");

		await BadgeRepository.replaceManagers({ badgeId, managerIds });

		notify({
			userIds: managerIds.filter(
				(newManagerId) =>
					!badge.managers.some(
						(oldManager) => oldManager.userId === newManagerId,
					),
			),
			notification: {
				type: "BADGE_MANAGER_ADDED",
				meta: {
					badgeId,
					badgeName: badge.displayName,
				},
			},
		});

		return redirect(badgePage(badgeId), { revalidate: BADGE_KEYS });
	},
);

/** Replaces the badge's owners, by one of its managers, and goes to the badge's page. */
export const replaceOwners = defineMutation(
	editBadgeOwnersSchema,
	async ({ badgeId, ownerIds }) => {
		const badge = notFoundIfNullish(await BadgeRepository.findById(badgeId));

		requirePermission(badge, "MANAGE");

		await BadgeRepository.replaceOwners({ badgeId, ownerIds });

		notify({
			userIds: R.difference(ownerIds, BadgeOwners.toOwnerIds(badge.owners)),
			notification: {
				type: "BADGE_ADDED",
				meta: {
					badgeName: badge.displayName,
					badgeId,
				},
			},
		});

		return redirect(badgePage(badgeId), { revalidate: BADGE_KEYS });
	},
);
