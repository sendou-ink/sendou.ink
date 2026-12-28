import { GET } from "@solidjs/web/server-functions";
import * as v from "valibot";
import * as UserCardRepository from "../UserCardRepository.server";
import { MAX_USER_CARDS_PER_CALL } from "../user-card-constants";

const userIdsSchema = v.pipe(
	v.array(v.pipe(v.number(), v.integer(), v.minValue(1))),
	v.maxLength(MAX_USER_CARDS_PER_CALL),
);

const readUserCards = async (userIds: number[]) => {
	"use server";
	const parsedUserIds = v.parse(userIdsSchema, userIds);

	return (
		await UserCardRepository.findAllByUserIdsCached({
			userIds: parsedUserIds,
		})
	).userCards;
};

/**
 * The cards of `userIds` keyed by user id (an unknown user has none), for the tab's `UserCardsProvider`. Without
 * friend codes, which a page adds where it may show them.
 */
export const userCards = GET(readUserCards);

/** The server function of {@link userCards}, which the ban check lets a banned user call. */
export const USER_CARDS_FUNCTION = readUserCards;
