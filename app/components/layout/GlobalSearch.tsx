import clsx from "clsx";
import type { TFunction } from "i18next";
import { Search, X } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher, useLocation, useNavigation } from "react-router";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouModal } from "~/components/elements/Dialog";
import { SendouRadio, SendouRadioGroup } from "~/components/elements/Radio";
import { Image, OutlinedImage } from "~/components/Image";
import { Input } from "~/components/Input";
import { LocaleTime } from "~/components/LocaleTime";
import { LogInPopover } from "~/components/LogInPopover";
import type { SearchLoaderData } from "~/features/search/routes/search";
import { SEARCH_DEBOUNCE_MS } from "~/features/search/search-constants";
import { searchSearchParams } from "~/features/search/search-search-params";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { useDebounce } from "~/hooks/useDebounce";
import { useHydrated } from "~/hooks/useHydrated";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import * as SearchParams from "~/modules/search-params/search-params";
import {
	navIconUrl,
	smallImageUrl,
	teamPage,
	userPage,
	weaponCategoryUrl,
} from "~/utils/urls";
import { focusWithoutPanning } from "~/utils/visual-viewport";
import styles from "./GlobalSearch.module.css";
import { saveRecentWeapon, useRecentWeapons } from "./global-search-persisted";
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
function SearchTypeIcon({ type, size }: { type: CategoryType; size: number }) {
	if (type === "weapons") {
		return (
			<OutlinedImage path={weaponCategoryUrl("SHOOTERS")} size={size} alt="" />
		);
	}

	return <Image path={navIconPath(type)} size={size} alt="" />;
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
	const [params, setParams] = useSearchParamsTyped(globalSearchSearchParams);
	const isHydrated = useHydrated();
	const isMac = isHydrated && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

	const searchParamOpen = params.search === "open";

	const [isOpen, setIsOpen] = React.useState(searchParamOpen);
	// a result was picked and its page is loading
	const [isNavigationPending, setIsNavigationPending] = React.useState(false);

	const [prevSearchParamOpen, setPrevSearchParamOpen] =
		React.useState(searchParamOpen);
	if (searchParamOpen !== prevSearchParamOpen) {
		setPrevSearchParamOpen(searchParamOpen);
		setIsOpen(searchParamOpen);
		if (searchParamOpen) setIsNavigationPending(false);
	}

	// a picked result keeps the search open, its row showing a spinner, until its page is shown
	const location = useLocation();
	const isNavigating = useNavigation().state !== "idle";
	const [prevLocationKey, setPrevLocationKey] = React.useState(location.key);
	const [wasNavigating, setWasNavigating] = React.useState(isNavigating);
	if (location.key !== prevLocationKey) {
		setPrevLocationKey(location.key);
		if (isNavigationPending) {
			setIsNavigationPending(false);
			setIsOpen(false);
		}
	} else if (wasNavigating && !isNavigating && isNavigationPending) {
		// the navigation was cancelled without leaving the page
		setIsNavigationPending(false);
	}
	if (isNavigating !== wasNavigating) {
		setWasNavigating(isNavigating);
	}

	React.useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const modifierKey = isMac ? e.metaKey : e.ctrlKey;
			if (modifierKey && e.key === "k") {
				e.preventDefault();
				setIsOpen(true);
				setIsNavigationPending(false);
			}
		};

		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [isMac]);

	const handleOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (open) return;
		// clearing the params is a navigation of its own, which would cancel loading the picked page
		if (isNavigationPending) {
			NavigationProgress.release();
			return;
		}
		if (
			params.search === null &&
			params.type === null &&
			params.weapon === null
		) {
			return;
		}

		setParams({ search: null, type: null, weapon: null });
	};

	// the router location can still hold the global search's own params after they were cleared without navigating
	const pageSearch = SearchParams.omitFromSearch(
		globalSearchSearchParams.keys,
		location.search,
	);
	const pagePathWithoutGlobalSearch = pageSearch
		? `${location.pathname}?${pageSearch}`
		: location.pathname;

	return (
		<>
			<Link
				// the href only serves a click before hydration and opening a new tab, keeping the page's own params
				to={globalSearchSearchParams.href(pagePathWithoutGlobalSearch, {
					search: "open",
				})}
				onClick={(event) => {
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
					setIsNavigationPending(false);
				}}
				className={styles.searchButton}
			>
				<Search className={styles.searchIcon} />
				<span className={styles.searchLabel}>
					<span className={clsx(styles.searchPlaceholder, "truncate")}>
						{t("common:search")}
					</span>
					<kbd className={styles.searchKbd}>
						<span className={styles.searchKbdKeys}>
							<span className={clsx({ [styles.searchKbdHidden]: isMac })}>
								Ctrl+K
							</span>
							<span className={clsx({ [styles.searchKbdHidden]: !isMac })}>
								Cmd+K
							</span>
						</span>
					</kbd>
				</span>
			</Link>
			{isOpen ? (
				<SendouModal
					className={styles.modal}
					aria-label={t("common:search")}
					isDismissable
					onClose={() => handleOpenChange(false)}
				>
					<GlobalSearchContent
						onClose={() => handleOpenChange(false)}
						onNavigationStart={() => setIsNavigationPending(true)}
						isNavigationPending={isNavigationPending}
						initialSearchType={params.type}
						initialWeaponId={params.weapon}
					/>
				</SendouModal>
			) : null}
		</>
	);
}

