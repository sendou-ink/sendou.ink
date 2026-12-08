// twin-of: GlobalSearch.tsx@5d1961e67f4f
import { useLocation } from "@solidjs/router";
import clsx from "clsx";
import type { TFunction } from "i18next";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouModal } from "~/components/elements/Dialog";
import { SendouRadio, SendouRadioGroup } from "~/components/elements/Radio";
import { Image } from "~/components/Image";
import { Input } from "~/components/Input";
import { Search } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { LogInPopover } from "~/components/LogInPopover";
import type { SearchLoaderData } from "~/features/search/routes/search";
import { SEARCH_DEBOUNCE_MS } from "~/features/search/search-constants";
import { searchSearchParams } from "~/features/search/search-search-params";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { useFetcher } from "~/glue/fetcher";
import { useDebounce } from "~/hooks/useDebounce";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import {
	navIconUrl,
	smallImageUrl,
	teamPage,
	userPage,
	weaponCategoryUrl,
} from "~/utils/urls";
import styles from "./GlobalSearch.module.css";
import {
	recentWeaponsPersisted,
	saveRecentWeapon,
	searchTypePersisted,
} from "./global-search-persisted";
import {
	globalSearchSearchParams,
	GLOBAL_SEARCH_TYPES as SEARCH_TYPES,
	type GlobalSearchType as SearchType,
} from "./global-search-search-params";
import {
	SearchResultsEmptyState,
	SearchResultsItem,
	SearchResultsItemName,
	SearchResultsItemRow,
	SearchResultsListBox,
} from "./SearchResults";
import {
	filterWeaponResults,
	type SelectedWeapon,
	WeaponDestinationMenu,
	WeaponResultsList,
	weaponToSelectedWeapon,
} from "./WeaponSearch";

const SEARCH_TYPE_TO_PREFIX: Record<SearchType, string> = {
	weapons: "w",
	users: "u",
	teams: "t",
	organizations: "o",
	tournaments: "to",
};

function searchTypeIconPath(type: SearchType): string {
	if (type === "weapons") {
		return weaponCategoryUrl("SHOOTERS");
	}
	const navIcons: Record<Exclude<SearchType, "weapons">, string> = {
		users: "u",
		teams: "t",
		organizations: "medal",
		tournaments: "calendar",
	};
	return navIconUrl(navIcons[type]);
}

export function GlobalSearch() {
	const { t } = useTranslation(["common"]);
	const location = useLocation();
	const [params, setParams] = useSearchParamsTyped(globalSearchSearchParams);
	const isHydrated = useHydrated();
	const isMac = () =>
		isHydrated() && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

	const [isOpen, setIsOpen] = createSignal(() => params().search === "open");

	onSettled(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const modifierKey = isMac() ? e.metaKey : e.ctrlKey;
			if (modifierKey && e.key === "k") {
				e.preventDefault();
				setIsOpen(true);
			}
		};

		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	});

	const handleOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (open) return;
		const current = params();
		if (
			current.search === null &&
			current.type === null &&
			current.weapon === null
		) {
			return;
		}

		setParams({ search: null, type: null, weapon: null });
	};

	return (
		<>
			<a
				href={globalSearchSearchParams.href(location.pathname, {
					search: "open",
				})}
				noscroll
				class={styles.searchButton}
			>
				<Search class={styles.searchIcon} />
				<span class={styles.searchLabel}>
					<span class={[styles.searchPlaceholder, "truncate"]}>
						{t("common:search")}
					</span>
					<kbd class={styles.searchKbd}>
						<span class={styles.searchKbdKeys}>
							<span class={{ [styles.searchKbdHidden]: isMac() }}>Ctrl+K</span>
							<span class={{ [styles.searchKbdHidden]: !isMac() }}>Cmd+K</span>
						</span>
					</kbd>
				</span>
			</a>
			<Show when={isOpen()}>
				<SendouModal
					class={styles.modal}
					aria-label={t("common:search")}
					isDismissable
					onClose={() => handleOpenChange(false)}
				>
					<GlobalSearchContent
						onClose={() => setIsOpen(false)}
						initialSearchType={params().type}
						initialWeaponId={params().weapon}
					/>
				</SendouModal>
			</Show>
		</>
	);
}

