// twin-of: XPlacementSummaryRow.tsx@8ff78f37a6f0
import { ModeImage, WeaponImage } from "~/components/Image";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { DivisionImage } from "~/features/top-search/components/DivisionImage";
import type { XRankPlacementRegion } from "~/features/top-search/top-search-types";
import { topSearchPage } from "~/features/top-search/top-search-urls";
import { monthYearToSpan } from "~/features/top-search/top-search-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId, ModeShort } from "~/modules/in-game-lists/types";
import styles from "./XPlacementSummaryRow.module.css";

export function XPlacementSummaryRow(props: {
	placement: {
		weaponSplId: MainWeaponId;
		power: number;
		rank: number;
		region: XRankPlacementRegion;
		mode: ModeShort;
		month: number;
		year: number;
	};
	class?: string;
}) {
	const { t } = useTranslation(["common"]);

	const season = () => monthYearToSpan(props.placement);
	const divisionName = () => t(`common:divisions.${props.placement.region}`);

	return (
		<a
			href={topSearchPage(props.placement)}
			class={[styles.row, props.class]}
			data-testid="trophy-placement"
		>
			<WeaponImage
				weaponSplId={props.placement.weaponSplId}
				variant="badge"
				width={32}
				height={32}
			/>
			<div class="stack xxs">
				<span class={styles.power}>
					{props.placement.power.toFixed(1)}
					<span class={styles.rank}>#{props.placement.rank}</span>
				</span>
				<div class={styles.meta}>
					<span class={styles.metaItem}>
						<DivisionImage
							region={props.placement.region}
							size={14}
							alt={divisionName()}
						/>
						{divisionName()}
					</span>
					<ModeImage mode={props.placement.mode} size={14} />
					<LocaleTimeRange
						from={season().from}
						to={season().to}
						options={{ month: "short", year: "numeric" }}
						inline
						wallClock
					/>
				</div>
			</div>
		</a>
	);
}
