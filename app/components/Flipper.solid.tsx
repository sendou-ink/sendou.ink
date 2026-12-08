// twin-of: Flipper.tsx@b1d96e70e487
import type { JSX } from "@solidjs/web";
import { createEffect } from "solid-js";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import * as Flip from "~/utils/flip";

interface FlipperProps {
	/** Changes whenever the layout inside might have changed; compared with `Object.is`. */
	flipKey: unknown;
	class?: string;
	fadeDuration?: Flip.PlayOptions["fadeDuration"];
	children: JSX.Element;
}

interface FlipRun {
	flipKey: unknown;
	fadeDuration: Flip.PlayOptions["fadeDuration"];
	snapshot: Flip.Snapshot | null;
}

/** Animates children carrying `data-flip-id` between layouts whenever `flipKey` changes. */
export function Flipper(props: FlipperProps) {
	let root: HTMLDivElement | undefined;

	// the compute phase runs before the DOM is updated (the snapshot of the old layout), the effect after it
	createEffect(
		(previous: FlipRun | undefined): FlipRun => {
			const flipKey = props.flipKey;
			const fadeDuration = props.fadeDuration;
			const shouldSnapshot =
				!IS_E2E_TEST_RUN &&
				previous !== undefined &&
				!Object.is(previous.flipKey, flipKey) &&
				root !== undefined;

			return {
				flipKey,
				fadeDuration,
				snapshot: shouldSnapshot && root ? Flip.snapshot(root) : null,
			};
		},
		({ snapshot, fadeDuration }) => {
			if (!snapshot || !root) return;

			Flip.play(root, snapshot, { fadeDuration });
		},
	);

	return (
		<div ref={root} class={props.class}>
			{props.children}
		</div>
	);
}
