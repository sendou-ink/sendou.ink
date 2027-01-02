import { logger } from "./logger";

const longUrlRegExp = /(https:\/\/)?sendou\.ink\/u\/([^/?#]+)/;
const shortUrlRegExp = /(https:\/\/)?snd\.ink\/([^/?#]+)/;
const DISCORD_ID_MIN_LENGTH = 17;
const numericIdRegExp = /^\d+$/;
export function queryToUserIdentifier(
	query: string,
): { id: number } | { discordId: string } | { customUrl: string } | null {
	const longUrlMatch = query.match(longUrlRegExp);
	const shortUrlMatch = query.match(shortUrlRegExp);

	if (longUrlMatch || shortUrlMatch) {
		const [, , identifier] = (longUrlMatch ?? shortUrlMatch)!;

		if (!numericIdRegExp.test(identifier)) {
			return { customUrl: identifier };
		}

		if (identifier.length >= DISCORD_ID_MIN_LENGTH) {
			return { discordId: identifier };
		}

		return { id: Number(identifier) };
	}

	if (numericIdRegExp.test(query)) {
		if (query.length >= DISCORD_ID_MIN_LENGTH) {
			return { discordId: query };
		}

		return { id: Number(query) };
	}

	return null;
}

// snowflake logic from https://github.dev/vegeta897/snow-stamp/blob/main/src/util.js
const DISCORD_EPOCH = 1420070400000;

export function snowflakeToInstant(snowflake: string) {
	// https://discord.com/developers/docs/reference#snowflakes
	const milliseconds = BigInt(snowflake) >> 22n;
	return Temporal.Instant.fromEpochMilliseconds(
		Number(milliseconds) + DISCORD_EPOCH,
	);
}

const AGED_CRITERIA = 1000 * 60 * 60 * 24 * 30 * 3; // 3 months
export function userDiscordIdIsAged(user: { discordId: string | null }) {
	if (user.discordId === null) return false;

	if (user.discordId.length < DISCORD_ID_MIN_LENGTH) {
		logger.error("Invalid or missing discord id", {
			discordId: user.discordId,
		});

		return false;
	}

	const timestamp = snowflakeToInstant(user.discordId).epochMilliseconds;

	return Temporal.Now.instant().epochMilliseconds - timestamp > AGED_CRITERIA;
}

export function accountCreatedInTheLastSixMonths(discordId: string) {
	const timestamp = snowflakeToInstant(discordId).epochMilliseconds;

	return (
		Temporal.Now.instant().epochMilliseconds - timestamp <
		1000 * 60 * 60 * 24 * 30 * 6
	);
}
