/** Site status the user picks for themselves, saved on the user. */
export type PresenceChoice = "FREE_TO_PLAY" | "ONLINE" | "INVISIBLE";

/** Site status others see, following from the choice and whether the user has the site open and is active. */
export type PresenceStatus = "FREE_TO_PLAY" | "ONLINE" | "IDLE" | "OFFLINE";
