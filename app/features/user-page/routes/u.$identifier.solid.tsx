// twin-of: u.$identifier.tsx@f447e71f0784
import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { Main } from "~/components/Main";
import { userArtPage } from "~/features/art/art-urls";
import { useUser } from "~/features/auth/core/user";
import { userSeasonsPage } from "~/features/user-page/user-page-urls";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	avatarUrl,
	userAdminPage,
	userBuildsPage,
	userPage,
	userResultsPage,
	userVodsPage,
} from "~/utils/urls";
import type { UserPageNavItem } from "../components/UserPageIconNav";
import type {
	loader,
	UserPageLoaderData,
} from "../loaders/u.$identifier.server";
import { UserPageNavItemsContext } from "../user-page-hooks";

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	return metaTags({
		title: args.loaderData.user.username,
		description: `${args.loaderData.user.username}'s profile on sendou.ink including builds, tournament results, art and more.`,
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["user", "badges", "game-badges"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as UserPageLoaderData | undefined;

		if (!data) return [];

		const imgPath = data.user.avatar ? avatarUrl(data.user.avatar, "sm") : null;

		if (!imgPath) {
			return {
				text: data.user.username,
				href: userPage(data.user),
				type: "TEXT",
			};
		}

		return {
			imgPath,
			href: userPage(data.user),
			type: "IMAGE",
			text: data.user.username,
			identiconInput: String(data.user.id),
		};
	},
};

const WIDE_LAYOUT_SUB_PAGES = ["results", "edit-widgets", "seasons"];

export default function UserPageLayout(props: { children?: JSX.Element }) {
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const isStaff = useHasRole("STAFF");
	const location = useLocation();
	const { t } = useTranslation(["common", "user"]);

	const navItems = (): UserPageNavItem[] => {
		const isOwnPage = data.user.id === user()?.id;
		const allResultsCount =
			data.user.calendarEventResultsCount + data.user.tournamentResultsCount;

		return [
			{
				to: userSeasonsPage({ user: data.user }),
				iconName: "sendouq",
				label: t("user:seasons"),
				isVisible: true,
				testId: "user-seasons-tab",
			},
			{
				to: userResultsPage(data.user),
				iconName: "medal",
				label: t("common:results"),
				count: allResultsCount,
				isVisible: allResultsCount > 0,
				testId: "user-results-tab",
			},
			{
				to: userBuildsPage(data.user),
				iconName: "builds",
				label: t("common:pages.builds"),
				count: data.user.buildsCount,
				isVisible: data.user.buildsCount > 0 || isOwnPage,
				testId: "user-builds-tab",
			},
			{
				to: userVodsPage(data.user),
				iconName: "vods",
				label: t("common:pages.vods"),
				count: data.user.vodsCount,
				isVisible: data.user.vodsCount > 0 || isOwnPage,
				testId: "user-vods-tab",
			},
			{
				to: userArtPage(data.user),
				iconName: "art",
				label: t("common:pages.art"),
				count: data.user.artCount,
				isVisible: data.user.artCount > 0 || isOwnPage,
				testId: "user-art-tab",
				end: false,
			},
			{
				to: userAdminPage(data.user),
				iconName: "admin",
				label: "Admin",
				isVisible: isStaff(),
				testId: "user-admin-tab",
			},
		];
	};

	return (
		<Main
			bigger={
				WIDE_LAYOUT_SUB_PAGES.some((subPage) =>
					location.pathname.includes(subPage),
				) || location.pathname.endsWith("/builds")
			}
		>
			<UserPageNavItemsContext value={navItems}>
				{props.children}
			</UserPageNavItemsContext>
		</Main>
	);
}
