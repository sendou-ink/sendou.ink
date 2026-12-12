// twin-of: xsearch.player.$id.tsx@a11f36309425

import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Unlink } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import {
	topSearchPage,
	topSearchPlayerPage,
} from "~/features/top-search/top-search-urls";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, userPage } from "~/utils/urls";
import { HowToLinkPopover } from "../components/HowToLinkPopover";
import { PlayerPlacementsTable } from "../components/Placements";
import type { loader } from "../loaders/xsearch.player.$id.server";

export const handle: SendouRouteHandle = {
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		const firstName = data.placements[0].name;

		return [
			{
				imgPath: navIconUrl("xsearch"),
				href: topSearchPage(),
				type: "IMAGE",
			},
			{
				text: firstName,
				type: "TEXT",
				href: topSearchPlayerPage(data.placements[0].playerId),
			},
		];
	},
};

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	const aliasesStr =
		args.loaderData.names.aliases.length > 0
			? ` (Aliases: ${args.loaderData.names.aliases.join(", ")})`
			: "";

	return metaTags({
		title: `${args.loaderData.names.primary} X Battle Top 500 Placements`,
		description: `Splatoon 3 X Battle results for the player ${args.loaderData.names.primary}${aliasesStr}`,
		image: ogPageImage("xsearch"),
		location: args.location,
	});
};

export default function XSearchPlayerPage() {
	const { t } = useTranslation(["common"]);
	const data = useLoaderData<typeof loader>();
	const user = useUser();

	const placementUser = () => data.placements[0];

	const isLinkedToCurrentUser = () => {
		const currentUser = user();
		return currentUser && currentUser.id === placementUser().userId;
	};

	const linkedUserId = () => placementUser().userId;

	return (
		<Main halfWidth class="stack lg">
			<div>
				<div>
					<h2 class="text-lg">
						{linkedUserId() !== null ? (
							<a
								href={userPage({
									id: linkedUserId()!,
									customUrl: placementUser().customUrl,
								})}
							>
								{data.names.primary}
							</a>
						) : (
							data.names.primary
						)}{" "}
						{t("common:xsearch.placements")}
					</h2>
					{data.names.aliases.length > 0 ? (
						<div class="text-lighter text-sm">
							{t("common:xsearch.aliases")} {data.names.aliases.join(", ")}
						</div>
					) : null}
				</div>
				{linkedUserId() === null ? <HowToLinkPopover /> : null}
			</div>
			<PlayerPlacementsTable placements={data.placements} />
			{isLinkedToCurrentUser() ? <UnlinkFormWithButton /> : null}
		</Main>
	);
}

function UnlinkFormWithButton() {
	const { t } = useTranslation(["common"]);

	return (
		<FormWithConfirm
			dialogHeading={t("common:xsearch.unlink.title")}
			submitButtonText={t("common:xsearch.unlink.action.short")}
		>
			<SendouButton
				icon={<Unlink />}
				variant="destructive"
				size="miniscule"
				class="mt-2 self-start"
			>
				{t("common:xsearch.unlink.action.long")}
			</SendouButton>
		</FormWithConfirm>
	);
}
