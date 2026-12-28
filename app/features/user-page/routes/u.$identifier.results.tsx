import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { LinkButton } from "~/components/elements/Button";
import { PageHeader } from "~/components/PageHeader";
import { Pagination } from "~/components/Pagination";
import { useUser } from "~/features/auth/core/user";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import { UserResultsTable } from "~/features/user-page/components/UserResultsTable";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { userResultsEditHighlightsPage } from "~/utils/urls";
import * as queries from "../api/user-page-queries";
import { ResultsFiltersBar } from "../components/ResultsFiltersBar";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userResultsSearchParams } from "../user-page-search-params";

export const route = defineFileRoute("/u/:identifier/results", {
	preload: ({ params, location }) => {
		void queries.userResults(
			params.identifier,
			userResultsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export default function UserResultsPage(
	props: RouteProps<"/u/:identifier/results">,
) {
	const user = useUser();
	const { t } = useTranslation(["user", "common"]);
	const searchParams = useLocationSearchParams(userResultsSearchParams);
	const data = createMemo(() =>
		queries.userResults(props.params.identifier, searchParams()),
	);

	const layoutData = useUserPageLayoutData();

	const pagination = useSearchParamPagination({
		definition: userResultsSearchParams,
		currentPage: () => data().results.currentPage,
		pagesCount: () => data().results.pagesCount,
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
						components={[(text) => <a href={helpdeskNewPage()}>{text}</a>]}
					/>
				</Alert>
			) : null}
			<ResultsFiltersBar
				mateUsername={data().mateUsername}
				hasHighlightedResults={data().hasHighlightedResults}
			/>
			{data().results.value.length > 0 ? (
				<UserResultsTable
					id="user-results-table"
					results={data().results.value}
				/>
			) : (
				<div class="text-lighter text-sm">{t("common:noResults")}</div>
			)}
			{data().results.pagesCount > 1 ? (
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
