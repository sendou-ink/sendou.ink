// twin-of: StageBannerBox.tsx@6d3cc69b83d2
import type { JSX } from "@solidjs/web";
import type { StageId } from "~/modules/in-game-lists/types";
import { stageBannerImageUrl } from "~/utils/urls";
import styles from "./StageBannerBox.module.css";

/** Box with a stage banner fading in from the right; fade color via `--stage-banner-fade` (default `--color-bg-high`). */
export function StageBannerBox(props: {
	stageId: StageId;
	class?: string;
	style?: JSX.CSSProperties;
	children: JSX.Element;
}) {
	return (
		<div
			class={[styles.banner, props.class]}
			style={{
				...props.style,
				"--stage-banner": `url(${stageBannerImageUrl(props.stageId)})`,
			}}
		>
			{props.children}
		</div>
	);
}
