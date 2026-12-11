// twin-of: MatchBannerTopRow.tsx@aa6d7c7df8fb
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./MatchBannerTopRow.module.css";

interface MatchBannerTopRowProps {
	score?: {
		alpha: number;
		bravo: number;
		isFinal: boolean;
		count?: number;
		bestOf?: boolean;
	};
	children?: JSX.Element;
}

export function MatchBannerTopRow(props: MatchBannerTopRowProps) {
	return (
		<div class={styles.root}>
			<Show when={props.score} fallback={<div />}>
				{(score) => <Score score={score()} />}
			</Show>
			{props.children}
		</div>
	);
}

function Score(props: { score: NonNullable<MatchBannerTopRowProps["score"]> }) {
	const { t } = useTranslation(["q"]);

	return (
		<div class="stack horizontal sm font-semi-bold">
			<div data-testid="match-score">
				{props.score.alpha}-{props.score.bravo}
			</div>
			<div
				class="text-lighter"
				data-testid={props.score.isFinal ? "match-final" : undefined}
			>
				{props.score.isFinal
					? t("q:match.banner.final")
					: props.score.count !== undefined
						? props.score.bestOf
							? t("q:match.banner.bestOf", { count: props.score.count })
							: t("q:match.banner.playAll", { count: props.score.count })
						: null}
			</div>
		</div>
	);
}
