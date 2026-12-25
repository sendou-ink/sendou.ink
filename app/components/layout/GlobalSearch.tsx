import { useIsRouting, useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import type { TFunction } from "i18next";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onFlush,
	onSettled,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouModal } from "~/components/elements/Dialog";
import { SendouRadio, SendouRadioGroup } from "~/components/elements/Radio";
import { Image, OutlinedImage } from "~/components/Image";
import { Input } from "~/components/Input";
import { Search, X } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { LogInPopover } from "~/components/LogInPopover";
import * as searchQueries from "~/features/search/api/search-queries";
import { SEARCH_DEBOUNCE_MS } from "~/features/search/search-constants";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useDebounce } from "~/hooks/useDebounce";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import * as SearchParams from "~/modules/search-params/search-params";
import { logger } from "~/utils/logger";
import {
	navIconUrl,
	smallImageUrl,
	teamPage,
	userPage,
	weaponCategoryUrl,
} from "~/utils/urls";
import { focusWithoutPanning } from "~/utils/visual-viewport";
import styles from "./GlobalSearch.module.css";
import {
	recentWeaponsPersisted,
	saveRecentWeapon,
} from "./global-search-persisted";
import {
	globalSearchSearchParams,
	GLOBAL_SEARCH_TYPES as SEARCH_TYPES,
	type GlobalSearchType as SearchType,
} from "./global-search-search-params";
import * as NavigationProgress from "./navigation-progress";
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
	WeaponResultItem,
	WeaponResultsList,
	weaponToSelectedWeapon,
} from "./WeaponSearch";

type CategoryType = Exclude<SearchType, "all">;

/** In the order of the type chips and of the sections when searching all types at once. */
const CATEGORY_TYPES = SEARCH_TYPES.filter(
	(type): type is CategoryType => type !== "all",
);

const ALL_RESULTS_PER_TYPE = 3;
const RESULTS_LIMIT = 10;

const SEARCH_TYPE_TO_PREFIX: Record<CategoryType, string> = {
	weapons: "w",
	users: "u",
	teams: "t",
	organizations: "o",
	tournaments: "to",
};

/** The weapons icon gets an outline, its light art would get lost on a light background. */
function SearchTypeIcon(props: { type: CategoryType; size: number }) {
	return (
		<Show
			when={props.type !== "weapons"}
			fallback={
				<OutlinedImage
					path={weaponCategoryUrl("SHOOTERS")}
					size={props.size}
					alt=""
				/>
			}
		>
			<Image
				path={navIconPath(props.type as Exclude<CategoryType, "weapons">)}
				size={props.size}
				alt=""
			/>
		</Show>
	);
}

