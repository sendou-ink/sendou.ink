import { omit } from "solid-js";
import { VENUE_SEARCH_QUERY_MAX_LENGTH } from "~/features/calendar/calendar-constants";
import { venueSearchSearchParams } from "~/features/calendar/calendar-search-params";
import type { VenueSearchLoaderData } from "~/features/calendar/routes/calendar.venue-search";
import { CALENDAR_VENUE_SEARCH_ROUTE } from "~/utils/urls";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemAdditionalText,
} from "./SearchSelect";
import { useEntitySearch } from "./useEntitySearch";

export type AddressSearchResult = VenueSearchLoaderData["results"][number];

interface AddressSearchProps extends SearchSelectFieldProps {
	/** preselected on mount (e.g. when editing an event with a venue) */
	initialAddress?: AddressSearchResult;
	/** Tournament being edited, lets its editors search even without the right to add tournaments. */
	tournamentId?: number;
	onChange?: (address: AddressSearchResult | null) => void;
	ref?: (element: HTMLButtonElement) => void;
}

/** Searches addresses and places (OpenStreetMap), e.g. for an event's venue. */
export function AddressSearch(props: AddressSearchProps) {
	const rest = omit(props, "initialAddress", "tournamentId", "onChange", "ref");

	const search = useEntitySearch({
		load: (query) =>
			loadVenues(
				venueSearchSearchParams.href(CALENDAR_VENUE_SEARCH_ROUTE, {
					q: truncateQuery(query),
					tournamentId: props.tournamentId ?? null,
				}),
			),
		parseResults: parseAddressResults,
		initialItem: () => props.initialAddress,
		initialSelectedId: () => props.initialAddress?.id,
		onChange: (address) => props.onChange?.(address),
	});

	return (
		<SearchSelect
			{...rest}
			ariaLabel="Address search"
			inputTestId="address-search-input"
			i18nKey="addressSearch"
			search={search}
			buttonRef={props.ref}
			renderItem={(item) => <AddressItem item={item} />}
		/>
	);
}

function parseAddressResults(
	searchData: VenueSearchLoaderData | undefined,
	query: string,
): AddressSearchResult[] | null | "UNAVAILABLE" {
	if (!searchData || searchData.query !== truncateQuery(query)) return null;
	if (searchData.isUnavailable) return "UNAVAILABLE";
	return searchData.results;
}

async function loadVenues(url: string): Promise<VenueSearchLoaderData> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Venue search failed: ${response.status}`);

	return response.json();
}

function truncateQuery(query: string) {
	return query.slice(0, VENUE_SEARCH_QUERY_MAX_LENGTH);
}

function AddressItem(props: { item: AddressSearchResult }) {
	const lines = () =>
		props.item.placeName
			? [props.item.placeName, props.item.address]
			: props.item.address.split(", ");

	return (
		<SearchSelectItem
			id={props.item.id}
			textValue={props.item.name}
			testId="address-search-item"
			isWide
			triggerText={props.item.address}
		>
			<span>{lines()[0]}</span>
			<SearchSelectItemAdditionalText>
				{lines().slice(1).join(", ")}
			</SearchSelectItemAdditionalText>
		</SearchSelectItem>
	);
}
