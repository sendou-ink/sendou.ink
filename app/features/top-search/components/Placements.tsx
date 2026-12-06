import { useTranslation } from "react-i18next";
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
import { modeImageUrl } from "~/utils/urls";
import { monthYearToSpan } from "../top-search-utils";
import type * as XRankPlacementRepository from "../XRankPlacementRepository.server";
import { DivisionImage } from "./DivisionImage";
import styles from "./Placements.module.css";

/** One month's leaderboard: rank, weapon, name and power, each row linking to the player's placements. */
export function LeaderboardPlacementsTable({
	placements,
}: {
	placements: Array<XRankPlacementRepository.FindMonthPlacement>;
}) {
	return (
		<RankTable>
			{placements.map((placement, i) => (
				<RankTableRow
					to={topSearchPlayerPage(placement.playerId)}
					key={placement.id}
					testId={`placement-row-${i}`}
				>
					<RankTableInnerRow>
						<RankTableRank>{placement.rank}</RankTableRank>
						<RankTableWeaponImage weaponSplId={placement.weaponSplId} />
						<div>{placement.name}</div>
					</RankTableInnerRow>
					<PlacementPower power={placement.power} />
				</RankTableRow>
			))}
		</RankTable>
	);
}

/** One player's placements: division, mode and season of each, each row linking to its leaderboard. */
export function PlayerPlacementsTable({
	placements,
}: {
	placements: Array<XRankPlacementRepository.FindPlacement>;
}) {
	const { t } = useTranslation(["game-misc", "common"]);

	return (
		<RankTable>
			{placements.map((placement, i) => (
				<RankTableRow
					to={topSearchPage(placement)}
					key={placement.id}
					testId={`placement-row-${i}`}
				>
					<RankTableInnerRow>
						<RankTableRank>{placement.rank}</RankTableRank>
						<div className={styles.tableMode}>
							<DivisionImage
								region={placement.region}
								alt={t(`common:divisions.${placement.region}`)}
								size={24}
							/>
						</div>
						<div className={styles.tableMode}>
							<Image
								alt={t(`game-misc:MODE_LONG_${placement.mode}`)}
								path={modeImageUrl(placement.mode)}
								width={24}
								height={24}
							/>
						</div>
						<RankTableWeaponImage weaponSplId={placement.weaponSplId} />
						<PlacementSeasonSpan
							placement={placement}
							className={styles.time}
						/>
					</RankTableInnerRow>
					<PlacementPower power={placement.power} />
				</RankTableRow>
			))}
		</RankTable>
	);
}

function PlacementPower({ power }: { power: number }) {
	return <div className={styles.power}>{power.toFixed(1)}</div>;
}

function PlacementSeasonSpan({
	placement,
	className,
}: {
	placement: XRankPlacementRepository.FindPlacement;
	className: string;
}) {
	const span = monthYearToSpan(placement);

	return (
		<LocaleTimeRange
			from={span.from}
			to={span.to}
			options={{ month: "numeric", year: "numeric" }}
			className={className}
			wallClock
		/>
	);
}
