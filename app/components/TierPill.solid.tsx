import clsx from "clsx";
import { tierNumberToName } from "~/features/tournament/core/tiering";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./TierPill.module.css";

const TIER_STYLE_CLASS: Record<number, string> = {
	1: styles.tierX,
	2: styles.tierSPlus,
	3: styles.tierS,
	4: styles.tierAPlus,
	5: styles.tierA,
	6: styles.tierBPlus,
	7: styles.tierB,
	8: styles.tierCPlus,
	9: styles.tierC,
};

const POLISHED_TIERS = [1, 2, 3];

export function TierPill(props: {
	tier: number;
	isTentative?: boolean;
	withoutAnimation?: boolean;
}) {
	const { t } = useTranslation();
	const tierName = () => tierNumberToName(props.tier);
	const tierClass = () => TIER_STYLE_CLASS[props.tier] ?? "";
	const displayName = () => (props.isTentative ? `~${tierName()}` : tierName());

	return (
		<div
			class={clsx(styles.pill, tierClass(), {
				[styles.polished]: POLISHED_TIERS.includes(props.tier),
				[styles.withoutAnimation]: props.withoutAnimation ?? false,
			})}
			data-testid={props.isTentative ? "tentative-tier" : "confirmed-tier"}
			title={
				props.isTentative
					? t("tier.tentative", { tierName: tierName() })
					: t("tier.confirmed", { tierName: tierName() })
			}
		>
			{displayName()}
		</div>
	);
}
