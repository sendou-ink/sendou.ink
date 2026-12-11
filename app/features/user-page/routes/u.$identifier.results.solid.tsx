// twin-of: u.$identifier.results.tsx@11431731c179
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { LinkButton } from "~/components/elements/Button";
import { PageHeader } from "~/components/PageHeader";
import { Pagination } from "~/components/Pagination";
import { useUser } from "~/features/auth/core/user";
import { UserResultsTable } from "~/features/user-page/components/UserResultsTable";
import { useLoaderData } from "~/glue/matches";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import {
	SENDOU_INK_DISCORD_URL,
	userResultsEditHighlightsPage,
} from "~/utils/urls";
import { ResultsFiltersBar } from "../components/ResultsFiltersBar";
import { SubPageHeader } from "../components/SubPageHeader";
import type { loader } from "../loaders/u.$identifier.results.server";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userResultsSearchParams } from "../user-page-search-params";

export default function UserResultsPage() {
	const user = useUser();
	const { t } = useTranslation(["user", "common"]);
	const data = useLoaderData<typeof loader>();

	const layoutData = useUserPageLayoutData();

	const pagination = useSearchParamPagination({
		definition: userResultsSearchParams,
		currentPage: () => data.results.currentPage,
		pagesCount: () => data.results.pagesCount,
	});

	return (
		<div class="stack lg">
			{layoutData().user.isPlaceholder ? (
				// results are a placeholder player's whole page, so there is no profile to go back to
				<PageHeader
					image={<Avatar user={layoutData().user} size="sm" />}
					title={layoutData().user.username}
					subtitle={
						layoutData().user.isFakePlayer
							? t("user:placeholder.fakePlayer")
							: t("user:placeholder.unclaimed")
					}
				/>
			) : (
				<SubPageHeader user={layoutData().user} title={t("common:results")}>
					{user()?.id === layoutData().user.id ? (
						<LinkButton
							to={userResultsEditHighlightsPage(user()!)}
							size="small"
						>
							{t("results.highlights.choose")}
						</LinkButton>
					) : null}
				</SubPageHeader>
			)}
			{layoutData().user.isPlaceholder && !layoutData().user.isFakePlayer ? (
				<Alert>
					<Trans
						t={t as (key: string) => string}
						i18nKey="user:placeholder.claimHint"
						components={[
							(text) => (
								<a
									href={SENDOU_INK_DISCORD_URL}
									target="_blank"
									rel="noopener noreferrer"
								>
									{text}
								</a>
							),
						]}
					/>
				</Alert>
			) : null}
			<ResultsFiltersBar />
			{data.results.value.length > 0 ? (
				<UserResultsTable
					id="user-results-table"
					results={data.results.value}
				/>
			) : (
				<div class="text-lighter text-sm">{t("common:noResults")}</div>
			)}
			{data.results.pagesCount > 1 ? (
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
