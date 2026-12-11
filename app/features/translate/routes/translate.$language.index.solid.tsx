// twin-of: translate.$language.index.tsx@75b5e6257670
import { For, Show, useContext } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { Pagination } from "~/components/Pagination";
import { useLoaderData } from "~/glue/matches";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { DraftEntries } from "../components/DraftEntries";
import { TranslationEntry } from "../components/TranslationEntry";
import type { loader } from "../loaders/translate.$language.index.server";
import { translateLanguageSearchParams } from "../translate-search-params";
import { TranslateLanguageContext } from "./translate.$language";

export default function TranslateLanguageEntriesPage() {
	const data = useLoaderData<typeof loader>();
	const outletContext = useContext(TranslateLanguageContext);
	const [params] = useSearchParamsTyped(translateLanguageSearchParams);
	let listTop: HTMLDivElement | undefined;

	const pagination = useSearchParamPagination({
		definition: translateLanguageSearchParams,
		currentPage: () => data.currentPage,
		pagesCount: () => data.pagesCount,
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
					when={data.entries.length > 0}
					fallback={
						<EmptyState navItem="settings">
							No texts match the filters
						</EmptyState>
					}
				>
					<For
						each={data.entries}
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
			{data.pagesCount > 1 ? (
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
