import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { Pagination } from "~/components/Pagination";
import {
	VodListing,
	VodListingList,
} from "~/features/vods/components/VodListing";
import { userVodsSearchParams } from "~/features/vods/vods-search-params";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/user-page-queries";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";

export const route = defineFileRoute("/u/:identifier/vods", {
	preload: ({ params, location }) => {
		void queries.userVods(
			params.identifier,
			userVodsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["vods"],
};

export default function UserVodsPage(props: RouteProps<"/u/:identifier/vods">) {
	const searchParams = useLocationSearchParams(userVodsSearchParams);
	const data = createMemo(() =>
		queries.userVods(props.params.identifier, searchParams()),
	);
	const layoutData = useUserPageLayoutData();
	const { t } = useTranslation(["common", "vods"]);

	const pagination = useSearchParamPagination({
		definition: userVodsSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	return (
		<div class="stack md">
			<SubPageHeader user={layoutData().user} title={t("common:pages.vods")} />
			{data().vods.length > 0 ? (
				<VodListingList>
					<For each={data().vods} keyed={(vod) => vod.id}>
						{(vod) => <VodListing vod={vod()} showUser={false} />}
					</For>
				</VodListingList>
			) : (
				<EmptyState navItem="vods">{t("vods:userVods.empty")}</EmptyState>
			)}
			{data().pagesCount > 1 ? (
				<Pagination
					currentPage={pagination.currentPage()}
					pagesCount={pagination.pagesCount()}
					nextPage={pagination.nextPage}
					previousPage={pagination.previousPage}
					setPage={pagination.setPage}
				/>
			) : null}
		</div>
	);
}
