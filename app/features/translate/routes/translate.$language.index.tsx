import type { RouteProps } from "@solidjs/router";
import { createMemo, For, Show, useContext } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { Pagination } from "~/components/Pagination";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import * as queries from "../api/translate-queries";
import { DraftEntries } from "../components/DraftEntries";
import { TranslationEntry } from "../components/TranslationEntry";
import { translateLanguageSearchParams } from "../translate-search-params";
import { TranslateLanguageContext } from "./translate.$language";

export default function TranslateLanguageEntriesPage(
	props: RouteProps<"/translate/:language">,
) {
	const locationParams = useLocationSearchParams(translateLanguageSearchParams);
	const data = createMemo(() =>
		queries.translationEntries(props.params.language, locationParams()),
	);
	const outletContext = useContext(TranslateLanguageContext);
	const [params] = useSearchParamsTyped(translateLanguageSearchParams);
	let listTop: HTMLDivElement | undefined;

	const pagination = useSearchParamPagination({
		definition: translateLanguageSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
		scrollTarget: () => listTop,
	});

	return (
		<Show
			when={params().status !== "drafts"}
			fallback={
				<div class="stack md">
					<DraftEntries
						language={outletContext.language}
						catalog={outletContext.catalog}
						namespace={params().namespace}
						search={params().search}
					/>
				</div>
			}
		>
			<div ref={listTop} class="stack md">
				<Show
					when={data().entries.length > 0}
					fallback={
						<EmptyState navItem="settings">
							No texts match the filters
						</EmptyState>
					}
				>
					<For
						each={data().entries}
						keyed={(entry) => `${entry.namespace}:${entry.id}`}
					>
						{(entry) => (
							<TranslationEntry
								entry={entry()}
								language={outletContext.language}
							/>
						)}
					</For>
				</Show>
			</div>
			{data().pagesCount > 1 ? (
				<Pagination
					currentPage={pagination.currentPage()}
					pagesCount={pagination.pagesCount()}
					nextPage={pagination.nextPage}
					previousPage={pagination.previousPage}
					setPage={pagination.setPage}
				/>
			) : null}
		</Show>
	);
}
