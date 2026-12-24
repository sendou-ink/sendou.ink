"use server";

import { redirect, reload } from "@solidjs/web";
import * as v from "valibot";
import * as lobbyQueries from "~/features/lobbies/api/lobby-queries";
import * as scrimPostQueries from "~/features/scrims/api/scrim-post-queries";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { LimitReachedError } from "~/utils/errors";
import {
	badRequestIfFalsy,
	errorToast,
	errorToastIfFalsy,
	successToast,
} from "~/utils/remix.server";
import { id, inviteCode as inviteCodeSchema } from "~/utils/schema";
import * as AssociationRepository from "../AssociationRepository.server";
import { ASSOCIATION } from "../associations-constants";
import { createNewAssociationSchema } from "../associations-schemas";
import { associationsPage } from "../associations-urls";
import * as Association from "../core/Association";
import * as queries from "./association-queries";

/** What shows the associations the viewer is in, or posts limited to them. */
const OWN_ASSOCIATIONS_KEYS = [
	queries.ownAssociations.key,
	queries.associationInvite.key,
	scrimPostQueries.scrimPosts.key,
	scrimPostQueries.scrimFilters.key,
	scrimPostQueries.scrimPostForm.key,
	lobbyQueries.lobbies.key,
	lobbyQueries.lobbyForm.key,
];

const associationMemberSchema = v.object({ associationId: id, userId: id });

/** Creates an association with the user as its admin and goes to the associations page. */
export const createAssociation = defineFormMutation(
	createNewAssociationSchema,
	async (values, { user }) => {
		try {
			await AssociationRepository.insert({
				name: values.name,
				userId: user.id,
			});
		} catch (error) {
			if (error instanceof LimitReachedError) {
				return fieldErrors({ name: "forms:errors.maxAssociationsReached" });
			}
			throw error;
		}

		return redirect(associationsPage(), { revalidate: OWN_ASSOCIATIONS_KEYS });
	},
);

/** Joins the association the invite code is of. */
export const joinAssociation = defineMutation(
	inviteCodeSchema,
	async (inviteCode, { user }) => {
		const associationToJoin = badRequestIfFalsy(
			await AssociationRepository.findByInviteCode(inviteCode),
		);
		errorToastIfFalsy(
			associationToJoin.members.every((member) => member.id !== user.id),
			"You are already a member of this association",
			{ revalidate: OWN_ASSOCIATIONS_KEYS },
		);
		errorToastIfFalsy(
			associationToJoin.members.length <
				ASSOCIATION.MAX_ASSOCIATION_MEMBER_COUNT,
			"Association is full",
		);

		try {
			await AssociationRepository.insertMember({
				userId: user.id,
				associationId: associationToJoin.id,
			});
		} catch (error) {
			if (error instanceof LimitReachedError) {
				errorToast("You have reached the maximum number of associations");
			}
			throw error;
		}

		return reload({ revalidate: OWN_ASSOCIATIONS_KEYS });
	},
);

/** Leaves the association, its oldest starred member taking over when the user is the admin. */
export const leaveAssociation = defineMutation(
	id,
	async (associationId, { user }) => {
		const association = await findAssociation(associationId);

		const isAdmin = association.permissions.MANAGE.includes(user.id);
		const newAdmin = isAdmin
			? Association.resolveNewAdmin(association.members)
			: null;

		errorToastIfFalsy(
			!isAdmin || newAdmin,
			"You cannot leave an association you manage without a starred member to take over",
		);

		await AssociationRepository.deleteMember({
			userId: user.id,
			associationId,
			newAdminUserId: newAdmin?.id,
		});

		return successToast("Left association", {
			revalidate: OWN_ASSOCIATIONS_KEYS,
		});
	},
);

/** Deletes the association, by its admin. */
export const deleteAssociation = defineMutation(id, async (associationId) => {
	await requireAssociationPermission(associationId, "MANAGE");

	errorToastIfFalsy(
		await AssociationRepository.deleteById(associationId),
		"Can't delete the association while upcoming scrim posts or open lobbies are limited to it",
		{ revalidate: [queries.ownAssociations.key] },
	);

	return reload({ revalidate: OWN_ASSOCIATIONS_KEYS });
});

/** Replaces the association's invite code, by its admin or a starred member. */
export const refreshInviteCode = defineMutation(id, async (associationId) => {
	await requireAssociationPermission(associationId, "MANAGE_INVITE_LINK");

	await AssociationRepository.refreshInviteCode(associationId);

	return successToast("Invite code reset", {
		revalidate: OWN_ASSOCIATIONS_KEYS,
	});
});

/** Removes a member from the association. */
export const removeMember = defineMutation(
	associationMemberSchema,
	async ({ associationId, userId }) => {
		const association = await findAssociation(associationId);
		const memberToRemove = badRequestIfFalsy(
			association.members.find((member) => member.id === userId),
		);

		requirePermission(memberToRemove, "REMOVE");

		await AssociationRepository.deleteMember({ userId, associationId });

		return reload({ revalidate: [queries.ownAssociations.key] });
	},
);

/** Stars a member of the association or takes the star away, by its admin. */
export const setIsManager = defineMutation(
	v.object({ ...associationMemberSchema.entries, isManager: v.boolean() }),
	async ({ associationId, userId, isManager }) => {
		const association = await requireAssociationPermission(
			associationId,
			"MANAGE",
		);

		errorToastIfFalsy(
			association.members.some(
				(member) => member.id === userId && member.role !== "ADMIN",
			),
			"Not a member of the association",
			{ revalidate: [queries.ownAssociations.key] },
		);

		await AssociationRepository.updateMemberRole({
			associationId,
			userId,
			role: isManager ? "MANAGER" : "MEMBER",
		});

		return reload({ revalidate: [queries.ownAssociations.key] });
	},
);

async function findAssociation(associationId: number) {
	return badRequestIfFalsy(await AssociationRepository.findById(associationId));
}

async function requireAssociationPermission(
	associationId: number,
	permission: "MANAGE" | "MANAGE_INVITE_LINK",
) {
	const association = await findAssociation(associationId);

	requirePermission(association, permission);

	return association;
}
