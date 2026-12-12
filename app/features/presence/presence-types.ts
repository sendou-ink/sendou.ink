/** Site status the user picks for themselves, saved on the user. */
export type PresenceChoice = "FREE_TO_PLAY" | "ONLINE";

/** Status others see: streaming whenever the user is live, otherwise following from the choice and whether they have the site open and are active. */
export type PresenceStatus =
	| "STREAMING"
	| "FREE_TO_PLAY"
	| "ONLINE"
	| "IDLE"
	| "OFFLINE";
