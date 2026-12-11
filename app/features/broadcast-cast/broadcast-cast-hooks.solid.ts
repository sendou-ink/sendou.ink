// twin-of: broadcast-cast-hooks.ts@ff446203530c
import type { TFunction } from "i18next";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	useContext,
} from "solid-js";
import { ChevronsLeft, ListOrdered, ListPlus } from "~/components/icons/lucide";
import { BroadcastObsAudioContext } from "~/features/broadcast/broadcast-obs-audio-context";
import { formatClock } from "~/features/broadcast/broadcast-utils";
import * as ObsWebSocket from "~/features/broadcast/core/ObsWebSocket";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type * as StreamDeck from "~/modules/stream-deck/stream-deck";
import { BROADCAST_VOLUME_SAVE_INTERVAL_MS } from "./broadcast-cast-constants";
import { ADVANCE_ICONS, SCENE_ICONS } from "./broadcast-cast-icons";
import type * as CastStreamDeck from "./core/CastStreamDeck";

/** How long a released fader keeps its value at most while waiting for the state with it saved. */
const RELEASED_VOLUME_HOLD_MS = 3000;

/**
 * Mutes the capture card in OBS through its WebSocket server while the scene on screen covers the game footage, and
 * unmutes it once the footage is back (or the setting is turned off). Only the page opened from a user's OBS URL does
 * (see `BroadcastObsAudioContext`), not the dashboard's previews or the designer. `isFootageShown` is an accessor.
 */
export function useObsCaptureMute(isFootageShown: Accessor<boolean>) {
	const obsAudio = useContext(BroadcastObsAudioContext);
	let connection: ObsWebSocket.ObsConnection | null = null;
	let isFootageShownNow = true;
	// effects run on every change of what they read, these only change with the values themselves
	const isFootageShownMemo = createMemo(isFootageShown);
	const inputName = createMemo(() => obsAudio()?.inputName);
	const port = createMemo(() => obsAudio()?.port);
	const password = createMemo(() => obsAudio()?.password ?? null);

	createEffect(
		() => ({ isShown: isFootageShownMemo(), name: inputName() }),
		({ isShown, name }) => {
			isFootageShownNow = isShown;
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
						inputMuted: !isFootageShownNow,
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
		setDraft({ volume: newVolume, isReleased: false });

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
		setDraft(released);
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
