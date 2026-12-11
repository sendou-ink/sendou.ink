// twin-of: UserSearch.tsx@d4a4461d785f
import { type Accessor, createEffect, omit } from "solid-js";
import type { SearchLoaderData } from "~/features/search/routes/search";
import { searchSearchParams } from "~/features/search/search-search-params";
import { useFetcher } from "~/glue/fetcher";
import { Avatar } from "../Avatar";
import {
	SearchSelect,
	type SearchSelectFieldProps,
	SearchSelectItem,
	SearchSelectItemAdditionalText,
} from "./SearchSelect";
import { useEntitySearch } from "./useEntitySearch";

export type UserSearchResult = Extract<
	NonNullable<SearchLoaderData>["results"][number],
	{ type: "user" }
>;

interface UserSearchProps extends SearchSelectFieldProps {
	initialUserId?: number;
	onChange?: (user: UserSearchResult | null) => void;
	ref?: (element: HTMLButtonElement) => void;
}

export function UserSearch(props: UserSearchProps) {
	const rest = omit(props, "initialUserId", "onChange", "ref");
	const initialUser = useInitialUser(() => props.initialUserId);

	const search = useEntitySearch<UserSearchResult>({
		buildUrl: (query) =>
			searchSearchParams.href("/search", {
				q: query,
				type: "users",
				limit: 6,
			}),
		parseResults: parseUserResults,
		initialItem: initialUser,
		initialSelectedId: () => props.initialUserId,
		onChange: (user) => props.onChange?.(user),
	});

	return (
		<SearchSelect
			{...rest}
			ariaLabel="User search"
			inputTestId="user-search-input"
			inputClassName="in-container"
			i18nKey="userSearch"
			search={search}
			buttonRef={props.ref}
			renderItem={(item) => <UserItem item={item} />}
		/>
	);
}

function parseUserResults(
	data: unknown,
	query: string,
): UserSearchResult[] | null {
	const searchData = data as SearchLoaderData;
	if (!searchData || searchData.query !== query) return null;
	return searchData.results.filter(
		(result): result is UserSearchResult => result.type === "user",
	);
}

/** Loads the preselected id's user once; later changes come from picked results which carry the full user. */
function useInitialUser(
	initialUserId: Accessor<number | undefined>,
): Accessor<UserSearchResult | undefined> {
	const fetcher = useFetcher<SearchLoaderData>();
	let hasLoaded = false;

	createEffect(initialUserId, (userId) => {
		if (!userId || hasLoaded) {
			return;
		}
		hasLoaded = true;
		void fetcher.load(`/search?q=${userId}&type=users&limit=1`);
	});

	return () =>
		fetcher
			.data()
			?.results.find(
				(result): result is UserSearchResult => result.type === "user",
			);
}

function UserItem(props: { item: UserSearchResult }) {
	const additionalText = () => {
		const plusServer = props.item.plusTier ? `+${props.item.plusTier}` : "";
		const profileUrl = props.item.customUrl ? `/u/${props.item.customUrl}` : "";

		if (plusServer && profileUrl) {
			return `${plusServer} • ${profileUrl}`;
		}

		if (plusServer) {
			return plusServer;
		}

		if (profileUrl) {
			return profileUrl;
		}

		return "";
	};

	return (
		<SearchSelectItem
			id={props.item.id}
			textValue={props.item.name}
			testId="user-search-item"
			leading={<Avatar user={props.item} size="xxs" />}
		>
			<span>{props.item.name}</span>
			{additionalText() ? (
				<SearchSelectItemAdditionalText>
					{additionalText()}
				</SearchSelectItemAdditionalText>
			) : null}
		</SearchSelectItem>
	);
}
