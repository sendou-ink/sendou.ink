import type { Namespace, TFunction } from "i18next";
import { For } from "solid-js";
import { Image } from "~/components/Image";
import {
	Calculator,
	ChartColumnBig,
	ChevronLeft,
	Flame,
	FlaskConical,
	ImageIcon,
	SlidersHorizontal,
	Users,
	Videotape,
} from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { filterWeapon } from "~/modules/in-game-lists/utils";
import {
	canonicalWeaponSplId,
	mainWeaponIds,
	weaponIdToBaseWeaponId,
} from "~/modules/in-game-lists/weapon-ids";
import { englishWeaponName, weaponSlug } from "~/utils/english-weapon-names";
import {
	ANALYZER_URL,
	LFG_PAGE,
	mainWeaponImageUrl,
	VODS_PAGE,
	weaponBuildPage,
	weaponBuildPopularPage,
	weaponBuildStatsPage,
	weaponParamsPage,
} from "~/utils/urls";
import {
	SearchResultsEmptyState,
	SearchResultsItem,
	SearchResultsItemName,
	SearchResultsItemRow,
	SearchResultsListBox,
} from "./SearchResults";
import styles from "./WeaponSearch.module.css";

const WEAPON_DESTINATIONS = [
	"builds",
	"popular",
	"stats",
	"analyzer",
	"params",
	"vods",
	"art",
	"lfg",
] as const;
type WeaponDestination = (typeof WEAPON_DESTINATIONS)[number];

export interface SelectedWeapon {
	id: MainWeaponId;
	name: string;
	englishName: string;
	slug: string;
	paramsSlug: string;
}

/** {@link SelectedWeapon} for a main weapon id: localized name plus English-derived url slugs. `t` needs the `weapons` namespace. */
export function weaponToSelectedWeapon<Ns extends Namespace>(
	id: MainWeaponId,
	t: TFunction<Ns>,
): SelectedWeapon {
	return {
		id,
		name: t(`weapons:MAIN_${id}` as never),
		englishName: englishWeaponName({ type: "MAIN", id }),
		slug: weaponSlug({ type: "MAIN", id: canonicalWeaponSplId(id) }),
		paramsSlug: weaponSlug({ type: "MAIN", id: weaponIdToBaseWeaponId(id) }),
	};
}

export function filterWeaponResults(
	query: string,
	t: TFunction<["common", "weapons"]>,
): SelectedWeapon[] {
	if (!query) return [];

	const matches: SelectedWeapon[] = [];
	for (const id of mainWeaponIds) {
		const isMatch = filterWeapon({
			weapon: { type: "MAIN", id },
			weaponName: t(`weapons:MAIN_${id}`),
			searchTerm: query,
		});

		if (isMatch) {
			matches.push(weaponToSelectedWeapon(id, t));
		}

		if (matches.length >= 10) break;
	}

	return matches;
}

function getWeaponDestinationUrl(
	key: WeaponDestination,
	weapon: SelectedWeapon,
): string {
	const destinations: Record<WeaponDestination, string> = {
		builds: weaponBuildPage(weapon.slug),
		popular: weaponBuildPopularPage(weapon.slug),
		stats: weaponBuildStatsPage(weapon.slug),
		analyzer: `${ANALYZER_URL}?weapon=${weapon.id}`,
		params: weaponParamsPage(weapon.paramsSlug),
		vods: `${VODS_PAGE}?weapon=${weapon.id}`,
		art: `/art?tab=showcase&tag=${encodeURIComponent(weapon.englishName.toLowerCase())}`,
		lfg: `${LFG_PAGE}?q=w.${weapon.id}`,
	};

	return destinations[key];
}