/** Search is logged in only, so a logged out visitor gets a log in prompt instead. */
export function LoggedOutGlobalSearch() {
	const { t } = useTranslation(["common"]);

	return (
		<LogInPopover>
			<button type="button" class={styles.searchButton}>
				<Search class={styles.searchIcon} />
				<span class={[styles.searchPlaceholder, "truncate"]}>
					{t("common:search")}
				</span>
			</button>
		</LogInPopover>
	);
}

function resolveWeapon(
	weaponId: MainWeaponId | null,
	t: TFunction<["common", "weapons"]>,
): SelectedWeapon | null {
	if (weaponId === null) return null;
	const name = t(`weapons:MAIN_${weaponId}`);
	if (!name || name === `MAIN_${weaponId}`) return null;
	return weaponToSelectedWeapon(weaponId, t);
}

function GlobalSearchContent(props: {
	onClose: () => void;
	initialSearchType: SearchType | null;
	initialWeaponId: MainWeaponId | null;
}) {
	const { t } = useTranslation(["common", "weapons"]);
	const [query, setQuery] = createSignal("");
	const [searchType, setSearchType] = createSignal<SearchType>(
		() => props.initialSearchType ?? PersistedState.read(searchTypePersisted),
	);
	const [selectedWeaponId, setSelectedWeaponId] =
		createSignal<MainWeaponId | null>(() => props.initialWeaponId);
	const selectedWeapon = createMemo(() => resolveWeapon(selectedWeaponId(), t));

	let inputElement: HTMLInputElement | undefined;
	let listBoxElement: HTMLDivElement | undefined;
	let modifierKey = false;

	const captureModifierKeyOnClick = (element: HTMLDivElement) => {
		element.addEventListener(
			"click",
			(e) => {
				modifierKey = e.metaKey || e.ctrlKey;
			},
			{ capture: true },
		);
	};

	const fetcher = useFetcher<SearchLoaderData>();
	const [recentWeaponIds] = usePersistedState(recentWeaponsPersisted);

	const hasSelectedWeapon = createMemo(() => selectedWeapon() !== null);
	createEffect(hasSelectedWeapon, (hasWeapon) => {
		if (!hasWeapon) {
			inputElement?.focus();
		}
	});

	useDebounce(
		() => {
			if (searchType() === "weapons") return;
			if (query().length < 3) return;
			void fetcher.load(
				searchSearchParams.href("/search", {
					q: query(),
					type: searchType() as Exclude<SearchType, "weapons">,
					limit: 10,
				}),
			);
		},
		SEARCH_DEBOUNCE_MS,
		() => [query(), searchType()],
	);

	const hasQuery = () => query().length >= 3;
	const isCurrentFetch = () =>
		hasQuery() &&
		(fetcher.data()?.query ?? null) === query() &&
		(fetcher.data()?.type ?? null) === searchType();
	const results = () =>
		hasQuery() && (fetcher.data()?.type ?? null) === searchType()
			? (fetcher.data()?.results ?? [])
			: [];

	const weaponResults = createMemo(() =>
		searchType() === "weapons" && hasQuery()
			? filterWeaponResults(query(), t)
			: [],
	);

	const recentWeapons = createMemo((): SelectedWeapon[] =>
		searchType() === "weapons"
			? recentWeaponIds().map((id) => weaponToSelectedWeapon(id, t))
			: [],
	);

	const handleSelect = (key: string) => {
		if (searchType() === "weapons") {
			const weapon =
				weaponResults().find((w) => `weapon-${w.id}` === key) ??
				recentWeapons().find((w) => `weapon-${w.id}` === key);
			if (weapon) {
				setSelectedWeaponId(weapon.id);
				setQuery("");
			}
			return;
		}

		if (!modifierKey) {
			props.onClose();
		}
	};

	const handleSearchTypeChange = (value: string) => {
		setSearchType(value as SearchType);
		PersistedState.write(searchTypePersisted, value as SearchType);
		setSelectedWeaponId(null);
	};

	const handleSearchTypeClick = () => {
		inputElement?.focus();
	};

	const handleQueryChange = (
		e: Event & { currentTarget: HTMLInputElement },
	) => {
		const value = e.currentTarget.value;
		const separatorMatch = value.match(/^([a-zA-Z]+)\.$/);

		if (separatorMatch) {
			const typedPrefix = separatorMatch[1];
			const matchedType = SEARCH_TYPES.find(
				(type) => SEARCH_TYPE_TO_PREFIX[type] === typedPrefix,
			);
			if (matchedType) {
				setSearchType(matchedType);
				PersistedState.write(searchTypePersisted, matchedType);
				setSelectedWeaponId(null);
				setQuery("");
				e.currentTarget.value = "";
				return;
			}
		}

		setQuery(value);
	};

	const handleInputKeyDown = (e: KeyboardEvent) => {
		const currentResults =
			searchType() === "weapons" ? weaponResults() : results();
		if (e.key === "ArrowDown" && currentResults.length > 0) {
			e.preventDefault();
			listBoxElement?.focus();
		}
	};

	const handleDestinationSelect = () => {
		const weapon = selectedWeapon();
		if (!weapon) return;

		saveRecentWeapon(weapon.id);
		if (!modifierKey) {
			props.onClose();
		}
	};

	const handleBackToWeaponSearch = () => {
		setSelectedWeaponId(null);
	};

	return (
		<Show
			when={searchType() === "weapons" ? selectedWeapon() : null}
			fallback={
				<div class={styles.content} ref={captureModifierKeyOnClick}>
					<div class={styles.inputContainer}>
						<p class={styles.inputPrefix}>
							{`${SEARCH_TYPE_TO_PREFIX[searchType()]}.`}
						</p>
						<Input
							type="search"
							ref={(element: HTMLInputElement) => {
								inputElement = element;
							}}
							class={styles.input}
							placeholder={t("common:search.placeholder")}
							value={query()}
							onChange={handleQueryChange}
							onKeyDown={handleInputKeyDown}
							icon={<Search class={styles.inputIcon} />}
						/>
					</div>
					<div class={styles.searchTypeContainer}>
						<SendouRadioGroup
							value={searchType()}
							onChange={handleSearchTypeChange}
							aria-label="Search type"
							class={styles.searchTypeRadioGroup}
							onMouseDown={preventFocusLeavingInput}
						>
							{SEARCH_TYPES.map((type) => (
								<SendouRadio
									value={type}
									class={styles.searchTypeRadioWrapper}
									onClick={handleSearchTypeClick}
								>
									{(renderProps) => (
										<span
											class={[
												styles.searchTypeRadio,
												{
													[styles.searchTypeRadioSelected]:
														renderProps.isSelected,
													[styles.searchTypeRadioHovered]:
														renderProps.isHovered && !renderProps.isSelected,
													[styles.searchTypeRadioFocusVisible]:
														renderProps.isFocusVisible,
												},
											]}
										>
											<Image path={searchTypeIconPath(type)} size={18} alt="" />
											{t(`common:search.type.${type}`)}
										</span>
									)}
								</SendouRadio>
							))}
						</SendouRadioGroup>
					</div>
					<Show
						when={searchType() === "weapons"}
						fallback={
							<SearchResultsListBox
								ref={(element) => {
									listBoxElement = element;
								}}
								aria-label={t("common:search")}
								onAction={handleSelect}
								renderEmptyState={() => {
									if (!hasQuery()) {
										return (
											<SearchResultsEmptyState>
												{t("common:search.hint")}
											</SearchResultsEmptyState>
										);
									}
									if (!isCurrentFetch()) {
										return (
											<SearchResultsEmptyState>
												{t("common:search.searching")}
											</SearchResultsEmptyState>
										);
									}
									return (
										<SearchResultsEmptyState>
											{t("common:search.noResults")}
										</SearchResultsEmptyState>
									);
								}}
							>
								<For each={results()} keyed={getResultKey}>
									{(result) => (
										<SearchResultsItem
											id={getResultKey(result())}
											href={getResultHref(result())}
										>
											<ResultItem result={result()} />
										</SearchResultsItem>
									)}
								</For>
							</SearchResultsListBox>
						}
					>
						<WeaponResultsList
							weaponResults={weaponResults()}
							recentWeapons={recentWeapons()}
							onSelect={handleSelect}
							hasQuery={hasQuery()}
							listBoxRef={(element) => {
								listBoxElement = element;
							}}
						/>
					</Show>
				</div>
			}
		>
			{(weapon) => (
				<div class={styles.content} ref={captureModifierKeyOnClick}>
					<WeaponDestinationMenu
						selectedWeapon={weapon()}
						onBack={handleBackToWeaponSearch}
						onSelect={handleDestinationSelect}
						listBoxRef={(element) => {
							listBoxElement = element;
						}}
					/>
				</div>
			)}
		</Show>
	);
}

