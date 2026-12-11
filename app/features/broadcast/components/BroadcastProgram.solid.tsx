// twin-of: BroadcastProgram.tsx@772b5872dfbc

import {
	createEffect,
	createMemo,
	createSignal,
	Errored,
	For,
	onSettled,
	Show,
} from "solid-js";
import { createSeededSignal } from "~/hooks/seeded-signal.solid";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { BroadcastClipsContext } from "../broadcast-clips-context";
import { BROADCAST_REHEARSE_MESSAGE } from "../broadcast-constants";
import { useBroadcastStream, useClipReceiver } from "../broadcast-hooks";
import { BroadcastObsAudioContext } from "../broadcast-obs-audio-context";
import { markOnAirIfLoaded } from "../broadcast-on-air";
import { broadcastOverlaySearchParams } from "../broadcast-search-params";
import type {
	BroadcastKey,
	BroadcastObsAudio,
	BroadcastState,
} from "../broadcast-types";
import {
	broadcastProgramStreamUrl,
	broadcastStreamUrl,
} from "../broadcast-urls";
import { clipCache } from "../store/clip-cache";
import { BroadcastOverlay, type BroadcastSceneSet } from "./BroadcastOverlay";

// opacity, not visibility, which the scenes can set back on parts of their own
const HIDDEN_STYLE = { opacity: "0" };

/**
 * The program page's overlay: the scene set drawing the broadcast's state as its stream pushes it. Opened from a user's
 * OBS URL (`programKey`) it streams through that URL, switching over to the broadcast the URL gets pointed at without
 * loading the page again (showing nothing until there is one). Otherwise it streams `broadcast`'s state, the
 * view and whether it is the dashboard's preview (not counted as an OBS source) coming from the search params.
 * Opened from an OBS URL it also mutes the capture card the way the URL's user set (`initialObsAudio`, then as they change it).
 *
 * Nothing shows until the page has hydrated with its stylesheets (see `markOnAirIfLoaded`), or once the stream says
 * the broadcast is gone.
 */
export function BroadcastProgram<State extends BroadcastState>(
	props: {
		sceneSet: BroadcastSceneSet<State>;
		initialState: State | null;
		initialObsAudio?: BroadcastObsAudio | null;
	} & (
		| {
				programKey: string;
				/** What the OBS URL shows as the page loads, `null` for no broadcast. */
				broadcast: BroadcastKey | null;
		  }
		| { programKey?: undefined; broadcast: BroadcastKey }
	),
) {
	const [params] = useSearchParamsTyped(broadcastOverlaySearchParams);
	const [obsAudio, setObsAudio] = createSeededSignal<BroadcastObsAudio | null>(
		() => props.initialObsAudio ?? null,
	);
	const [shown, setShown] = createSeededSignal(() => ({
		broadcastId: broadcastIdOf(props.broadcast),
		isGone: false,
	}));
	// the broadcast the stream said it is connected to, whose states follow
	let connectedTo: BroadcastKey | null | undefined;
	const isLoaded = useIsOnAirLoaded();
	const clips = useClipReceiver({
		// the previews are the dashboard's own, it sends them what they need again quickly
		cache: () => (params().preview ? undefined : clipCache),
	});
	const { state, clockOffsetMs } = useBroadcastStream<State | null, State>({
		url: () =>
			props.programKey !== undefined
				? broadcastProgramStreamUrl(props.programKey)
				: broadcastStreamUrl({
						...props.broadcast,
						role: params().preview ? "preview" : "source",
					}),
		initialState: () => props.initialState,
		onMessage: (message) => {
			if (message.kind === "hello") {
				connectedTo = message.broadcast;
			} else if (message.kind === "state") {
				// another broadcast's state starts its overlay afresh, not as a Take from the last one's
				setShown({
					broadcastId: broadcastIdOf(
						connectedTo === undefined ? props.broadcast : connectedTo,
					),
					isGone: false,
				});
			} else if (message.kind === "gone") {
				setShown((current) => ({ ...current, isGone: true }));
			} else if (message.kind === "obsAudio") {
				setObsAudio(message.obsAudio);
			}
			clips.onMessage(message);
		},
	});
	const rehearsals = useRehearsals({ isEnabled: () => params().preview });
	const shownState = () => (shown().isGone ? null : state());

	return (
		<BroadcastClipsContext
			value={{
				get files() {
					return clips.clips();
				},
				get isMuted() {
					return params().preview;
				},
				get clockOffsetMs() {
					return clockOffsetMs();
				},
				reportFeeds: clips.sendFeeds,
			}}
		>
			<BroadcastObsAudioContext value={obsAudio}>
				{/* an empty style once loaded, as React left the attribute */}
				<div style={isLoaded() ? {} : HIDDEN_STYLE}>
					<Show when={shownState()}>
						{(visibleState) => (
							// a crash shows nothing over the footage, tried again with the next state
							<Errored
								fallback={(_error, reset) => (
									<ResetOnChange value={visibleState()} reset={reset} />
								)}
							>
								<For each={[shown().broadcastId]}>
									{() => (
										<BroadcastOverlay
											sceneSet={props.sceneSet}
											state={visibleState()}
											view={params().view}
											rehearsals={rehearsals()}
										/>
									)}
								</For>
							</Errored>
						)}
					</Show>
				</div>
			</BroadcastObsAudioContext>
		</BroadcastClipsContext>
	);
}

/** Renders nothing, resets the error boundary it is the fallback of once `value` changes. */
export function ResetOnChange(props: { value: unknown; reset: () => void }) {
	createEffect(
		() => ({ value: props.value, reset: props.reset }),
		({ reset }) => reset(),
		{ defer: true },
	);

	return null;
}

/** Whether the page is loaded well enough to go on air, see `markOnAirIfLoaded`. `false` as it hydrates. */
function useIsOnAirLoaded() {
	const [isLoaded, setIsLoaded] = createSignal(false);

	onSettled(() => {
		setIsLoaded(markOnAirIfLoaded());
	});

	return isLoaded;
}

function broadcastIdOf(broadcast: BroadcastKey | null) {
	return broadcast ? `${broadcast.tournamentId}:${broadcast.slug}` : "";
}

/** How many times the dashboard embedding this preview asked it to play the staged transition. */
function useRehearsals(options: { isEnabled: () => boolean }) {
	const [rehearsals, setRehearsals] = createSignal(0);

	const isEnabled = createMemo(options.isEnabled);

	createEffect(isEnabled, (enabled) => {
		if (!enabled) return;

		const onMessage = (event: MessageEvent) => {
			if (
				event.origin !== window.location.origin ||
				event.data !== BROADCAST_REHEARSE_MESSAGE
			) {
				return;
			}

			setRehearsals((count) => count + 1);
		};

		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	});

	return rehearsals;
}