/** Search is logged in only, so a logged out visitor gets a log in prompt instead. */
export function LoggedOutGlobalSearch() {
	const { t } = useTranslation(["common"]);

	return (
		<LogInPopover>
			<button type="button" className={styles.searchButton}>
				<Search className={styles.searchIcon} />
				<span className={clsx(styles.searchPlaceholder, "truncate")}>
					{t("common:search")}
				</span>
			</button>
		</LogInPopover>
	);
}

function resolveInitialWeapon(
	weaponId: MainWeaponId | null,
	t: TFunction<["common", "weapons"]>,
): SelectedWeapon | null {
	if (weaponId === null) return null;
	const name = t(`weapons:MAIN_${weaponId}`);
	if (!name || name === `MAIN_${weaponId}`) return null;
	return weaponToSelectedWeapon(weaponId, t);
}

function GlobalSearchContent({
	onClose,
	onNavigationStart,
	isNavigationPending,
	initialSearchType,
	initialWeaponId,
}: {
	onClose: () => void;
	/** A result's page started loading, the search closes once it's shown. */
	onNavigationStart: () => void;
	/** The page picked here is loading, the search stays as it is meanwhile. */
	isNavigationPending: boolean;
	initialSearchType: SearchType | null;
	initialWeaponId: MainWeaponId | null;
}) {
	const { t } = useTranslation(["common", "weapons"]);
	const [query, setQuery] = React.useState("");
	const [searchType, setSearchType] = React.useState<SearchType>(
		initialSearchType ?? "all",
	);
	const [selectedWeapon, setSelectedWeapon] =
		React.useState<SelectedWeapon | null>(
			resolveInitialWeapon(initialWeaponId, t),
		);

	const inputRef = React.useRef<HTMLInputElement>(null);
	const listBoxRef = React.useRef<HTMLDivElement>(null);
	const modifierKeyRef = React.useRef(false);
	const [pickedKey, setPickedKey] = React.useState<string | null>(null);
	const pendingKey = isNavigationPending ? pickedKey : null;
	const isFrozen = pendingKey !== null;

	const handleClickCapture = (e: React.MouseEvent) => {
		modifierKeyRef.current = e.metaKey || e.ctrlKey;
	};

	const fetcher = useFetcher<SearchLoaderData>();
	const trimmedQuery = query.trim();
	const hasQuery = trimmedQuery.length > 0;
	const recentWeaponIds = useRecentWeapons();

	React.useEffect(() => {
		// on phones the field is at the bottom, where the keyboard comes up, iOS would move the page to reveal it
		if (!selectedWeapon) {
			inputRef.current?.focus({ preventScroll: true });
		}
	}, [selectedWeapon]);

	useDebounce(
		() => {
			if (searchType === "weapons") return;
			if (!hasQuery) return;
			fetcher.load(
				searchSearchParams.href("/search", {
					q: trimmedQuery,
					type: searchType,
					limit: searchType === "all" ? ALL_RESULTS_PER_TYPE : RESULTS_LIMIT,
				}),
			);
		},
		SEARCH_DEBOUNCE_MS,
		[trimmedQuery, searchType],
	);

	const fetchedQuery = fetcher.data?.query ?? null;
	const fetchedType = fetcher.data?.type ?? null;
	const isCurrentFetch =
		hasQuery && fetchedQuery === trimmedQuery && fetchedType === searchType;
	const results =
		hasQuery && fetchedType === searchType ? (fetcher.data?.results ?? []) : [];

	const weaponResults =
		searchType === "weapons" && hasQuery ? filterWeaponResults(query, t) : [];
	// filtered by the query of the shown results, so weapons update together with the other sections
	const allWeaponResults =
		searchType === "all" && hasQuery && fetchedType === "all" && fetchedQuery
			? filterWeaponResults(fetchedQuery, t).slice(0, ALL_RESULTS_PER_TYPE)
			: [];

	const recentWeapons: SelectedWeapon[] =
		searchType === "weapons"
			? recentWeaponIds.map((id) => weaponToSelectedWeapon(id, t))
			: [];

	const handleSelect = (key: React.Key) => {
		const weapon = [
			...weaponResults,
			...recentWeapons,
			...allWeaponResults,
		].find((w) => `weapon-${w.id}` === key);
		if (weapon) {
			if (isFrozen) return;
			setSelectedWeapon(weapon);
			setQuery("");
			return;
		}
		if (searchType === "weapons") return;

		startNavigation(String(key));
	};

	// a modifier click opens the page in a new tab, this one stays as it is
	const startNavigation = (key: string) => {
		if (modifierKeyRef.current) return;

		setPickedKey(key);
		NavigationProgress.claim();
		onNavigationStart();
	};

	const handleSearchTypeChange = (value: SearchType) => {
		if (isFrozen) return;
		setSearchType(value);
		setSelectedWeapon(null);
	};

	// clicking the selected type deselects it, back to searching all of them
	const handleSearchTypeClick = (type: CategoryType) => {
		if (type === searchType) {
			handleSearchTypeChange("all");
		}
		inputRef.current?.focus({ preventScroll: true });
	};

	const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		if (isFrozen) return;
		const value = e.target.value;
		// typing in a weapon's menu searches again
		setSelectedWeapon(null);
		const separatorMatch = value.match(/^([a-zA-Z]+)\.$/);

		if (separatorMatch) {
			const typedPrefix = separatorMatch[1];
			const matchedType = CATEGORY_TYPES.find(
				(type) => SEARCH_TYPE_TO_PREFIX[type] === typedPrefix,
			);
			if (matchedType) {
				handleSearchTypeChange(matchedType);
				setQuery("");
				return;
			}
		}

		setQuery(value);
	};

	const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (selectedWeapon) {
			handleWeaponMenuInputKeyDown(e);
			return;
		}
		const resultCount =
			searchType === "weapons"
				? weaponResults.length
				: results.length + allWeaponResults.length;
		if (e.key === "ArrowDown" && resultCount > 0) {
			e.preventDefault();
			listBoxRef.current?.focus();
		}
		// erasing past the start of the query erases the type prefix too, like typing one sets it
		if (e.key === "Backspace" && query === "" && searchType !== "all") {
			handleSearchTypeChange("all");
		}
	};

	const focusInputAtEnd = () => {
		const input = inputRef.current;
		if (!input) return;
		input.focus();
		input.setSelectionRange(input.value.length, input.value.length);
	};

	const handleDestinationSelect = (key: React.Key) => {
		if (!selectedWeapon) return;

		saveRecentWeapon(selectedWeapon.id);
		startNavigation(String(key));
	};

	const handleBackToWeaponSearch = () => {
		if (isFrozen) return;
		setSelectedWeapon(null);
	};

	const handleWeaponMenuInputKeyDown = (
		e: React.KeyboardEvent<HTMLInputElement>,
	) => {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			listBoxRef.current?.focus();
		}
		if (e.key === "Escape" && !isFrozen) {
			e.stopPropagation();
			handleBackToWeaponSearch();
		}
		if (e.key === "Backspace" && query === "") {
			handleBackToWeaponSearch();
		}
	};

	return (
		<div
			className={styles.content}
			onClickCapture={handleClickCapture}
			onTouchEnd={focusWithoutPanning}
		>
			<div className={styles.inputContainer}>
				{searchType !== "all" ? (
					<p className={styles.inputPrefix}>
						{`${SEARCH_TYPE_TO_PREFIX[searchType]}.`}
					</p>
				) : null}
				<Input
					type="search"
					ref={inputRef}
					className={clsx(styles.input, {
						[styles.inputWithoutPrefix]: searchType === "all",
					})}
					placeholder={t("common:search.placeholder")}
					readOnly={isFrozen}
					value={query}
					onChange={handleQueryChange}
					onKeyDown={handleInputKeyDown}
					icon={<Search className={styles.inputIcon} />}
				/>
				<CloseButton onClose={onClose} />
			</div>
			{selectedWeapon ? (
				<WeaponDestinationMenu
					selectedWeapon={selectedWeapon}
					onBack={handleBackToWeaponSearch}
					onSelect={handleDestinationSelect}
					listBoxRef={listBoxRef}
					pendingKey={pendingKey}
				/>
			) : (
				<>
					<div className={styles.searchTypeContainer}>
						<SendouRadioGroup
							value={searchType === "all" ? null : searchType}
							onChange={(value) => handleSearchTypeChange(value as SearchType)}
							aria-label="Search type"
							className={styles.searchTypeRadioGroup}
							onMouseDown={preventFocusLeavingInput}
						>
							{CATEGORY_TYPES.map((type) => (
								<SendouRadio
									key={type}
									value={type}
									aria-label={t(`common:search.type.${type}`)}
									className={styles.searchTypeRadioWrapper}
									onClick={() => handleSearchTypeClick(type)}
								>
									{({ isSelected, isHovered, isFocusVisible }) => (
										<span
											className={clsx(styles.searchTypeRadio, {
												[styles.searchTypeRadioSelected]: isSelected,
												[styles.searchTypeRadioHovered]:
													isHovered && !isSelected,
												[styles.searchTypeRadioFocusVisible]: isFocusVisible,
											})}
										>
											<SearchTypeIcon type={type} size={18} />
											<span className={styles.searchTypeLabel}>
												{t(`common:search.type.${type}`)}
											</span>
										</span>
									)}
								</SendouRadio>
							))}
						</SendouRadioGroup>
					</div>
					{searchType === "weapons" ? (
						<WeaponResultsList
							weaponResults={weaponResults}
							recentWeapons={recentWeapons}
							onSelect={handleSelect}
							hasQuery={hasQuery}
							listBoxRef={listBoxRef}
							onArrowUpFromFirst={focusInputAtEnd}
						/>
					) : (
						<SearchResultsListBox
							ref={listBoxRef}
							aria-label={t("common:search")}
							onAction={handleSelect}
							onArrowUpFromFirst={focusInputAtEnd}
							pendingKey={pendingKey}
							renderEmptyState={() => {
								if (!hasQuery) {
									return (
										<SearchResultsEmptyState>
											{t("common:search.hint")}
										</SearchResultsEmptyState>
									);
								}
								if (!isCurrentFetch) {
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
							{searchType === "all"
								? CATEGORY_TYPES.flatMap((type) => {
										const sectionResults = results.filter(
											(result) => resultSearchType(result) === type,
										);
										const sectionWeapons =
											type === "weapons" ? allWeaponResults : [];
										if (
											sectionResults.length === 0 &&
											sectionWeapons.length === 0
										) {
											return [];
										}

										return (
											<SearchResultsSection
												key={type}
												type={type}
												onShowType={() => handleSearchTypeChange(type)}
											>
												{sectionWeapons.map((weapon) => (
													<WeaponResultItem key={weapon.id} weapon={weapon} />
												))}
												{sectionResults.map((result) => (
													<SearchResultsItem
														key={getResultKey(result)}
														id={getResultKey(result)}
														href={getResultHref(result)}
													>
														<ResultItem result={result} />
													</SearchResultsItem>
												))}
											</SearchResultsSection>
										);
									})
								: results.map((result) => (
										<SearchResultsItem
											key={getResultKey(result)}
											id={getResultKey(result)}
											href={getResultHref(result)}
										>
											<ResultItem result={result} />
										</SearchResultsItem>
									))}
						</SearchResultsListBox>
					)}
				</>
			)}
		</div>
	);
}

/** Only on phones, where the search covers the whole screen and leaves no backdrop to tap. */
function CloseButton({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouButton
			icon={<X />}
			shape="circle"
			variant="minimal"
			aria-label={t("common:actions.close")}
			className={styles.closeButton}
			onClick={onClose}
		/>
	);
}

function preventFocusLeavingInput(e: React.MouseEvent) {
	e.preventDefault();
}

type SearchResult = NonNullable<SearchLoaderData>["results"][number];

function SearchResultsSection({
	type,
	onShowType,
	children,
}: {
	type: CategoryType;
	onShowType: () => void;
	children: React.ReactNode;
}) {
	const { t } = useTranslation(["common"]);
	const label = t(`common:search.type.${type}`);

	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would carry form semantics this listbox section does not have
		<div role="group" aria-label={label} className={styles.section}>
			<div className={styles.sectionHeader}>
				<SearchTypeIcon type={type} size={16} />
				{label}
				<button
					type="button"
					tabIndex={-1}
					aria-label={label}
					className={styles.sectionTypeButton}
					onMouseDown={preventFocusLeavingInput}
					onClick={onShowType}
				>
					{`${SEARCH_TYPE_TO_PREFIX[type]}.`}
				</button>
			</div>
			{children}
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
			return `/to/${result.id}`;
	}
}

function ResultItem({ result }: { result: SearchResult }) {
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
					<div className={styles.resultTexts}>
						<SearchResultsItemName>{result.name}</SearchResultsItemName>
						{result.inGameName ? (
							<span className={clsx(styles.resultSecondary, "truncate")}>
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
							className={styles.resultLogo}
						/>
					) : null}
					<div className={styles.resultTexts}>
						<SearchResultsItemName>{result.name}</SearchResultsItemName>
						<LocaleTime
							date={result.startsAt}
							options={{ day: "numeric", month: "long", year: "numeric" }}
							className={clsx(styles.resultSecondary, "truncate")}
						/>
					</div>
				</SearchResultsItemRow>
			);
	}
}
