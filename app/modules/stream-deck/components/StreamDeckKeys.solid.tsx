// twin-of: StreamDeckKeys.tsx@affc8a3be1c6
import { dynamic } from "@solidjs/web";
import { createEffect, For, onSettled, Show } from "solid-js";
import { useStreamDeck } from "../hooks";
import * as StreamDeck from "../stream-deck";

/**
 * Shows `faces` on the connected Stream Deck's keys (from the top left, row by row, {@link StreamDeck.COLUMNS}
 * per row) as they change and calls `onPress` with the index of a key pressed, unless it is disabled. Renders
 * nothing visible and does nothing while no deck is connected. Mount one at a time: the keys go blank once it
 * unmounts.
 */
export function StreamDeckKeys(props: {
	faces: StreamDeck.KeyFace[];
	onPress: (keyIndex: number) => void;
}) {
	const streamDeck = useStreamDeck();

	return (
		<Show when={streamDeck.connection()} keyed>
			{(connection) => (
				<ConnectedKeys
					connection={connection}
					faces={props.faces}
					problem={streamDeck.problem()}
					onPress={props.onPress}
				/>
			)}
		</Show>
	);
}

function ConnectedKeys(props: {
	connection: StreamDeck.Connection;
	faces: StreamDeck.KeyFace[];
	/** Read so a change of the deck's state tries the keys not drawn yet again, as a React re-render did. */
	problem: StreamDeck.State["problem"];
	onPress: (keyIndex: number) => void;
}) {
	let icons!: HTMLDivElement;
	let isMounted = true;
	let drawQueue: Promise<unknown> = Promise.resolve();
	const drawnFaces = new Map<number, string>();

	onSettled(() => {
		const connection = props.connection;

		const onDown = (control: { type: string; row: number; column: number }) => {
			if (control.type !== "button") return;

			const keyIndex = control.row * StreamDeck.COLUMNS + control.column;
			const face = props.faces[keyIndex];
			if (face && !face.isDisabled) props.onPress(keyIndex);
		};

		connection.deck.on("down", onDown);

		return () => {
			isMounted = false;
			connection.deck.off("down", onDown);
			void StreamDeck.clearKeys(connection);
		};
	});

	// only the keys that look different are drawn again
	createEffect(
		() => ({
			connection: props.connection,
			faces: props.faces.map((face) => ({ ...face })),
			problem: props.problem,
		}),
		({ connection, faces }) => {
			for (const [idx, face] of faces.entries()) {
				const iconSvg = icons.querySelector(`[data-key="${idx}"]`)?.outerHTML;
				if (!iconSvg) continue;

				const signature = JSON.stringify({ ...face, iconSvg });
				if (drawnFaces.get(idx) === signature) continue;
				drawnFaces.set(idx, signature);

				drawQueue = drawQueue
					.then(() => StreamDeck.drawKey(face, iconSvg))
					.then(async (canvas) => {
						if (!isMounted) return;

						await StreamDeck.fillKey(connection, idx, canvas);
						StreamDeck.reportDrawFailed(null);
					})
					.catch((error: unknown) => {
						// drawn again on the next change
						if (drawnFaces.get(idx) === signature) drawnFaces.delete(idx);
						StreamDeck.reportDrawFailed(
							error instanceof Error ? error.message : String(error),
						);
					});
			}
		},
	);

	return (
		<div ref={icons} hidden>
			<For each={props.faces} keyed={false}>
				{(face, idx) => {
					const Icon = dynamic(() => face().icon);

					return <Icon data-key={idx} color="#ffffff" size={28} />;
				}}
			</For>
		</div>
	);
}
