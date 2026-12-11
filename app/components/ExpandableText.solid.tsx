// twin-of: ExpandableText.tsx@d706a40dba9f
import { createEffect, createSignal } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./ExpandableText.module.css";

/** Server-side guess of whether the two line clamp cuts the text, corrected by measuring once mounted */
const OVERFLOW_GUESS = { length: 80, lines: 2 };

export function ExpandableText(props: { text: string; class?: string }) {
	const { t } = useTranslation(["common"]);
	const [isExpanded, setIsExpanded] = createSignal(false);
	const [isOverflowing, setIsOverflowing] = createSignal(
		() =>
			props.text.length > OVERFLOW_GUESS.length ||
			props.text.split("\n").length > OVERFLOW_GUESS.lines,
	);
	let textElement!: HTMLDivElement;

	createEffect(
		() => ({ expanded: isExpanded(), text: props.text }),
		({ expanded }) => {
			if (expanded) return;
			setIsOverflowing(textElement.scrollHeight - textElement.clientHeight > 1);
		},
	);

	return (
		<div class={[styles.container, props.class]}>
			<div ref={textElement} class={{ [styles.clampedText]: !isExpanded() }}>
				{props.text}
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