export function WeaponDestinationMenu(props: {
	selectedWeapon: SelectedWeapon;
	onBack: () => void;
	onSelect: (key: string) => void;
	listBoxRef?: (element: HTMLDivElement) => void;
	/** The destination whose page is loading. */
	pendingKey: string | null;
}) {
	const { t } = useTranslation(["common"]);

	const handleKeyDown = (e: KeyboardEvent) => {
		// while a destination loads, Escape closes the whole search instead
		if (e.key === "Escape" && !props.pendingKey) {
			e.stopPropagation();
			props.onBack();
		}
	};

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: keyboard navigation for Escape to go back
		<div class={styles.weaponDestination} onKeyDown={handleKeyDown}>
			<div class={styles.weaponDestinationHeader}>
				<button
					type="button"
					class={styles.backButton}
					onClick={() => props.onBack()}
					onMouseDown={(e) => e.preventDefault()}
					aria-label={t("common:actions.back")}
				>
					<ChevronLeft size={16} />
				</button>
				<Image
					path={mainWeaponImageUrl(props.selectedWeapon.id)}
					size={24}
					alt=""
				/>
				<span class={styles.selectedWeaponName}>
					{props.selectedWeapon.name}
				</span>
			</div>
			<SearchResultsListBox
				ref={props.listBoxRef}
				aria-label={props.selectedWeapon.name}
				onAction={props.onSelect}
				autoFocus="first"
				pendingKey={props.pendingKey}
			>
				<SearchResultsItem
					id="builds"
					href={getWeaponDestinationUrl("builds", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<FlaskConical size={20} />
						<SearchResultsItemName>
							{t("common:pages.builds")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="popular"
					href={getWeaponDestinationUrl("popular", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<Flame size={20} />
						<SearchResultsItemName>
							{t("common:pages.popularBuilds")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="stats"
					href={getWeaponDestinationUrl("stats", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<ChartColumnBig size={20} />
						<SearchResultsItemName>
							{t("common:pages.abilityStats")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="analyzer"
					href={getWeaponDestinationUrl("analyzer", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<Calculator size={20} />
						<SearchResultsItemName>
							{t("common:pages.analyzer")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="params"
					href={getWeaponDestinationUrl("params", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<SlidersHorizontal size={20} />
						<SearchResultsItemName>
							{t("common:pages.params")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="vods"
					href={getWeaponDestinationUrl("vods", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<Videotape size={20} />
						<SearchResultsItemName>
							{t("common:pages.vods")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="art"
					href={getWeaponDestinationUrl("art", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<ImageIcon size={20} />
						<SearchResultsItemName>
							{t("common:pages.art")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
				<SearchResultsItem
					id="lfg"
					href={getWeaponDestinationUrl("lfg", props.selectedWeapon)}
				>
					<SearchResultsItemRow>
						<Users size={20} />
						<SearchResultsItemName>
							{t("common:pages.lfg")}
						</SearchResultsItemName>
					</SearchResultsItemRow>
				</SearchResultsItem>
			</SearchResultsListBox>
		</div>
	);
}

export function WeaponResultsList(props: {
	weaponResults: SelectedWeapon[];
	recentWeapons: SelectedWeapon[];
	onSelect: (key: string) => void;
	hasQuery: boolean;
	listBoxRef?: (element: HTMLDivElement) => void;
	onArrowUpFromFirst: () => void;
}) {
	const { t } = useTranslation(["common"]);

	const displayedWeapons = () =>
		props.hasQuery ? props.weaponResults : props.recentWeapons;
	const showNoResults = () =>
		props.hasQuery && props.weaponResults.length === 0;
	const showHint = () => !props.hasQuery && props.recentWeapons.length === 0;

	return (
		<SearchResultsListBox
			ref={props.listBoxRef}
			aria-label={t("common:search")}
			selectionMode="single"
			onAction={props.onSelect}
			onArrowUpFromFirst={props.onArrowUpFromFirst}
			renderEmptyState={() =>
				showNoResults() ? (
					<SearchResultsEmptyState>
						{t("common:search.noResults")}
					</SearchResultsEmptyState>
				) : showHint() ? (
					<SearchResultsEmptyState>
						{t("common:search.hint")}
					</SearchResultsEmptyState>
				) : null
			}
		>
			<For each={displayedWeapons()} keyed={(weapon) => weapon.id}>
				{(weapon) => <WeaponResultItem weapon={weapon()} />}
			</For>
		</SearchResultsListBox>
	);
}

/** One weapon of the results, selecting it opens {@link WeaponDestinationMenu}. */
export function WeaponResultItem(props: { weapon: SelectedWeapon }) {
	return (
		<SearchResultsItem id={`weapon-${props.weapon.id}`}>
			<SearchResultsItemRow>
				<Image path={mainWeaponImageUrl(props.weapon.id)} size={24} alt="" />
				<SearchResultsItemName>{props.weapon.name}</SearchResultsItemName>
			</SearchResultsItemRow>
		</SearchResultsItem>
	);
}
