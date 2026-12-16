import type { UserMapModePreferences } from "~/db/tables-json";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import {
	type MemberRole,
	type MemberRoleType,
	TEAM,
} from "~/features/team/team-constants";
import { invariant } from "~/utils/invariant";
import { actAs } from "../core/actAs";
import { defineFactory } from "../core/defineFactory";
import * as ImageFactory from "./ImageFactory";

type InsertArgs = Omit<
	Parameters<typeof TeamRepository.insert>[0],
	"ownerUserId"
> & {
	/** The team's members, the first of them its owner. */
	memberUserIds: number[];
};

type Options = {
	/** Gives the team a logo, submitted by its owner the way one is in production. */
	hasAvatar?: boolean;
	/** Filename of the logo; one seeded to the local image storage renders in dev. */
	avatarUrl?: string;
	/** An existing image as the logo, e.g. an unvalidated one waiting for approval. */
	avatarImgId?: number;
	/** An existing image as the banner. */
	bannerImgId?: number;
	/** SendouQ map & mode preferences, saved as the team edit page saves them. */
	mapModePreferences?: UserMapModePreferences;
	/** Roles of the members, keyed by user id, saved as the roster page saves them. Members left out keep none. */
	roles?: Record<number, MemberRole | CustomRole>;
	/** Members who may edit the team like the owner does, saved as the roster page saves them. */
	managerUserIds?: number[];
	/** Bio, tag and Bluesky handle, saved as the team edit page saves them. */
	profile?: Partial<Pick<UpdateArgs, "bio" | "tag" | "bsky">>;
};

type UpdateArgs = Parameters<typeof TeamRepository.update>[0];

type CustomRole = { customRole: string; roleType: MemberRoleType };

/** First of `memberUserIds` is the owner, the rest join like in production (within the non-patron team limit). */
export const { create } = defineFactory({
	defaults: ({ seq }) => ({
		name: `Team ${seq}`,
		isMainTeam: true,
	}),
	insert: async ({ memberUserIds, ...args }: InsertArgs) => {
		const [ownerUserId, ...otherMemberUserIds] = memberUserIds;
		invariant(ownerUserId, "A team needs at least an owner");

		const team = await TeamRepository.insert({ ...args, ownerUserId });

		for (const userId of otherMemberUserIds) {
			await actAs(userId, () =>
				TeamRepository.insertOwnMembership({
					teamId: team.id,
					maxTeamsAllowed: TEAM.MAX_TEAM_COUNT_NON_PATRON,
				}),
			);
		}

		return { ...team, name: args.name, ownerUserId, memberUserIds };
	},
	applyOptions: async (
		team,
		{
			hasAvatar,
			avatarUrl,
			avatarImgId,
			bannerImgId,
			mapModePreferences,
			roles,
			managerUserIds,
			profile,
		}: Options,
	) => {
		if (roles || managerUserIds) {
			await TeamRepository.updateRoster({
				teamId: team.id,
				members: team.memberUserIds.map((userId, index) => ({
					userId,
					...roleColumns(roles?.[userId]),
					isManager: managerUserIds?.includes(userId) ?? false,
					order: index,
				})),
				kickedUserIds: [],
			});
		}

		if (mapModePreferences) {
			await TeamRepository.updateMapModePreferences({
				id: team.id,
				mapModePreferences,
			});
		}

		if (!hasAvatar && !avatarUrl && !avatarImgId && !bannerImgId && !profile) {
			return;
		}

		const image =
			hasAvatar || avatarUrl
				? await ImageFactory.create(
						avatarUrl
							? { submitterUserId: team.ownerUserId, url: avatarUrl }
							: { submitterUserId: team.ownerUserId },
						{ isValidated: true },
					)
				: null;

		// the team edit page saves the whole profile at once; the rest is still empty on a fresh insert
		await TeamRepository.update({
			id: team.id,
			name: team.name,
			bio: profile?.bio ?? null,
			bsky: profile?.bsky ?? null,
			tag: profile?.tag ?? null,
			avatarImgId: image?.id ?? avatarImgId ?? null,
			bannerImgId: bannerImgId ?? null,
		});
	},
});

function roleColumns(role: MemberRole | CustomRole | undefined) {
	if (typeof role === "object") return { role: null, ...role };

	return { role: role ?? null, customRole: null, roleType: null };
}
