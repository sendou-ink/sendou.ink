// twin-of: DraftEntries.tsx@6bfc77f00e1e
import { createMemo, For, Show } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { Pagination } from "~/components/Pagination";
import { usePagination } from "~/hooks/usePagination";
import * as TranslationDrafts from "../core/TranslationDrafts";
import * as TranslationUnits from "../core/TranslationUnits";
import { TRANSLATE } from "../translate-constants";
import { useTranslationDrafts } from "../translate-drafts";
import { TranslationEntry } from "./TranslationEntry";

/** The texts with drafts, which only the browser knows of */
export function DraftEntries(props: {
	language: string;
	catalog: TranslationDrafts.Catalog;
	namespace: string | null;
	search: string;
}) {
	const drafts = useTranslationDrafts(() => props.language);

	const entries = createMemo(() => {
		const { pending } = TranslationDrafts.sort({
			catalog: props.catalog,
			drafts: drafts(),
		});

		return TranslationUnits.filter({
			units: TranslationDrafts.units(props.catalog).filter((unit) =>
				unit.forms.some((form) => pending[unit.namespace]?.[form.key]),
			),
			translations: props.catalog.translations,
			namespace: props.namespace,
			search: props.search,
		}).map((unit) => ({
			...TranslationUnits.withTranslations(unit, props.catalog.translations),
			usage: null,
		}));
	});

	const pagination = usePagination({
		items: entries,
		pageSize: () => TRANSLATE.PAGE_SIZE,
	});

	return (
		<Show
			when={entries().length > 0}
			fallback={
				<EmptyState navItem="settings">No texts match the filters</EmptyState>
			}
		>
			<For
				each={pagination.itemsToDisplay()}
				keyed={(entry) => `${entry.namespace}:${entry.id}`}
			>
				{(entry) => (
					<TranslationEntry entry={entry()} language={props.language} />
				)}
			</For>
			{pagination.pagesCount() > 1 ? (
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