function preventFocusLeavingInput(e: MouseEvent) {
	e.preventDefault();
}

type SearchResult = NonNullable<SearchLoaderData>["results"][number];

function getResultKey(result: SearchResult): string {
	switch (result.type) {
		case "user":
			return `user-${result.id}`;
		case "team":
			return `team-${result.customUrl}`;
		case "organization":
			return `org-${result.id}`;
		case "tournament":
			return `tournament-${result.id}`;
	}
}

function getResultHref(result: SearchResult): string {
	switch (result.type) {
		case "user":
			return userPage({
				id: result.id,
				customUrl: result.customUrl,
			});
		case "team":
			return teamPage(result.customUrl);
		case "organization":
			return tournamentOrganizationPage({ organizationSlug: result.slug });
		case "tournament":
			return `/to/${result.id}`;
	}
}

function ResultItem(props: { result: SearchResult }) {
	return <>{resultItemContent(props.result)}</>;
}

function resultItemContent(result: SearchResult) {
	switch (result.type) {
		case "user":
			return (
				<SearchResultsItemRow>
					<Avatar
						user={{
							id: result.id,
							avatar: result.avatar,
						}}
						size="xxs"
					/>
					<div class={styles.resultTexts}>
						<SearchResultsItemName>{result.name}</SearchResultsItemName>
						{result.inGameName ? (
							<span class={[styles.resultSecondary, "truncate"]}>
								{result.inGameName}
							</span>
						) : null}
					</div>
				</SearchResultsItemRow>
			);
		case "team":
			return (
				<SearchResultsItemRow>
					<Avatar
						url={result.avatarUrl}
						size="xxs"
						identiconInput={result.name}
					/>
					<SearchResultsItemName>{result.name}</SearchResultsItemName>
				</SearchResultsItemRow>
			);
		case "organization":
			return (
				<SearchResultsItemRow>
					<Avatar
						url={result.avatarUrl}
						size="xxs"
						identiconInput={result.name}
					/>
					<SearchResultsItemName>{result.name}</SearchResultsItemName>
				</SearchResultsItemRow>
			);
		case "tournament":
			return (
				<SearchResultsItemRow>
					{result.logoUrl ? (
						<img
							src={smallImageUrl(result.logoUrl)}
							alt=""
							width={24}
							height={24}
							class={styles.resultLogo}
						/>
					) : null}
					<div class={styles.resultTexts}>
						<SearchResultsItemName>{result.name}</SearchResultsItemName>
						<LocaleTime
							date={result.startsAt}
							options={{ day: "numeric", month: "long", year: "numeric" }}
							class={clsx(styles.resultSecondary, "truncate")}
						/>
					</div>
				</SearchResultsItemRow>
			);
	}
}
