import { type Accessor, createEffect, createSignal, omit } from "solid-js";
import * as searchQueries from "~/features/search/api/search-queries";
import { logger } from "~/utils/logger";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemAdditionalText,
} from "./SearchSelect";
import { useEntitySearch } from "./useEntitySearch";

export type OrganizationSearchResult = Extract<
	NonNullable<searchQueries.SearchData>["results"][number],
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

	const search = useEntitySearch({
		load: (query) =>
			searchQueries.search({ query, type: "organizations", limit: 6 }),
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
	searchData: searchQueries.SearchData | undefined,
	query: string,
): OrganizationSearchResult[] | null {
	if (!searchData || searchData.query !== query) return null;
	return searchData.results.filter(
		(result): result is OrganizationSearchResult =>
			result.type === "organization",
	);
}

/** Loads the preselected id's organization once; later changes come from picked results which carry the full organization. */
function useInitialOrganization(
	initialOrganizationId: Accessor<number | undefined>,
): Accessor<OrganizationSearchResult | undefined> {
	const [initialOrganization, setInitialOrganization] =
		createSignal<OrganizationSearchResult>();
	let hasLoaded = false;

	createEffect(initialOrganizationId, (organizationId) => {
		if (!organizationId || hasLoaded) return;

		hasLoaded = true;
		void searchQueries
			.search({
				query: String(organizationId),
				type: "organizations",
				limit: 1,
			})
			.then(
				(data) =>
					setInitialOrganization(() =>
						data?.results.find(
							(result): result is OrganizationSearchResult =>
								result.type === "organization",
						),
					),
				(error) =>
					logger.warn("Loading the preselected organization failed", error),
			);
	});

	return initialOrganization;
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
