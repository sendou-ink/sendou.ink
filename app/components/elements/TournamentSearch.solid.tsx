// twin-of: TournamentSearch.tsx@a1a4315ba955
import { sub } from "date-fns";
import { omit } from "solid-js";
import type { TournamentSearchLoaderData } from "~/features/tournament/routes/to.search";
import { tournamentSearchSearchParams } from "~/features/tournament/tournament-search-params";
import { LocaleTime } from "../LocaleTime";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemAdditionalText,
	SearchSelectItemLogo,
} from "./SearchSelect";
import { useEntitySearch } from "./useEntitySearch";

export type TournamentSearchItem = NonNullable<
	Extract<TournamentSearchLoaderData, { tournaments: unknown }>
>["tournaments"][number];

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

	const search = useEntitySearch<TournamentSearchItem>({
		buildUrl: (query) =>
			props.pastOnly
				? tournamentSearchSearchParams.href("/to/search", {
						q: query,
						limit: 6,
						maxStartTime: new Date(),
					})
				: tournamentSearchSearchParams.href("/to/search", {
						q: query,
						limit: 6,
						minStartTime: sub(new Date(), { days: 7 }),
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
	data: unknown,
	query: string,
): TournamentSearchItem[] | null {
	const searchData = data as TournamentSearchLoaderData;
	if (!searchData || Array.isArray(searchData) || searchData.query !== query) {
		return null;
	}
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
