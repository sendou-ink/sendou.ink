import type { TFunction } from "i18next";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	onFlush,
	useContext,
} from "solid-js";
import { toastQueue } from "~/components/elements/Toast";
import { ChevronsLeft, ListOrdered, ListPlus } from "~/components/icons/lucide";
import { BroadcastObsAudioContext } from "~/features/broadcast/broadcast-obs-audio-context";
import { formatClock } from "~/features/broadcast/broadcast-utils";
import * as ObsWebSocket from "~/features/broadcast/core/ObsWebSocket";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type * as StreamDeck from "~/modules/stream-deck/stream-deck";
import { BROADCAST_VOLUME_SAVE_INTERVAL_MS } from "./broadcast-cast-constants";
import { ADVANCE_ICONS, SCENE_ICONS } from "./broadcast-cast-icons";
import type * as CastStreamDeck from "./core/CastStreamDeck";

/** How long a released fader keeps its value at most while waiting for the state with it saved. */
const RELEASED_VOLUME_HOLD_MS = 3000;
const NOT_DONE_TOAST_MS = 8_000;

/** The cast channel a dashboard mutation acts on. */
interface CastChannelRef {
	tournamentId: number;
	channel: string;
}

/** The cast channel the broadcast dashboard controls, for its mutations (see {@link useCastMutation}). */
export const CastChannelContext = createContext<Accessor<CastChannelRef>>();

/** The cast channel the dashboard controls, as the `tournamentId` and `channel` default values of its forms. */
export function useCastChannel() {
	return useContext(CastChannelContext)!();
}

/**
 * A mutation of `api/broadcast-cast-mutations.ts` for the dashboard to call with its arguments but the cast channel,
 * which comes from {@link CastChannelContext}. A call the server can't be reached for (it is restarting for a deploy,
 * the network dropped) is told as not done, as what is live may not be what the dashboard shows.
 */
export function useCastMutation<
	TInput extends { tournamentId: unknown; channel: unknown },
	TResult,
>(mutation: (input: TInput) => Promise<TResult>) {
	const { t } = useTranslation(["broadcast"]);
	const castChannel = useContext(CastChannelContext);

	return useMutation(
		async (input: Omit<TInput, "tournamentId" | "channel">) => {
			try {
				return await mutation({
					...withoutUndefined(input),
					...castChannel!(),
				} as unknown as TInput);
			} catch (error) {
				if (isAnswerOfServer(error)) throw error;

				toastQueue.add(
					{ message: t("broadcast:dashboard.notDone"), variant: "error" },
					{ timeout: NOT_DONE_TOAST_MS },
				);
				return undefined;
			}
		},
	);
}

/**
 * Mutes the capture card in OBS through its WebSocket server while the scene on screen covers the game footage, and
 * unmutes it once the footage is back (or the setting is turned off). Only the page opened from a user's OBS URL does
 * (see `BroadcastObsAudioContext`), not the dashboard's previews or the designer. `isFootageShown` is an accessor.
 */
export function useObsCaptureMute(isFootageShown: Accessor<boolean>) {
	const obsAudio = useContext(BroadcastObsAudioContext);
	let connection: ObsWebSocket.ObsConnection | null = null;
	// effects run on every change of what they read, these only change with the values themselves
	const isFootageShownMemo = createMemo(isFootageShown);
	const inputName = createMemo(() => obsAudio()?.inputName);
	const port = createMemo(() => obsAudio()?.port);
	const password = createMemo(() => obsAudio()?.password ?? null);

	createEffect(
		() => ({ isShown: isFootageShownMemo(), name: inputName() }),
		({ isShown, name }) => {
			connection?.request("SetInputMute", {
				inputName: name,
				inputMuted: !isShown,
			});
		},
	);

	createEffect(
		() => ({ name: inputName(), obsPort: port(), obsPassword: password() }),
		({ name, obsPort, obsPassword }) => {
			if (!name || !obsPort) return;

			const connected = ObsWebSocket.connect({
				port: obsPort,
				password: obsPassword,
				onIdentified: () =>
					connected.request("SetInputMute", {
						inputName: name,
						inputMuted: !isFootageShownMemo(),
					}),
			});
			connection = connected;

			return () => {
				connected.request("SetInputMute", {
					inputName: name,
					inputMuted: false,
				});
				connected.close();
				connection = null;
			};
		},
	);
}

/**
 * A volume fader saved as it moves, at most every so often, showing the value it's moved to until the state with it
 * saved arrives. Pass `change` to the fader's input and `release` to it being let go. `saved` is an accessor, so is
 * `volume` of the result.
 */
