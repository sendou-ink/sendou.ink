// twin-of: SpecialRangeVisualization.tsx@70277cbce66d
// note: dev only component, not used in production code

import { For, Show } from "solid-js";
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
	const maxRange = Math.max(
		...specials.map((special) => special.range + (special.blastRadius ?? 0)),
	);

	return (
		<Show when={specials.length > 0}>
			<div class={styles.container} data-testid="special-range-visualization">
				<div class={styles.legend}>
					<div class={styles.legendItem}>
						<span
							class={styles.legendSwatch}
							style={{ "background-color": RANGE_TYPE_COLOR.projectile }}
						/>
						projectile
					</div>
					<div class={styles.legendItem}>
						<span
							class={styles.legendSwatch}
							style={{ "background-color": RANGE_TYPE_COLOR.radius }}
						/>
						radius
					</div>
				</div>
				<For each={specials}>
					{(special) => {
						const color = RANGE_TYPE_COLOR[special.rangeType];
						const rangeWidth = (special.range / maxRange) * 100;
						const blastWidth = special.blastRadius
							? (special.blastRadius / maxRange) * 100
							: 0;

						return (
							<div class={styles.row}>
								<SpecialWeaponImage
									specialWeaponId={special.specialWeaponId}
									size={28}
								/>
								<div class={styles.track}>
									{blastWidth > 0 ? (
										<span
											class={styles.blast}
											style={{
												"inset-inline-start": `${rangeWidth}%`,
												width: `${blastWidth}%`,
												"background-color": color,
											}}
										/>
									) : null}
									<span
										class={styles.bar}
										style={{
											width: `${rangeWidth}%`,
											"background-color": color,
										}}
									/>
								</div>
								<span class={styles.range}>{special.range.toFixed(1)}</span>
							</div>
						);
					}}
				</For>
			</div>
		</Show>
	);
}
