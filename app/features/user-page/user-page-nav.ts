import type { TFunction } from "i18next";
import { userArtPage } from "~/features/art/art-urls";
import {
	type UserLinkArgs,
	userAdminPage,
	userBuildsPage,
	userResultsPage,
	userVodsPage,
} from "~/utils/urls";
import type { UserPageNavItem } from "./components/UserPageIconNav";
import { userSeasonsPage } from "./user-page-urls";

interface UserPageNavCounts {
	results: number;
	builds: number;
	vods: number;
	art: number;
}

/**
 * The sub pages of a user's page, as their icon nav lists them. Builds, VoDs and Art show for the
 * user themselves even when empty, the rest of them only with something in them. Without `counts`
 * (the user's own quick links) only `hasResults` decides what shows.
 */
export function userPageNavItems({
	user,
	t,
	isOwnPage,
	isStaff,
	hasResults,
	counts,
}: {
	user: UserLinkArgs;
	t: TFunction<["common"]>;
	isOwnPage: boolean;
	isStaff: boolean;
	hasResults: boolean;
	counts?: UserPageNavCounts;
}): UserPageNavItem[] {
	return [
		{
			to: userSeasonsPage({ user }),
			iconName: "sendouq",
			label: t("common:pages.seasons"),
			isVisible: true,
			testId: "user-seasons-tab",
		},
		{
			to: userResultsPage(user),
			iconName: "medal",
			label: t("common:results"),
			count: counts?.results,
			isVisible: hasResults,
			testId: "user-results-tab",
		},
		{
			to: userBuildsPage(user),
			iconName: "builds",
			label: t("common:pages.builds"),
			count: counts?.builds,
			isVisible: isOwnPage || (counts?.builds ?? 0) > 0,
			testId: "user-builds-tab",
		},
		{
			to: userVodsPage(user),
			iconName: "vods",
			label: t("common:pages.vods"),
			count: counts?.vods,
			isVisible: isOwnPage || (counts?.vods ?? 0) > 0,
			testId: "user-vods-tab",
		},
		{
			to: userArtPage(user),
			iconName: "art",
			label: t("common:pages.art"),
			count: counts?.art,
			isVisible: isOwnPage || (counts?.art ?? 0) > 0,
			testId: "user-art-tab",
			end: false,
		},
		{
			to: userAdminPage(user),
			iconName: "admin",
			label: t("common:pages.admin"),
			isVisible: isStaff,
			testId: "user-admin-tab",
		},
	];
}
