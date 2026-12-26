import { omit } from "solid-js";
import * as tournamentSearchQueries from "~/features/tournament/api/tournament-search-queries";
import { LocaleTime } from "../LocaleTime";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemAdditionalText,
	SearchSelectItemLogo,
} from "./SearchSelect";
import { useEntitySearch } from "./useEntitySearch";

type TournamentSearchData = Awaited<
	ReturnType<typeof tournamentSearchQueries.tournamentSearch>
>;

export type TournamentSearchItem =
	NonNullable<TournamentSearchData>["tournaments"][number];

interface TournamentSearchProps extends SearchSelectFieldProps {
	initialTournamentId?: number;
	/** Only tournaments that have already started, instead of the default recent + upcoming window. */
	pastOnly?: boolean;
	onChange?: (tournament: TournamentSearchItem | null) => void;
	ref?: (element: HTMLButtonElement) => void;
}

export function TournamentSearch(props: TournamentSearchProps) {
	const rest = omit(
		props,
		"initialTournamentId",
		"pastOnly",
		"onChange",
		"ref",
	);

	const search = useEntitySearch({
		load: (query) =>
			tournamentSearchQueries.tournamentSearch({
				query,
				limit: 6,
				window: props.pastOnly ? "PAST" : "RECENT",
			}),
		parseResults: parseTournamentResults,
		initialSelectedId: () => props.initialTournamentId,
		onChange: (tournament) => props.onChange?.(tournament),
	});

	return (
		<SearchSelect
			{...rest}
			ariaLabel="Tournament search"
			inputTestId="tournament-search-input"
			i18nKey="tournamentSearch"
			search={search}
			buttonRef={props.ref}
			renderItem={(item) => <TournamentItem item={item} />}
		/>
	);
}

function parseTournamentResults(
	searchData: TournamentSearchData | undefined,
	query: string,
): TournamentSearchItem[] | null {
	if (!searchData || searchData.query !== query) return null;
	return searchData.tournaments;
}

function TournamentItem(props: { item: TournamentSearchItem }) {
	return (
		<SearchSelectItem
			id={props.item.id}
			textValue={props.item.name}
			testId="tournament-search-item"
			leading={<SearchSelectItemLogo src={props.item.logoUrl} />}
		>
			<span>{props.item.name}</span>
			<SearchSelectItemAdditionalText>
				<LocaleTime
					date={props.item.startsAt}
					options={{
						day: "numeric",
						month: "numeric",
						year: "numeric",
					}}
					inline
				/>
			</SearchSelectItemAdditionalText>
		</SearchSelectItem>
	);
}
