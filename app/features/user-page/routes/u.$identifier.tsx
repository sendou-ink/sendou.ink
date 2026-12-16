import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { avatarUrl, userPage } from "~/utils/urls";
import type {
	loader,
	UserPageLoaderData,
} from "../loaders/u.$identifier.server";
import { UserPageNavItemsContext } from "../user-page-hooks";
import { userPageNavItems } from "../user-page-nav";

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
	const { t } = useTranslation(["common"]);

	const navItems = () => {
		const allResultsCount =
			data.user.calendarEventResultsCount + data.user.tournamentResultsCount;

		return userPageNavItems({
			user: data.user,
			t,
			isOwnPage: data.user.id === user()?.id,
			isStaff: isStaff(),
			hasResults: allResultsCount > 0,
			counts: {
				results: allResultsCount,
				builds: data.user.buildsCount,
				vods: data.user.vodsCount,
				art: data.user.artCount,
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
			<UserPageNavItemsContext value={navItems}>
				{props.children}
			</UserPageNavItemsContext>
		</Main>
	);
}
