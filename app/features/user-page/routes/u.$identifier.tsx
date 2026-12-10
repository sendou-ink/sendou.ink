import { useTranslation } from "react-i18next";
import type { MetaFunction } from "react-router";
import { Outlet, useLoaderData, useLocation } from "react-router";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { userPageMiddleware } from "~/features/user-page/user-page-middleware.server";
import { useHasRole } from "~/modules/permissions/hooks";
import * as SearchParams from "~/modules/search-params/search-params";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { avatarUrl, userPage } from "~/utils/urls";
import {
	loader,
	type UserPageLoaderData,
} from "../loaders/u.$identifier.server";
import { userPageNavItems } from "../user-page-nav";
import type { Route } from "./+types/u.$identifier";

export { loader };

export const middleware: Route.MiddlewareFunction[] = [userPageMiddleware];

export const shouldRevalidate = SearchParams.skipSearchOnlyRevalidation;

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

export default function UserPageLayout() {
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const isStaff = useHasRole("STAFF");
	const location = useLocation();
	const { t } = useTranslation(["common"]);

	const isOwnPage = data.user.id === user?.id;

	const allResultsCount =
		data.user.calendarEventResultsCount + data.user.tournamentResultsCount;

	const navItems = userPageNavItems({
		user: data.user,
		t,
		isOwnPage,
		isStaff,
		hasResults: allResultsCount > 0,
		counts: {
			results: allResultsCount,
			builds: data.user.buildsCount,
			vods: data.user.vodsCount,
			art: data.user.artCount,
		},
	});

	return (
		<Main
			bigger={
				WIDE_LAYOUT_SUB_PAGES.some((subPage) =>
					location.pathname.includes(subPage),
				) || location.pathname.endsWith("/builds")
			}
		>
			<Outlet context={{ navItems }} />
		</Main>
	);
}
