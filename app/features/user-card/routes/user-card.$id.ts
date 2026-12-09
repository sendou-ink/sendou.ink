import type { LoaderFunctionArgs } from "react-router";
import { type SerializeFrom, skipPlainRevalidation } from "~/utils/remix";
import { parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as UserCardRepository from "../UserCardRepository.server";
import type { UserCardData } from "../user-card-types";

export type UserCardLoaderData = SerializeFrom<typeof loader>;

export const shouldRevalidate = skipPlainRevalidation;

/**
 * One user's card, lazy-loaded when a `UserCard` with `loadOnOpen` opens where no route loader
 * provides it (the chat). `null` for an unknown user so the fetcher never throws to the page.
 */
export const loader = async ({
	params,
}: LoaderFunctionArgs): Promise<{ card: UserCardData | null }> => {
	const { id: userId } = parseParams({ params, schema: idObject });

	const { userCards } = await UserCardRepository.findAllByUserIdsCached({
		userIds: [userId],
	});

	return { card: userCards[userId] ?? null };
};
