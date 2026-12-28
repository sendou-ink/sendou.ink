import { createEffect, createMemo, createSignal } from "solid-js";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { whenAttached } from "~/utils/when-attached";
import styles from "./ExpandableText.module.css";

/** Server-side guess of whether the two line clamp cuts the text, corrected by measuring once mounted */
const OVERFLOW_GUESS = { length: 80, lines: 2 };

export function ExpandableText(props: { text: string; class?: string }) {
	const { t } = useTranslation(["common"]);
	const [isExpanded, setIsExpanded] = createSignal(false);
	const text = createMemo(() => props.text);
	const [isOverflowing, setIsOverflowing] = createSeededSignal(
		() =>
			text().length > OVERFLOW_GUESS.length ||
			text().split("\n").length > OVERFLOW_GUESS.lines,
	);
	let textElement!: HTMLDivElement;

	createEffect(
		() => ({ expanded: isExpanded(), text: text() }),
		({ expanded }) => {
			if (expanded) return;

			return whenAttached(
				() => textElement,
				() => {
					setIsOverflowing(
						textElement.scrollHeight - textElement.clientHeight > 1,
					);
				},
			);
		},
	);

	return (
		<div class={[styles.container, props.class]}>
			<div ref={textElement} class={{ [styles.clampedText]: !isExpanded() }}>
				{text()}
			</div>
			{isOverflowing() ? (
				<button
					type="button"
					onClick={() => setIsExpanded(!isExpanded())}
					class={styles.expandButton}
				>
					{isExpanded()
						? t("common:actions.showLess")
						: t("common:actions.showMore")}
				</button>
			) : null}
		</div>
	);
}
