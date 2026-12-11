// twin-of: broadcast-obs-audio-context.ts@8ce1e010cb1b
import { type Accessor, createContext } from "solid-js";
import type { BroadcastObsAudio } from "./broadcast-types";

/** How the overlay page opened from a user's OBS URL mutes the capture card, `null` everywhere else. */
export const BroadcastObsAudioContext = createContext<
	Accessor<BroadcastObsAudio | null>
>(() => null);
