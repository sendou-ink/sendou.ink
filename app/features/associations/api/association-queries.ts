import { query } from "@solidjs/router";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import { notFound } from "~/utils/http-errors.server";
import { inviteCode as inviteCodeSchema } from "~/utils/schema";
import type { NoArgsQueryData } from "~/utils/types";
import * as AssociationRepository from "../AssociationRepository.server";

export type OwnAssociation = NoArgsQueryData<typeof ownAssociations>[number];

/**
 * The associations the viewer is in with their members, the invite code of those whose invite link they manage and
 * how many upcoming scrim posts and lobbies are limited to those they manage.
 */
export const ownAssociations = query(async () => {
	"use server";

	const user = requireUser();

	const associations = await AssociationRepository.findAllWithMembersByUserId(
		user.id,
	);

	const associationsWithManagerData: Array<
		(typeof associations)[number] & {
			inviteCode: string | undefined;
			upcomingLimitedContentCount: number | undefined;
		}
	> = [];
	for (const association of associations) {
		associationsWithManagerData.push({
			...association,
			inviteCode: association.permissions.MANAGE_INVITE_LINK.includes(user.id)
				? await AssociationRepository.findInviteCodeById(association.id)
				: undefined,
			upcomingLimitedContentCount: association.permissions.MANAGE.includes(
				user.id,
			)
				? await AssociationRepository.countUpcomingContentLimitedTo(
						association.id,
					)
				: undefined,
		});
	}

	return associationsWithManagerData;
}, "ownAssociations");

/** What the invite code of the page's URL leads to: the association to join, `null` for one the viewer is already in. */
export const associationInvite = query(async (inviteCode: string | null) => {
	"use server";

	const user = requireUser();

	if (inviteCode === null) return { isInvalid: false, toJoin: null };

	const parsedInviteCode = v.safeParse(inviteCodeSchema, inviteCode);
	if (!parsedInviteCode.success) notFound();

	const association = await AssociationRepository.findByInviteCode(
		parsedInviteCode.output,
	);
	if (!association) return { isInvalid: true, toJoin: null };

	const isAlreadyMember = association.members.some(
		(member) => member.id === user.id,
	);

	return {
		isInvalid: false,
		toJoin: isAlreadyMember
			? null
			: { name: association.name, inviteCode: parsedInviteCode.output },
	};
}, "associationInvite");
