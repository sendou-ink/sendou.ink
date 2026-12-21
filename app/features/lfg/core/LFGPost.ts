/**
 * The rules of an LFG post. Its type says who is looking for what: a post of a team type is made
 * for the author's main team and shows the members the author picked, a coaching offer is about the author alone and leaves their play
 * out. A user keeps one post per type, and a post expires when its author has not bumped it for
 * `LFG.POST_FRESHNESS_DAYS`.
 */

import { add, sub } from "date-fns";
import type { TierName } from "~/features/mmr/mmr-constants";
import { compareTwoTiers } from "~/features/mmr/mmr-utils";
import { LFG, type LFGType } from "../lfg-constants";

const TEAM_TYPES: LFGType[] = [
	"TEAM_FOR_COACH",
	"TEAM_FOR_PLAYER",
	"TEAM_FOR_SCRIM",
];
const BUMP_REMINDER_DAYS = 7;

/** Whether a post of the type is made for the author's main team, which is attached to it and shown with its members. */
export function isTeamType(type: LFGType) {
	return TEAM_TYPES.includes(type);
}

/** The team members a team post shows, in team order: its author, who is always shown as the team's contact, and the teammates they picked who are on the team. */
export function shownTeamMemberIds({
	authorId,
	pickedIds,
	teamMemberIds,
}: {
	authorId: number;
	pickedIds: number[];
	/** Every member of the team, in team order. */
	teamMemberIds: number[];
}) {
	return teamMemberIds.filter(
		(memberId) => memberId === authorId || pickedIds.includes(memberId),
	);
}

/** Whether a post of the type offers coaching: the author's weapons and tier say nothing about it, so they are not shown, it can't be limited to a plus tier and the weapon and tier filters never match it. */
export function isCoachingOffer(type: LFGType) {
	return type === "COACH_FOR_TEAM";
}

/** Types the user can pick on the post form: the ones they don't have a post of yet, team types only when they have a main team. A post being edited keeps its own type. */
export function availableTypes({
	hasTeam,
	ownPostTypes,
	editedPostType,
}: {
	hasTeam: boolean;
	ownPostTypes: LFGType[];
	editedPostType: LFGType | null;
}) {
	return LFG.types.filter(
		(type) =>
			(hasTeam || !isTeamType(type)) &&
			(!ownPostTypes.includes(type) || type === editedPostType),
	);
}

/** The plus tier a post is limited to, `null` for everyone. Only plus members can limit a post, to their own tier or a lower one: a better tier asked for (e.g. by a member who dropped a tier since the post was made) is lowered to their own. */
export function plusTierVisibility({
	requested,
	authorPlusTier,
	type,
}: {
	requested: number | null;
	authorPlusTier: number | null;
	type: LFGType;
}) {
	if (requested === null || authorPlusTier === null || isCoachingOffer(type)) {
		return null;
	}

	return Math.max(requested, authorPlusTier);
}

/** Whether the author should be reminded to bump the post: from a week before it expires on, an expired post included. */
export function needsBump(updatedAt: Date, now = new Date()) {
	const expiresAt = add(updatedAt, { days: LFG.POST_FRESHNESS_DAYS });

	return now >= sub(expiresAt, { days: BUMP_REMINDER_DAYS });
}

/** Whether the post has gone unbumped for so long that it is hidden from everyone but its author. */
export function isExpired(updatedAt: Date, now = new Date()) {
	return now >= add(updatedAt, { days: LFG.POST_FRESHNESS_DAYS });
}

/**
 * Whether a post matches the min and max tier filters, given every accurate SendouQ tier its
 * participants (the author and the team's members) have this season or the previous one: one at
 * `minTier` or better and one, not necessarily the same, at `maxTier` or worse. A filter left
 * `null` matches anything, but a post without any tier matches neither, nor does a coaching offer.
 */
export function isInTierRange(
	{ type, participantTiers }: { type: LFGType; participantTiers: TierName[] },
	{ minTier, maxTier }: { minTier: TierName | null; maxTier: TierName | null },
) {
	if (isCoachingOffer(type) || participantTiers.length === 0) return false;

	const matchesMinTier =
		minTier === null ||
		participantTiers.some((tier) => compareTwoTiers(tier, minTier) <= 0);
	const matchesMaxTier =
		maxTier === null ||
		participantTiers.some((tier) => compareTwoTiers(tier, maxTier) >= 0);

	return matchesMinTier && matchesMaxTier;
}
