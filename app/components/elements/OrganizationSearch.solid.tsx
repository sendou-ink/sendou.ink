// twin-of: OrganizationSearch.tsx@fe91bbab1d8c
import { type Accessor, createEffect, omit } from "solid-js";
import type { SearchLoaderData } from "~/features/search/routes/search";
import { searchSearchParams } from "~/features/search/search-search-params";
import { useFetcher } from "~/glue/fetcher";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemAdditionalText,
} from "./SearchSelect";
import { useEntitySearch } from "./useEntitySearch";

export type OrganizationSearchResult = Extract<
	NonNullable<SearchLoaderData>["results"][number],
	{ type: "organization" }
>;

interface OrganizationSearchProps extends SearchSelectFieldProps {
	initialOrganizationId?: number;
	onChange?: (organization: OrganizationSearchResult | null) => void;
	ref?: (element: HTMLButtonElement) => void;
}

export function OrganizationSearch(props: OrganizationSearchProps) {
	const rest = omit(props, "initialOrganizationId", "onChange", "ref");
	const initialOrganization = useInitialOrganization(
		() => props.initialOrganizationId,
	);

	const search = useEntitySearch<OrganizationSearchResult>({
		buildUrl: (query) =>
			searchSearchParams.href("/search", {
				q: query,
				type: "organizations",
				limit: 6,
			}),
		parseResults: parseOrganizationResults,
		initialItem: initialOrganization,
		initialSelectedId: () => props.initialOrganizationId,
		onChange: (organization) => props.onChange?.(organization),
	});

	return (
		<SearchSelect
			{...rest}
			ariaLabel="Organization search"
			inputTestId="organization-search-input"
			i18nKey="organizationSearch"
			search={search}
			buttonRef={props.ref}
			renderItem={(item) => <OrganizationItem item={item} />}
		/>
	);
}

function parseOrganizationResults(
	data: unknown,
	query: string,
): OrganizationSearchResult[] | null {
	const searchData = data as SearchLoaderData;
	if (!searchData || searchData.query !== query) return null;
	return searchData.results.filter(
		(result): result is OrganizationSearchResult =>
			result.type === "organization",
	);
}

function useInitialOrganization(
	initialOrganizationId: Accessor<number | undefined>,
): Accessor<OrganizationSearchResult | undefined> {
	const fetcher = useFetcher<SearchLoaderData>();

	createEffect(
		() => ({
			id: initialOrganizationId(),
			isIdle: fetcher.state() === "idle",
			hasData: Boolean(fetcher.data()),
		}),
		({ id, isIdle, hasData }) => {
			if (!id || !isIdle || hasData) return;

			void fetcher.load(`/search?q=${id}&type=organizations&limit=1`);
		},
	);

	return () =>
		fetcher
			.data()
			?.results.find(
				(result): result is OrganizationSearchResult =>
					result.type === "organization",
			);
}

function OrganizationItem(props: { item: OrganizationSearchResult }) {
	return (
		<SearchSelectItem
			id={props.item.id}
			textValue={props.item.name}
			testId="organization-search-item"
		>
			<span>{props.item.name}</span>
			<SearchSelectItemAdditionalText>
				/{props.item.slug}
			</SearchSelectItemAdditionalText>
		</SearchSelectItem>
	);
}
