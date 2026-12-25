import { type RouteProps, useLocation } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { avatarUrl, userPage } from "~/utils/urls";
import * as queries from "../api/user-page-queries";
import {
	UserPageLayoutContext,
	UserPageNavItemsContext,
} from "../user-page-hooks";
import { userPageRedirectMiddleware } from "../user-page-middleware.server";
import { userPageNavItems } from "../user-page-nav";
import { userPageRedirectPath } from "../user-page-urls";

export const middleware = [userPageRedirectMiddleware];

export const route = defineFileRoute("/u/:identifier", {
	preload: ({ params }) => {
		void queries.userPageLayout(params.identifier);
	},
	info: {
		customTheme: (params) =>
			queries
				.userPageLayout(params.identifier)
				.then((data) => data.customTheme),
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["user", "badges"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing user), the breadcrumb just leaves it out
		const data = await queries
			.userPageLayout(match.params.identifier as string)
			.catch(() => null);
		if (!data) return;

		const imgPath = data.user.avatar ? avatarUrl(data.user.avatar, "sm") : null;

		if (!imgPath) {
			return {
				text: data.user.username,
				href: userPage(data.user),
				type: "TEXT" as const,
			};
		}

		return {
			imgPath,
			href: userPage(data.user),
			type: "IMAGE" as const,
			text: data.user.username,
			identiconInput: String(data.user.id),
		};
	},
};

const WIDE_LAYOUT_SUB_PAGES = ["results", "edit-widgets", "seasons"];

export default function UserPageLayout(props: RouteProps<"/u/:identifier">) {
	const data = createMemo(() =>
		queries.userPageLayout(props.params.identifier),
	);
	const user = useUser();
	const isStaff = useHasRole("STAFF");
	const location = useLocation();
	const { t } = useTranslation(["common"]);

	// read only when the URL isn't the user's preferred one, the query throwing the redirect to it
	const redirect = createMemo(() =>
		userPageRedirectPath(location, data().user)
			? queries.userPageRedirect(
					props.params.identifier,
					`${location.pathname}${location.search}`,
				)
			: null,
	);

	useMetaTags(() => ({
		title: data().user.username,
		description: `${data().user.username}'s profile on sendou.ink including builds, tournament results, art and more.`,
	}));

	const navItems = () => {
		const allResultsCount =
			data().user.calendarEventResultsCount +
			data().user.tournamentResultsCount;

		return userPageNavItems({
			user: data().user,
			t,
			isOwnPage: data().user.id === user()?.id,
			isStaff: isStaff(),
			hasResults: allResultsCount > 0,
			counts: {
				results: allResultsCount,
				builds: data().user.buildsCount,
				vods: data().user.vodsCount,
				art: data().user.artCount,
			},
		});
	};

	return (
		<Main
			bigger={
				WIDE_LAYOUT_SUB_PAGES.some((subPage) =>
					location.pathname.includes(subPage),
				) || location.pathname.endsWith("/builds")
			}
		>
			<UserPageLayoutContext value={data}>
				<UserPageNavItemsContext value={navItems}>
					{redirect() === null ? props.children : null}
				</UserPageNavItemsContext>
			</UserPageLayoutContext>
		</Main>
	);
}
