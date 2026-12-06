import { lazy, Suspense } from "react";
import styles from "./DescriptionTrophy.module.css";

// lazy so the WebGL renderer only loads for descriptions that show the trophy
const Trophy = lazy(() =>
	import("~/features/trophies/components/Trophy").then((module) => ({
		default: module.Trophy,
	})),
);

/** The tournament's trophy prize, shown where the description has the `<trophy />` macro. */
export function DescriptionTrophy({
	model,
	tier,
	tentativeTier,
}: {
	model: string;
	tier: number | null;
	tentativeTier: number | null;
}) {
	return (
		<div className={styles.slot}>
			<Suspense fallback={null}>
				<Trophy
					model={model}
					tier={tier}
					tentativeTier={tentativeTier}
					staticOnSoftwareRendering
				/>
			</Suspense>
		</div>
	);
}
