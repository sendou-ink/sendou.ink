// twin-of: BroadcastDesignCanvas.tsx@6150828ddb47
import { createSignal, Errored, onSettled, Show } from "solid-js";
import {
	BROADCAST_DESIGN_MESSAGE,
	BROADCAST_DESIGN_READY_MESSAGE,
} from "../broadcast-constants";
import type {
	BroadcastDesignMessage,
	BroadcastState,
} from "../broadcast-types";
import { BroadcastOverlay, type BroadcastSceneSet } from "./BroadcastOverlay";
import { ResetOnChange } from "./BroadcastProgram";

/** The designer's preview: the scene set drawing the mock state the designer embedding it posts. */
export function BroadcastDesignCanvas<State extends BroadcastState>(props: {
	sceneSet: BroadcastSceneSet<State>;
}) {
	const [design, setDesign] =
		createSignal<BroadcastDesignMessage<State> | null>(null);

	onSettled(() => {
		const onMessage = (event: MessageEvent) => {
			if (
				event.origin !== window.location.origin ||
				event.source !== window.parent ||
				event.data?.type !== BROADCAST_DESIGN_MESSAGE
			) {
				return;
			}

			setDesign(() => event.data as BroadcastDesignMessage<State>);
		};

		window.addEventListener("message", onMessage);
		window.parent.postMessage(
			{ type: BROADCAST_DESIGN_READY_MESSAGE },
			window.location.origin,
		);
		return () => window.removeEventListener("message", onMessage);
	});

	return (
		<Show when={design()}>
			{(shownDesign) => (
				// a crash (e.g. on a half typed edit) shows nothing, tried again with the next state
				<Errored
					fallback={(_error, reset) => (
						<ResetOnChange value={shownDesign().state} reset={reset} />
					)}
				>
					<BroadcastOverlay
						sceneSet={props.sceneSet}
						state={shownDesign().state}
						view="live"
						rehearsals={shownDesign().rehearsals}
						stinger={shownDesign().stinger}
					/>
				</Errored>
			)}
		</Show>
	);
}