function navIconPath(type: Exclude<CategoryType, "weapons">): string {
	const navIcons: Record<Exclude<CategoryType, "weapons">, string> = {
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
	const isRouting = useIsRouting();
	const [params, setParams] = useSearchParamsTyped(globalSearchSearchParams);
	const isHydrated = useHydrated();
	const isMac = () =>
		isHydrated() && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

	const searchParamOpen = createMemo(() => params().search === "open");
	// seeded rather than derived from the location: a derived one would have its writes (closing the
	// search while the picked page loads) held by the navigation until the page lands
	const [isOpen, setIsOpen] = createSeededSignal(() => searchParamOpen());
	// a result was picked and its page is loading
	const [isNavigationPending, setIsNavigationPending] = createSignal(false);
	/** Where the picked page was navigated to from, `null` when none is loading. */
	let navigationStartUrl: string | null = null;
	const stopWaiting = () => {
		navigationStartUrl = null;
		setIsNavigationPending(false);
	};

	createEffect(
		searchParamOpen,
		(open) => {
			setIsOpen(open);
			if (open) stopWaiting();
		},
		{ defer: true },
	);

	// a picked result keeps the search open, its row showing a spinner, until its page is shown
	const currentUrl = createMemo(
		() => location.pathname + location.search + location.hash,
	);
	let wasRouting = false;
	// isNavigationPending is left out of the compute: the effect writes it
	createEffect(
		() => ({ url: currentUrl(), routing: isRouting() }),
		({ url, routing }) => {
			const stoppedRouting = wasRouting && !routing;
			wasRouting = routing;
			if (navigationStartUrl === null) return;

			if (url !== navigationStartUrl) {
				stopWaiting();
				setIsOpen(false);
			} else if (stoppedRouting) {
				// the navigation was cancelled without leaving the page
				stopWaiting();
			}
		},
	);

	const handleNavigationStart = (href: string | null) => {
		// the router doesn't navigate to the page already shown, nothing to wait for
		if (href === currentUrl()) {
			setIsOpen(false);
			return;
		}

		navigationStartUrl = currentUrl();
		NavigationProgress.claim();
		// lands on its own, not held until the navigation it waits for is done
		onFlush(() => setIsNavigationPending(true));
	};

	onSettled(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const modifierKey = isMac() ? e.metaKey : e.ctrlKey;
			if (modifierKey && e.key === "k") {
				e.preventDefault();
				setIsOpen(true);
				stopWaiting();
			}
		};

		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	});

	const handleOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (open) return;
		// clearing the params is a navigation of its own, which would cancel loading the picked page
		if (isNavigationPending()) {
			NavigationProgress.release();
			return;
		}
		// without the search's own param, type and weapon belong to the page
		if (!searchParamOpen()) return;

		setParams({ search: null, type: null, weapon: null });
	};

	// the router location can still hold the global search's own params after they were cleared without navigating
	const pagePathWithoutGlobalSearch = () => {
		const pageSearch = SearchParams.omitFromSearch(
			globalSearchSearchParams.keys,
			location.search,
		);

		return pageSearch
			? `${location.pathname}?${pageSearch}`
			: location.pathname;
	};

	const openWithoutNavigating = (event: MouseEvent) => {
		if (
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}

		event.preventDefault();
		setIsOpen(true);
		stopWaiting();
	};

	return (
		<>
			<a
				// the href only serves a click before hydration and opening a new tab, keeping the page's own params
				href={globalSearchSearchParams.href(pagePathWithoutGlobalSearch(), {
					search: "open",
				})}
				onClick={openWithoutNavigating}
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
						onClose={() => handleOpenChange(false)}
						onNavigationStart={handleNavigationStart}
						isNavigationPending={isNavigationPending()}
						initialSearchType={searchParamOpen() ? params().type : null}
						initialWeaponId={searchParamOpen() ? params().weapon : null}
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
	/** A result's page started loading (`href` of the picked link), the search closes once it's shown. */
	onNavigationStart: (href: string | null) => void;
	/** The page picked here is loading, the search stays as it is meanwhile. */
	isNavigationPending: boolean;
	initialSearchType: SearchType | null;
	initialWeaponId: MainWeaponId | null;
}) {
	const { t } = useTranslation(["common", "weapons"]);
	const [query, setQuery] = createSignal("");
	const [searchType, setSearchType] = createSeededSignal<SearchType>(
		() => props.initialSearchType ?? "all",
	);
	const [selectedWeaponId, setSelectedWeaponId] =
		createSeededSignal<MainWeaponId | null>(() => props.initialWeaponId);
	const selectedWeapon = createMemo(() => resolveWeapon(selectedWeaponId(), t));

	let inputElement: HTMLInputElement | undefined;
	let listBoxElement: HTMLDivElement | undefined;
	let modifierKey = false;
	let clickedHref: string | null = null;
	const [pickedKey, setPickedKey] = createSignal<string | null>(null);
	const pendingKey = () => (props.isNavigationPending ? pickedKey() : null);
	const isFrozen = () => pendingKey() !== null;

	const captureClick = (element: HTMLDivElement) => {
		element.addEventListener(
			"click",
			(e) => {
				modifierKey = e.metaKey || e.ctrlKey;
				clickedHref =
					e.target instanceof Element
						? (e.target.closest("a[href]")?.getAttribute("href") ?? null)
						: null;
			},
			{ capture: true },
		);
	};

	const [searchData, setSearchData] = createSignal<searchQueries.SearchData>();
	let latestSearch = 0;
	const trimmedQuery = createMemo(() => query().trim());
	const hasQuery = () => trimmedQuery().length > 0;
	const [recentWeaponIds] = usePersistedState(recentWeaponsPersisted);

	const hasSelectedWeapon = createMemo(() => selectedWeapon() !== null);
	// on phones the field is at the bottom, where the keyboard comes up, iOS would move the page to reveal it
	createEffect(
		hasSelectedWeapon,
		(hasWeapon) => {
			if (!hasWeapon) {
				inputElement?.focus({ preventScroll: true });
			}
		},
		{ defer: true },
	);
	// settled, not an effect: an effect runs before the dialog has opened (and focused itself)
	onSettled(() => {
		if (!hasSelectedWeapon()) {
			inputElement?.focus({ preventScroll: true });
		}
	});

	useDebounce(
		() => {
			const type = searchType();
			if (type === "weapons") return;
			if (!hasQuery()) return;
			const searchId = ++latestSearch;
			void searchQueries
				.search({
					query: trimmedQuery(),
					type,
					limit: type === "all" ? ALL_RESULTS_PER_TYPE : RESULTS_LIMIT,
				})
				.then(
					(data) => {
						if (searchId === latestSearch) setSearchData(() => data);
					},
					(error) => logger.warn("Search failed", error),
				);
		},
		SEARCH_DEBOUNCE_MS,
		() => [trimmedQuery(), searchType()],
	);

	const fetchedQuery = () => searchData()?.query ?? null;
	const fetchedType = () => searchData()?.type ?? null;
	const isCurrentFetch = () =>
		hasQuery() &&
		fetchedQuery() === trimmedQuery() &&
		fetchedType() === searchType();
	const results = () =>
		hasQuery() && fetchedType() === searchType()
			? (searchData()?.results ?? [])
			: [];

	const weaponResults = createMemo(() =>
		searchType() === "weapons" && hasQuery()
			? filterWeaponResults(query(), t)
			: [],
	);
	// filtered by the query of the shown results, so weapons update together with the other sections
	const allWeaponResults = createMemo(() => {
		const shownQuery = fetchedQuery();
		return searchType() === "all" &&
			hasQuery() &&
			fetchedType() === "all" &&
			shownQuery
			? filterWeaponResults(shownQuery, t).slice(0, ALL_RESULTS_PER_TYPE)
			: [];
	});

	const recentWeapons = createMemo((): SelectedWeapon[] =>
		searchType() === "weapons"
			? recentWeaponIds().map((id) => weaponToSelectedWeapon(id, t))
			: [],
	);

	const allSections = createMemo(() =>
		CATEGORY_TYPES.flatMap((type) => {
			const sectionResults = results().filter(
				(result) => resultSearchType(result) === type,
			);
			const sectionWeapons = type === "weapons" ? allWeaponResults() : [];
			if (sectionResults.length === 0 && sectionWeapons.length === 0) {
				return [];
			}

			return [{ type, results: sectionResults, weapons: sectionWeapons }];
		}),
	);

	const handleSelect = (key: string) => {
		const weapon = [
			...weaponResults(),
			...recentWeapons(),
			...allWeaponResults(),
		].find((w) => `weapon-${w.id}` === key);
		if (weapon) {
			if (isFrozen()) return;
			setSelectedWeaponId(weapon.id);
			setQuery("");
			return;
		}
		if (searchType() === "weapons") return;

		startNavigation(key);
	};

	// a modifier click opens the page in a new tab, this one stays as it is
	const startNavigation = (key: string) => {
		if (modifierKey) return;

		onFlush(() => setPickedKey(key));
		props.onNavigationStart(clickedHref);
	};

	const handleSearchTypeChange = (value: SearchType) => {
		if (isFrozen()) return;
		setSearchType(value);
		setSelectedWeaponId(null);
	};

	// clicking the selected type deselects it, back to searching all of them
	const handleSearchTypeClick = (type: CategoryType) => {
		if (type === searchType()) {
			handleSearchTypeChange("all");
		}
		inputElement?.focus({ preventScroll: true });
	};

	const handleQueryChange = (
		e: Event & { currentTarget: HTMLInputElement },
	) => {
		if (isFrozen()) {
			e.currentTarget.value = query();
			return;
		}
		const value = e.currentTarget.value;
		// typing in a weapon's menu searches again
		setSelectedWeaponId(null);
		const separatorMatch = value.match(/^([a-zA-Z]+)\.$/);

		if (separatorMatch) {
			const typedPrefix = separatorMatch[1];
			const matchedType = CATEGORY_TYPES.find(
				(type) => SEARCH_TYPE_TO_PREFIX[type] === typedPrefix,
			);
			if (matchedType) {
				handleSearchTypeChange(matchedType);
				setQuery("");
				e.currentTarget.value = "";
				return;
			}
		}

		setQuery(value);
	};

	const handleInputKeyDown = (e: KeyboardEvent) => {
		if (selectedWeapon()) {
			handleWeaponMenuInputKeyDown(e);
			return;
		}
		const resultCount =
			searchType() === "weapons"
				? weaponResults().length
				: results().length + allWeaponResults().length;
		if (e.key === "ArrowDown" && resultCount > 0) {
			e.preventDefault();
			listBoxElement?.focus();
		}
		// erasing past the start of the query erases the type prefix too, like typing one sets it
		if (e.key === "Backspace" && query() === "" && searchType() !== "all") {
			handleSearchTypeChange("all");
		}
	};

	const focusInputAtEnd = () => {
		const input = inputElement;
		if (!input) return;
		input.focus();
		input.setSelectionRange(input.value.length, input.value.length);
	};

	const handleDestinationSelect = (key: string) => {
		const weapon = selectedWeapon();
		if (!weapon) return;

		saveRecentWeapon(weapon.id);
		startNavigation(key);
	};

	const handleBackToWeaponSearch = () => {
		if (isFrozen()) return;
		setSelectedWeaponId(null);
	};

	const handleWeaponMenuInputKeyDown = (e: KeyboardEvent) => {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			listBoxElement?.focus();
		}
		if (e.key === "Escape" && !isFrozen()) {
			e.stopPropagation();
			handleBackToWeaponSearch();
		}
		if (e.key === "Backspace" && query() === "") {
			handleBackToWeaponSearch();
		}
	};

	const setListBoxElement = (element: HTMLDivElement) => {
		listBoxElement = element;
	};

	return (
		<div
			class={styles.content}
			ref={captureClick}
			onTouchEnd={focusWithoutPanning}
		>
			<div class={styles.inputContainer}>
				{searchType() !== "all" ? (
					<p class={styles.inputPrefix}>
						{`${SEARCH_TYPE_TO_PREFIX[searchType() as CategoryType]}.`}
					</p>
				) : null}
				<Input
					type="search"
					ref={(element: HTMLInputElement) => {
						inputElement = element;
					}}
					class={
						searchType() === "all"
							? `${styles.input} ${styles.inputWithoutPrefix}`
							: styles.input
					}
					placeholder={t("common:search.placeholder")}
					readOnly={isFrozen()}
					value={query()}
					onChange={handleQueryChange}
					onKeyDown={handleInputKeyDown}
					icon={<Search class={styles.inputIcon} />}
				/>
				<CloseButton onClose={props.onClose} />
			</div>
			<Show
				when={selectedWeapon()}
				fallback={
					<>
						<div class={styles.searchTypeContainer}>
							<SendouRadioGroup
								value={searchType() === "all" ? null : searchType()}
								onChange={(value) =>
									handleSearchTypeChange(value as SearchType)
								}
								aria-label="Search type"
								class={styles.searchTypeRadioGroup}
								onMouseDown={preventFocusLeavingInput}
							>
								{CATEGORY_TYPES.map((type) => (
									<SendouRadio
										value={type}
										aria-label={t(`common:search.type.${type}`)}
										class={styles.searchTypeRadioWrapper}
										onClick={() => handleSearchTypeClick(type)}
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
												<SearchTypeIcon type={type} size={18} />
												<span class={styles.searchTypeLabel}>
													{t(`common:search.type.${type}`)}
												</span>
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
									ref={setListBoxElement}
									aria-label={t("common:search")}
									onAction={handleSelect}
									onArrowUpFromFirst={focusInputAtEnd}
									pendingKey={pendingKey()}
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
									{searchType() === "all" ? (
										<For each={allSections()} keyed={(section) => section.type}>
											{(section) => (
												<SearchResultsSection
													type={section().type}
													onShowType={() =>
														handleSearchTypeChange(section().type)
													}
												>
													<For
														each={section().weapons}
														keyed={(weapon) => weapon.id}
													>
														{(weapon) => <WeaponResultItem weapon={weapon()} />}
													</For>
													<For each={section().results} keyed={getResultKey}>
														{(result) => <SearchResultItem result={result()} />}
													</For>
												</SearchResultsSection>
											)}
										</For>
									) : (
										<For each={results()} keyed={getResultKey}>
											{(result) => <SearchResultItem result={result()} />}
										</For>
									)}
								</SearchResultsListBox>
							}
						>
							<WeaponResultsList
								weaponResults={weaponResults()}
								recentWeapons={recentWeapons()}
								onSelect={handleSelect}
								hasQuery={hasQuery()}
								listBoxRef={setListBoxElement}
								onArrowUpFromFirst={focusInputAtEnd}
							/>
						</Show>
					</>
				}
			>
				{(weapon) => (
					<WeaponDestinationMenu
						selectedWeapon={weapon()}
						onBack={handleBackToWeaponSearch}
						onSelect={handleDestinationSelect}
						listBoxRef={setListBoxElement}
						pendingKey={pendingKey()}
					/>
				)}
			</Show>
		</div>
	);
}

/** Only on phones, where the search covers the whole screen and leaves no backdrop to tap. */
function CloseButton(props: { onClose: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouButton
			icon={<X />}
			shape="circle"
			variant="minimal"
			aria-label={t("common:actions.close")}
			class={styles.closeButton}
			onClick={() => props.onClose()}
		/>
	);
}

function preventFocusLeavingInput(e: MouseEvent) {
	e.preventDefault();
}

type SearchResult = NonNullable<searchQueries.SearchData>["results"][number];

function SearchResultItem(props: { result: SearchResult }) {
	return (
		<SearchResultsItem
			id={getResultKey(props.result)}
			href={getResultHref(props.result)}
		>
			<ResultItem result={props.result} />
		</SearchResultsItem>
	);
}

function SearchResultsSection(props: {
	type: CategoryType;
	onShowType: () => void;
	children: JSX.Element;
}) {
	const { t } = useTranslation(["common"]);
	const label = () => t(`common:search.type.${props.type}`);

	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would carry form semantics this listbox section does not have
		<div role="group" aria-label={label()} class={styles.section}>
			<div class={styles.sectionHeader}>
				<SearchTypeIcon type={props.type} size={16} />
				{label()}
				<button
					type="button"
					tabindex={-1}
					aria-label={label()}
					class={styles.sectionTypeButton}
					onMouseDown={preventFocusLeavingInput}
					onClick={() => props.onShowType()}
				>
					{`${SEARCH_TYPE_TO_PREFIX[props.type]}.`}
				</button>
			</div>
			{props.children}
		</div>
	);
}

function resultSearchType(result: SearchResult): CategoryType {
	switch (result.type) {
		case "user":
			return "users";
		case "team":
			return "teams";
		case "organization":
			return "organizations";
		case "tournament":
			return "tournaments";
	}
}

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
			return tournamentLandingPage({
				tournamentId: result.id,
				status: result.status,
			});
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
							class={`${styles.resultSecondary} truncate`}
						/>
					</div>
				</SearchResultsItemRow>
			);
	}
}
