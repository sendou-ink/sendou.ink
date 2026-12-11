// twin-of: Placements.tsx@f969bd8c78c5
import { For } from "solid-js";
import { Image } from "~/components/Image";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import {
	RankTable,
	RankTableInnerRow,
	RankTableRank,
	RankTableRow,
	RankTableWeaponImage,
} from "~/components/RankTable";
import {
	topSearchPage,
	topSearchPlayerPage,
} from "~/features/top-search/top-search-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modeImageUrl } from "~/utils/urls";
import { monthYearToSpan } from "../top-search-utils";
import type * as XRankPlacementRepository from "../XRankPlacementRepository.server";
import { DivisionImage } from "./DivisionImage";
import styles from "./Placements.module.css";

/** One month's leaderboard: rank, weapon, name and power, each row linking to the player's placements. */
export function LeaderboardPlacementsTable(props: {
	placements: Array<XRankPlacementRepository.FindMonthPlacement>;
}) {
	return (
		<RankTable>
			<For each={props.placements} keyed={(placement) => placement.id}>
				{(placement, i) => (
					<RankTableRow
						to={topSearchPlayerPage(placement().playerId)}
						testId={`placement-row-${i()}`}
					>
						<RankTableInnerRow>
							<RankTableRank>{placement().rank}</RankTableRank>
							<RankTableWeaponImage weaponSplId={placement().weaponSplId} />
							<div>{placement().name}</div>
						</RankTableInnerRow>
						<PlacementPower power={placement().power} />
					</RankTableRow>
				)}
			</For>
		</RankTable>
	);
}

/** One player's placements: division, mode and season of each, each row linking to its leaderboard. */
export function PlayerPlacementsTable(props: {
	placements: Array<XRankPlacementRepository.FindPlacement>;
}) {
	const { t } = useTranslation(["game-misc", "common"]);

	return (
		<RankTable>
			<For each={props.placements} keyed={(placement) => placement.id}>
				{(placement, i) => (
					<RankTableRow
						to={topSearchPage(placement())}
						testId={`placement-row-${i()}`}
					>
						<RankTableInnerRow>
							<RankTableRank>{placement().rank}</RankTableRank>
							<div class={styles.tableMode}>
								<DivisionImage
									region={placement().region}
									alt={t(`common:divisions.${placement().region}`)}
									size={24}
								/>
							</div>
							<div class={styles.tableMode}>
								<Image
									alt={t(`game-misc:MODE_LONG_${placement().mode}`)}
									path={modeImageUrl(placement().mode)}
									width={24}
									height={24}
								/>
							</div>
							<RankTableWeaponImage weaponSplId={placement().weaponSplId} />
							<PlacementSeasonSpan
								placement={placement()}
								class={styles.time}
							/>
						</RankTableInnerRow>
						<PlacementPower power={placement().power} />
					</RankTableRow>
				)}
			</For>
		</RankTable>
	);
}

function PlacementPower(props: { power: number }) {
	return <div class={styles.power}>{props.power.toFixed(1)}</div>;
}

function PlacementSeasonSpan(props: {
	placement: XRankPlacementRepository.FindPlacement;
	class: string;
}) {
	const span = () => monthYearToSpan(props.placement);

	return (
		<LocaleTimeRange
			from={span().from}
			to={span().to}
			options={{ month: "numeric", year: "numeric" }}
			class={props.class}
			wallClock
		/>
	);
}
