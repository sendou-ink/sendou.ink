import { omit } from "solid-js";
import * as searchQueries from "~/features/search/api/search-queries";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemLogo,
} from "./SearchSelect";
import teamSearchStyles from "./TeamSearch.module.css";
import { useEntitySearch } from "./useEntitySearch";

export type TeamSearchResult = Extract<
	NonNullable<searchQueries.SearchData>["results"][number],
	{ type: "team" }
>;

interface TeamSearchProps extends SearchSelectFieldProps {
	/** preselected on mount (e.g. when editing a linked team) */
	initialTeam?: { id: number; name: string; avatarUrl?: string | null };
	onChange?: (team: TeamSearchResult | null) => void;
	ref?: (element: HTMLButtonElement) => void;
}

export function TeamSearch(props: TeamSearchProps) {
	const rest = omit(props, "initialTeam", "onChange", "ref");

	const search = useEntitySearch({
		load: (query) => searchQueries.search({ query, type: "teams", limit: 6 }),
		parseResults: parseTeamResults,
		initialItem: () => props.initialTeam as TeamSearchResult | undefined,
		initialSelectedId: () => props.initialTeam?.id,
		onChange: (team) => props.onChange?.(team),
	});

	return (
		<SearchSelect
			{...rest}
			ariaLabel="Team search"
			inputTestId="team-search-input"
			i18nKey="teamSearch"
			search={search}
			buttonRef={props.ref}
			renderItem={(item) => <TeamItem item={item} />}
		/>
	);
}

function parseTeamResults(
	searchData: searchQueries.SearchData | undefined,
	query: string,
): TeamSearchResult[] | null {
	if (!searchData || searchData.query !== query) return null;
	return searchData.results.filter(
		(result): result is TeamSearchResult => result.type === "team",
	);
}

function TeamItem(props: { item: TeamSearchResult }) {
	return (
		<SearchSelectItem
			id={props.item.id}
			textValue={props.item.name}
			testId="team-search-item"
			leading={
				props.item.avatarUrl ? (
					<SearchSelectItemLogo src={props.item.avatarUrl} />
				) : (
					<div class={teamSearchStyles.logoPlaceholder} />
				)
			}
		>
			<span>{props.item.name}</span>
		</SearchSelectItem>
	);
}
