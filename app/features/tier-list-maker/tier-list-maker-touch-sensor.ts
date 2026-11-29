import type { PointerActivationConstraint } from "@dnd-kit/core";
import { TouchSensor } from "@dnd-kit/core";

const HOLD_MS = 150;
/** Kept under the distance browsers wait for before they start to scroll. */
const MOVE_PX = 8;

/**
 * Touch sensor telling a drag from a scroll by direction. What is touched says through its
 * `touch-action` which way its surroundings scroll: moved along that way it scrolls, moved across
 * it (or held still for a moment) it is picked up. With no scrolling allowed it is picked up at once.
 */
export class DirectionalTouchSensor extends TouchSensor {
	constructor(props: ConstructorParameters<typeof TouchSensor>[0]) {
		const { activatorNode, node } = props.activeNode;

		super({
			...props,
			options: {
				...props.options,
				activationConstraint: activationConstraintOf(
					activatorNode.current ?? node.current,
				),
			},
		});
	}
}

function activationConstraintOf(
	element: HTMLElement | null,
): PointerActivationConstraint | undefined {
	const touchAction = element ? getComputedStyle(element).touchAction : "none";

	if (touchAction === "pan-x") {
		return {
			delay: HOLD_MS,
			distance: { y: MOVE_PX },
			tolerance: { x: MOVE_PX },
		};
	}
	if (touchAction === "pan-y") {
		return {
			delay: HOLD_MS,
			distance: { x: MOVE_PX },
			tolerance: { y: MOVE_PX },
		};
	}

	return undefined;
}
