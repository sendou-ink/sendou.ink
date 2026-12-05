// note: dev only component, not used in production code

import { SpecialWeaponImage } from "~/components/Image";
import * as SpecialWeaponRange from "../core/SpecialWeaponRange";
import styles from "./SpecialRangeVisualization.module.css";

const RANGE_TYPE_COLOR: Record<
	SpecialWeaponRange.SpecialWeaponWithRange["rangeType"],
	string
> = {
	projectile: "#8cd4f5",
	radius: "#f5b8d0",
};

export function SpecialRangeVisualization() {
	const specials = SpecialWeaponRange.allSpecials();
	if (specials.length === 0) {
		return null;
	}

	const maxRange = Math.max(
		...specials.map((special) => special.range + splashExtent(special)),
	);

	return (
		<div className={styles.container} data-testid="special-range-visualization">
			<div className={styles.legend}>
				<div className={styles.legendItem}>
					<span
						className={styles.legendSwatch}
						style={{ backgroundColor: RANGE_TYPE_COLOR.projectile }}
					/>
					projectile
				</div>
				<div className={styles.legendItem}>
					<span
						className={styles.legendSwatch}
						style={{ backgroundColor: RANGE_TYPE_COLOR.radius }}
					/>
					radius
				</div>
			</div>
			{specials.map((special) => {
				const color = RANGE_TYPE_COLOR[special.rangeType];
				const rangeWidth = (special.range / maxRange) * 100;
				const blastWidth = (splashExtent(special) / maxRange) * 100;

				return (
					<div key={special.specialWeaponId} className={styles.row}>
						<SpecialWeaponImage
							specialWeaponId={special.specialWeaponId}
							size={28}
						/>
						<div className={styles.track}>
							{blastWidth > 0 ? (
								<span
									className={styles.blast}
									style={{
										insetInlineStart: `${rangeWidth}%`,
										width: `${blastWidth}%`,
										backgroundColor: color,
									}}
								/>
							) : null}
							<span
								className={styles.bar}
								style={{ width: `${rangeWidth}%`, backgroundColor: color }}
							/>
						</div>
						<span className={styles.range}>{special.range.toFixed(1)}</span>
					</div>
				);
			})}
		</div>
	);
}

function splashExtent(special: SpecialWeaponRange.SpecialWeaponWithRange) {
	return special.outerRadius
		? special.outerRadius - special.range
		: (special.blastRadius ?? 0);
}
