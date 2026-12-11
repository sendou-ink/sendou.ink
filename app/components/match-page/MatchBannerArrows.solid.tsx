// twin-of: MatchBannerArrows.tsx@f4b8dc1128f0
import type { JSX } from "@solidjs/web";
import { ChevronLeft, ChevronRight } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./MatchBannerArrows.module.css";

/** Arrows on the sides of a match banner for stepping through the match's maps; one without a handler is left out. */
export function MatchBannerArrows(props: {
	onPrevious?: () => void;
	onNext?: () => void;
	children: JSX.Element;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.root}>
			{props.children}
			{props.onPrevious ? (
				<button
					type="button"
					class={styles.arrow}
					data-side="previous"
					onClick={() => props.onPrevious?.()}
					aria-label={t("common:actions.previous")}
					data-testid="banner-previous-map"
				>
					<ChevronLeft />
				</button>
			) : null}
			{props.onNext ? (
				<button
					type="button"
					class={styles.arrow}
					data-side="next"
					onClick={() => props.onNext?.()}
					aria-label={t("common:actions.next")}
					data-testid="banner-next-map"
				>
					<ChevronRight />
				</button>
			) : null}
		</div>
	);
}
