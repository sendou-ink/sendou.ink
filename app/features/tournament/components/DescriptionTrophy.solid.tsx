// twin-of: DescriptionTrophy.tsx@581da5061bc4
import { Loading, lazy } from "solid-js";
import styles from "./DescriptionTrophy.module.css";

// lazy so the WebGL renderer only loads for descriptions that show the trophy
const Trophy = lazy(() => import("~/features/trophies/components/Trophy"), {
	export: "Trophy",
});

/** The tournament's trophy prize, shown where the description has the `<trophy />` macro. */
export function DescriptionTrophy(props: {
	model: string;
	tier: number | null;
	tentativeTier: number | null;
}) {
	return (
		<div class={styles.slot}>
			<Loading fallback={null}>
				<Trophy
					model={props.model}
					tier={props.tier}
					tentativeTier={props.tentativeTier}
					staticOnSoftwareRendering
				/>
			</Loading>
		</div>
	);
}
