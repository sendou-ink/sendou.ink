// twin-of: u.$identifier.vods.tsx@41f5daf27fff
import { For } from "solid-js";
import { Pagination } from "~/components/Pagination";
import {
	VodListing,
	VodListingList,
} from "~/features/vods/components/VodListing";
import { userVodsSearchParams } from "~/features/vods/vods-search-params";
import { useLoaderData } from "~/glue/matches";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { SubPageHeader } from "../components/SubPageHeader";
import type { loader } from "../loaders/u.$identifier.vods.server";
import { useUserPageLayoutData } from "../user-page-hooks";

export const handle: SendouRouteHandle = {
	i18n: ["vods"],
};

export default function UserVodsPage() {
	const data = useLoaderData<typeof loader>();
	const layoutData = useUserPageLayoutData();
	const { t } = useTranslation(["common"]);

	const pagination = useSearchParamPagination({
		definition: userVodsSearchParams,
		currentPage: () => data.currentPage,
		pagesCount: () => data.pagesCount,
	});

	return (
		<div class="stack md">
			<SubPageHeader user={layoutData().user} title={t("common:pages.vods")} />
			<VodListingList>
				<For each={data.vods} keyed={(vod) => vod.id}>
					{(vod) => <VodListing vod={vod()} showUser={false} />}
				</For>
			</VodListingList>
			{data.pagesCount > 1 ? (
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
