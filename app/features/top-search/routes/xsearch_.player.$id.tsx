import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Unlink } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import {
	topSearchPage,
	topSearchPlayerPage,
} from "~/features/top-search/top-search-urls";
import { useRefreshOwnUserCard } from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { ogPageImage } from "~/utils/meta-tags";
import { navIconUrl, userPage } from "~/utils/urls";
import * as mutations from "../api/top-search-mutations";
import * as queries from "../api/top-search-queries";
import { HowToLinkPopover } from "../components/HowToLinkPopover";
import { PlayerPlacementsTable } from "../components/Placements";

export const route = defineFileRoute("/xsearch/player/:id", {
	preload: ({ params }) => void queries.topSearchPlayer(params.id),
});

export const breadcrumb: RouteBreadcrumb = async (params) => {
	// the page shows the query's error (a missing player), the breadcrumbs just leave it out
	const player = await queries.topSearchPlayer(params.id).catch(() => null);
	if (!player) return [];

	return [
		{
			imgPath: navIconUrl("xsearch"),
			href: topSearchPage(),
			type: "IMAGE",
		},
		{
			text: player.names.primary,
			type: "TEXT",
			href: topSearchPlayerPage(player.placements[0].playerId),
		},
	];
};

export default function XSearchPlayerPage(
	props: RouteProps<"/xsearch/player/:id">,
) {
	const { t } = useTranslation(["common"]);
	const player = createMemo(() => queries.topSearchPlayer(props.params.id));
	const unlinkPlayer = useMutation(mutations.unlinkPlayer);
	const refreshOwnCard = useRefreshOwnUserCard();
	const user = useUser();

	useMetaTags(() => {
		const { primary, aliases } = player().names;
		const aliasesStr =
			aliases.length > 0 ? ` (Aliases: ${aliases.join(", ")})` : "";

		return {
			title: `${primary} X Battle Top 500 Placements`,
			description: `Splatoon 3 X Battle results for the player ${primary}${aliasesStr}`,
			image: ogPageImage("xsearch"),
		};
	});

	const placementUser = () => player().placements[0];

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
								{player().names.primary}
							</a>
						) : (
							player().names.primary
						)}{" "}
						{t("common:xsearch.placements")}
					</h2>
					{player().names.aliases.length > 0 ? (
						<div class="text-lighter text-sm">
							{t("common:xsearch.aliases")} {player().names.aliases.join(", ")}
						</div>
					) : null}
				</div>
				{linkedUserId() === null ? <HowToLinkPopover /> : null}
			</div>
			<PlayerPlacementsTable placements={player().placements} />
			{isLinkedToCurrentUser() ? (
				<UnlinkFormWithButton
					onUnlink={() =>
						void unlinkPlayer(placementUser().playerId).then(refreshOwnCard)
					}
				/>
			) : null}
		</Main>
	);
}

function UnlinkFormWithButton(props: { onUnlink: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<FormWithConfirm
			dialogHeading={t("common:xsearch.unlink.title")}
			submitButtonText={t("common:xsearch.unlink.action.short")}
			onConfirm={() => props.onUnlink()}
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