export function useVolumeFader(options: {
	/** The volume as saved, 0-100. */
	saved: () => number;
	save: (volume: number) => void;
}) {
	const [draft, setDraft] = createSignal<{
		volume: number;
		isReleased: boolean;
	} | null>(null);
	let lastSaveAt = 0;
	let pendingSave: ReturnType<typeof setTimeout> | null = null;
	const volume = () => {
		const current = draft();

		return current &&
			(!current.isReleased || current.volume !== options.saved())
			? current.volume
			: options.saved();
	};

	const saveNow = (newVolume: number) => {
		if (pendingSave) clearTimeout(pendingSave);
		pendingSave = null;
		lastSaveAt = Date.now();
		options.save(newVolume);
	};

	const change = (newVolume: number) => {
		// shown now, not once the save has landed
		onFlush(() => setDraft({ volume: newVolume, isReleased: false }));

		const sinceLastSave = Date.now() - lastSaveAt;
		if (sinceLastSave >= BROADCAST_VOLUME_SAVE_INTERVAL_MS) {
			saveNow(newVolume);
		} else {
			if (pendingSave) clearTimeout(pendingSave);
			pendingSave = setTimeout(
				() => saveNow(newVolume),
				BROADCAST_VOLUME_SAVE_INTERVAL_MS - sinceLastSave,
			);
		}
	};

	const release = () => {
		const current = draft();
		if (!current || current.isReleased) return;

		if (pendingSave) saveNow(current.volume);
		const released = { ...current, isReleased: true };
		onFlush(() => setDraft(released));
		// a save that never comes back (or a volume changed by someone else since) shows the saved volume after all
		setTimeout(
			() => setDraft((latest) => (latest === released ? null : latest)),
			RELEASED_VOLUME_HOLD_MS,
		);
	};

	return { volume, change, release };
}

/**
 * What the dashboard's Stream Deck keys look like: the scene on air red, the scene edited and the queue item key
 * (with the item's scene) bordered, the advance key blue while the item goes on air by itself, Take green (orange in
 * its last seconds) with its countdown or game cue. `keys` is an accessor, so is the result.
 */
export function useStreamDeckFaces(
	keys: Accessor<CastStreamDeck.Key[]>,
): Accessor<StreamDeck.KeyFace[]> {
	const { t } = useTranslation(["broadcast"]);

	return () => keys().map((key) => keyFace(key, t));
}

function keyFace(
	key: CastStreamDeck.Key,
	t: TFunction<["broadcast"]>,
): StreamDeck.KeyFace {
	switch (key.type) {
		case "scene":
			return {
				icon: SCENE_ICONS[key.scene],
				label: t(`broadcast:scene.${key.scene}`),
				detail: key.isLive ? t("broadcast:dashboard.live") : null,
				color: key.isLive ? "red" : "neutral",
				isSelected: key.isSelected,
				isDisabled: key.isDisabled,
			};
		case "take":
			return {
				icon: ChevronsLeft,
				label: t("broadcast:dashboard.take"),
				detail:
					key.remainingMs !== null
						? formatClock(key.remainingMs)
						: key.gameCue === "start"
							? t("broadcast:dashboard.streamDeck.onGameStart")
							: key.gameCue === "end"
								? t("broadcast:dashboard.streamDeck.onGameEnd")
								: null,
				color: key.isImminent ? "orange" : "green",
				isDisabled: key.isDisabled,
			};
		case "queueItem":
			return {
				icon: key.nextItemId === null ? ListPlus : ListOrdered,
				label:
					key.position === 0
						? t("broadcast:dashboard.next")
						: t("broadcast:dashboard.streamDeck.queueItem", {
								position: key.position + 1,
							}),
				detail: t(`broadcast:scene.${key.scene}`),
				isSelected: true,
			};
		case "advance":
			return {
				icon: ADVANCE_ICONS[key.advance],
				label:
					key.advance === "take"
						? t("broadcast:dashboard.queue.onTake")
						: key.advance === "timer"
							? t("broadcast:dashboard.queue.auto")
							: key.gameCue === "end"
								? t("broadcast:dashboard.streamDeck.onGameEnd")
								: t("broadcast:dashboard.streamDeck.onGameStart"),
				color: key.advance === "take" ? "neutral" : "blue",
				isDisabled: key.isDisabled,
			};
	}
}

// server function arguments can't hold `undefined`, an optional argument is left out instead
function withoutUndefined<T extends object>(input: T) {
	return Object.fromEntries(
		Object.entries(input).filter(([, value]) => value !== undefined),
	) as T;
}

/** An answer such as not logged in anymore, rather than the server out of reach. */
function isAnswerOfServer(error: unknown) {
	if (error instanceof Response) return true;

	const status = (error as { status?: unknown } | null)?.status;

	return typeof status === "number" && status < 500;
}
