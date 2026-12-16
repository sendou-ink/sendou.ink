export const USER_CARD = {
	SHORT_BIO_MAX_LENGTH: 64,
	/** Most a self-reported peak XP may exceed the verified one. */
	MAX_UNVERIFIED_XP_ABOVE_VERIFIED: 200,
} as const;

/** Most cards one `userCards` call loads: a GET carries its arguments in the URL. */
export const MAX_USER_CARDS_PER_CALL = 100;
