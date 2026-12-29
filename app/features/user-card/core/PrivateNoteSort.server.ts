/**
 * Ordering of the groups on a "looking" page by what the viewer has noted privately about their members. Done by the
 * page's query, as the notes otherwise reach the browser with the user cards, after the page is shown.
 */
import type { Tables } from "~/db/tables";
import * as UserCardRepository from "../UserCardRepository.server";

/**
 * Groups with a member of a positive note first and those with a member of a negative one last, whatever the notes on
 * the others. Keeps the order otherwise, a group whose members are hidden from the viewer counting as one without notes.
 */
export async function groups<T extends { members?: Array<{ id: number }> }>(
	groupsShown: T[],
): Promise<T[]> {
	const rosterFields = await UserCardRepository.findRosterFieldsByUserIds({
		userIds: groupsShown.flatMap((group) => memberIds(group)),
	});

	const score = (group: T) =>
		sentimentScore(
			memberIds(group).map((userId) => rosterFields(userId).noteSentiment),
		);

	return groupsShown.toSorted((a, b) => score(b) - score(a));
}

function memberIds(group: { members?: Array<{ id: number }> }) {
	return (group.members ?? []).map((member) => member.id);
}

function sentimentScore(
	sentiments: Array<Tables["PrivateUserNote"]["sentiment"] | null>,
) {
	if (sentiments.includes("NEGATIVE")) return -1;

	return sentiments.includes("POSITIVE") ? 1 : 0;
}
