// twin-of: BuildStack.tsx@d1904fa9f7c8
import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { FoldHorizontal, UnfoldHorizontal } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import styles from "./BuildStack.module.css";

const LAYER_OFFSET_PX = 4;
const MAX_PEEKING_LAYERS = 2;
const FAN_OUT_OFFSET_PX = 14;
const MAX_FANNED_LAYERS = 4;
const FAN_OUT_DURATION_MS = 150;

interface BuildStackProps {
	buildId: number;
	/** The author's other builds, stacked behind the card until expanded. */
	stack?: {
		buildIds: number[];
		isExpanded: boolean;
		onToggle: () => void;
	};
	/** Renders the card, `toggle` is the stack's expand/collapse button for the card to place. */
	children: (toggle: JSX.Element) => JSX.Element;
}

/**
 * Grid item of a build card, its `data-flip-id`s let a surrounding `Flipper` animate the stacked builds
 * out of the stack into their own cells and back.
 */
export function BuildStack(props: BuildStackProps) {
	const { t } = useTranslation(["builds", "common"]);
	let ref!: HTMLDivElement;
	const [isFanningOut, setIsFanningOut] = createSignal(false);

	const stackedBuildIds = () =>
		props.stack && !props.stack.isExpanded ? props.stack.buildIds : [];

	const expand = async () => {
		const stack = props.stack;
		if (!stack || isFanningOut()) return;

		setIsFanningOut(true);
		await fanOutLayers(ref);
		setIsFanningOut(false);
		stack.onToggle();
	};

	const toggleLabel = () =>
		props.stack?.isExpanded
			? t("common:actions.showLess")
			: t("builds:stack.moreBuilds", {
					count: props.stack?.buildIds.length ?? 0,
				});

	const toggle = (
		<Show when={props.stack}>
			{(stack) => (
				<button
					type="button"
					class={[
						styles.toggle,
						{ [styles.toggleWithCount]: !stack().isExpanded },
					]}
					onClick={() => {
						if (stack().isExpanded) {
							stack().onToggle();
						} else {
							void expand();
						}
					}}
					aria-expanded={stack().isExpanded ? "true" : "false"}
					aria-label={toggleLabel()}
					title={toggleLabel()}
					data-testid={
						stack().isExpanded ? "collapse-build-stack" : "expand-build-stack"
					}
				>
					{stack().isExpanded ? (
						<FoldHorizontal />
					) : (
						<>
							<UnfoldHorizontal />+{stack().buildIds.length}
						</>
					)}
				</button>
			)}
		</Show>
	);

	return (
		<div
			ref={ref}
			class={[styles.stack, { [styles.stackWithToggle]: Boolean(props.stack) }]}
		>
			<For each={stackedBuildIds()}>
				{(id, i) => (
					<div
						class={styles.layer}
						data-flip-id={id}
						style={{
							"--layer-offset": `${layerOffset(i())}px`,
							"z-index": -1 - i(),
						}}
					/>
				)}
			</For>
			<div class={styles.card} data-flip-id={props.buildId}>
				{props.children(toggle)}
			</div>
		</div>
	);
}

function layerOffset(index: number) {
	return Math.min(index + 1, MAX_PEEKING_LAYERS) * LAYER_OFFSET_PX;
}

/** Spreads the stacked layers out to the right, the Flipper then animates the cards on from where the layers ended up. */
async function fanOutLayers(root: HTMLElement | undefined) {
	if (!root || IS_E2E_TEST_RUN) return;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

	const layers = root.querySelectorAll<HTMLElement>(`.${styles.layer}`);
	const animations = Array.from(layers, (layer, i) => {
		const fannedOffset =
			(Math.min(i, MAX_FANNED_LAYERS - 1) + 1) * FAN_OUT_OFFSET_PX;

		return layer.animate(
			{ translate: `${fannedOffset - layerOffset(i)}px 0` },
			{ duration: FAN_OUT_DURATION_MS, easing: "ease-out", fill: "forwards" },
		);
	});

	await Promise.all(animations.map((animation) => animation.finished)).catch(
		() => {},
	);
}
