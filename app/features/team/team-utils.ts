import type { Tables } from "~/db/tables";
import type {
	MemberRole,
	MemberRoleType,
} from "~/features/team/team-constants";
import { isSupporter } from "~/modules/permissions/utils";
import { isAfter, isBefore } from "~/utils/dates";
import { SHORT_NANOID_LENGTH } from "~/utils/id";
import { mySlugify } from "~/utils/slugify";
import type * as TeamRepository from "./TeamRepository.server";
import { NON_PLAYER_TEAM_ROLES, TEAM } from "./team-constants";

/**
 * The team's URL slug, made from its name. A name with no Latin letters or digits (e.g. one written in
 * Japanese) keeps its own letters and digits, an empty slug meaning the name has none at all.
 */
export function teamCustomUrl(name: string) {
	const normalizedName = name.normalize("NFKC");

	return (
		mySlugify(name) ||
		mySlugify(normalizedName) ||
		normalizedName
			.toLowerCase()
			.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
			.replace(/^-+|-+$/g, "")
	);
}

export function isTeamOwner({
	team,
	user,
}: {
	team: TeamRepository.findByCustomUrl;
	user?: { id: number };
}) {
	if (!user) return false;

	return team.members.some((member) => member.isOwner && member.id === user.id);
}

export function isTeamMember({
	team,
	user,
}: {
	team: TeamRepository.findByCustomUrl;
	user?: { id: number };
}) {
	if (!user) return false;

	return team.members.some((member) => member.id === user.id);
}

export function isTeamFull(team: TeamRepository.findByCustomUrl) {
	return team.members.length >= TEAM.MAX_MEMBER_COUNT;
}

type InviteCodeValidation =
	| "SHORT_CODE"
	| "INVITE_CODE_WRONG"
	| "TEAM_FULL"
	| "ALREADY_JOINED"
	| "REACHED_TEAM_COUNT_LIMIT"
	| "VALID";

/** Whether the user can join the team with the invite code, or why not. */
export function validateInviteCode({
	inviteCode,
	realInviteCode,
	team,
	user,
	reachedTeamCountLimit,
}: {
	inviteCode: string;
	realInviteCode: string;
	team: TeamRepository.findByCustomUrl;
	user?: { id: number };
	reachedTeamCountLimit: boolean;
}): InviteCodeValidation {
	if (inviteCode.length !== SHORT_NANOID_LENGTH) {
		return "SHORT_CODE";
	}
	if (inviteCode !== realInviteCode) {
		return "INVITE_CODE_WRONG";
	}
	if (isTeamFull(team)) {
		return "TEAM_FULL";
	}
	if (isTeamMember({ team, user })) {
		return "ALREADY_JOINED";
	}
	if (reachedTeamCountLimit) {
		return "REACHED_TEAM_COUNT_LIMIT";
	}

	return "VALID";
}

export function canAddCustomizedColors(team: {
	members: { patronTier: number | null }[];
}) {
	return team.members.some(isSupporter);
}

export function maxTeamCount(user: { patronTier: number | null }) {
	return isSupporter(user)
		? TEAM.MAX_TEAM_COUNT_PATRON
		: TEAM.MAX_TEAM_COUNT_NON_PATRON;
}

/** Who becomes owner after the current one leaves. */
export function resolveNewOwner(
	members: Array<{
		id: number;
		username: string;
		isOwner: number;
		isManager: number;
	}>,
) {
	const managers = members.filter((m) => m.isManager && !m.isOwner);
	if (managers.length > 0) {
		return managers.sort((a, b) => a.id - b.id)[0];
	}

	const regularMembers = members.filter((m) => !m.isOwner);
	if (regularMembers.length > 0) {
		return regularMembers.sort((a, b) => a.id - b.id)[0];
	}

	return null;
}

/**
 * Custom roles use their explicit `roleType`, predefined ones derive from {@link NON_PLAYER_TEAM_ROLES}.
 * `null` without a role (callers treat as a player).
 */
export function getMemberRoleType(member: {
	role: MemberRole | null;
	roleType: MemberRoleType | null;
}): MemberRoleType | null {
	if (member.roleType) return member.roleType;
	if (!member.role) return null;
	return NON_PLAYER_TEAM_ROLES.includes(member.role) ? "OTHER" : "PLAYER";
}

/** Participants of the result who were neither a current member nor a member at the time of the result. */
export function subsOfResult<T extends { id: number }>(
	result: { participants: Array<T>; startsAt: Temporal.Instant },
	members: Array<Pick<Tables["TeamMember"], "userId" | "createdAt" | "leftAt">>,
) {
	const currentMembers = members.filter((member) => !member.leftAt);
	const pastMembers = members.filter((member) => member.leftAt);

	const subs = result.participants.reduce((acc: Array<T>, cur) => {
		if (currentMembers.some((member) => member.userId === cur.id)) return acc;
		if (
			pastMembers.some(
				(member) =>
					member.userId === cur.id &&
					isBefore(member.createdAt, result.startsAt) &&
					member.leftAt &&
					isAfter(member.leftAt, result.startsAt),
			)
		) {
			return acc;
		}

		acc.push(cur);

		return acc;
	}, []);

	return subs;
}
