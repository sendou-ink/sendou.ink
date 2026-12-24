"use server";

import { redirect, reload } from "@solidjs/web";
import * as v from "valibot";
import * as Badges from "~/features/badges/core/Badges.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as rootQueries from "~/features/layout/api/root-queries";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { logger } from "~/utils/logger";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { mySlugify } from "~/utils/urls";
import * as OrganizationBan from "../core/OrganizationBan";
import { refreshTentativeTiersCache } from "../core/tentativeTiers.server";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import { TOURNAMENT_ORGANIZATION } from "../tournament-organization-constants";
import {
	banUserFormSchema,
	organizationEditFormSchema,
	updateIsEstablishedSchema,
} from "../tournament-organization-schemas";
import { newOrganizationSchemaServer } from "../tournament-organization-schemas.server";
import { tournamentOrganizationPage } from "../tournament-organization-urls";
import { organizationBySlug } from "../tournament-organization-utils.server";
import * as queries from "./organization-queries";

const ORGANIZATION_PAGE_KEYS = [
	queries.organizationDetails.key,
	queries.organizationEvents.key,
	queries.organizationSeries.key,
	queries.organizationBannedUsers.key,
];

/** Where a member's organizations show: the top nav's menu and a widget of their user page. */
const ORGANIZATIONS_LISTED_KEYS = [
	rootQueries.layoutData.key,
	userPageQueries.userWidgets.key,
];

const slugSchema = v.pipe(v.string(), v.minLength(1));

/** Creates an organization owned by the user, a tournament adder, and goes to its page. */
export const createOrganization = defineFormMutation(
	newOrganizationSchemaServer,
	async (values, { user }) => {
		requireRole("TOURNAMENT_ADDER");

		const orgCount =
			await TournamentOrganizationRepository.countOrganizationsByUserId(
				user.id,
			);

		errorToastIfFalsy(
			orgCount < TOURNAMENT_ORGANIZATION.MAX_MEMBER_OF_COUNT,
			`You are already a member of ${TOURNAMENT_ORGANIZATION.MAX_MEMBER_OF_COUNT} organizations. Leave one before creating a new one.`,
		);

		const org = await TournamentOrganizationRepository.insert({
			name: values.name,
			ownerId: user.id,
		});

		return redirect(
			tournamentOrganizationPage({ organizationSlug: org.slug }),
			{
				revalidate: [...ORGANIZATION_PAGE_KEYS, ...ORGANIZATIONS_LISTED_KEYS],
			},
		);
	},
);

/** Saves the edit form of the organization, by one of its admins, and goes to its page (the slug follows the name). */
export const editOrganization = defineFormMutation(
	organizationEditFormSchema,
	async (values, { user }) => {
		const organization = await organizationBySlug(values.organizationSlug);

		requirePermission(organization, "EDIT");

		const data = await resolveImageFields({
			schema: organizationEditFormSchema,
			data: values,
			isCurrentImgId: (imgId) => imgId === organization.avatarImgId,
		});

		if (
			!data.members.some(
				(member) => member.userId === user.id && member.role === "ADMIN",
			)
		) {
			return fieldErrors({ members: "org:edit.form.errors.noUnadmin" });
		}

		const duplicateOrganization =
			await TournamentOrganizationRepository.findBySlug(mySlugify(data.name));
		if (duplicateOrganization && duplicateOrganization.id !== organization.id) {
			return fieldErrors({ name: "forms:errors.duplicateOrgName" });
		}

		const attachableBadgeIds = new Set(
			(
				await Badges.attachable({
					managerIds: organization.members.map((member) => member.id),
					attached: organization.badges,
				})
			).map((badge) => badge.id),
		);
		errorToastIfFalsy(
			data.badges.every((badgeId) => attachableBadgeIds.has(badgeId)),
			"Only badges a member of the organization manages can be attached",
		);

		const socials = data.socials.filter((s) => s.length > 0);

		const newOrganization = await TournamentOrganizationRepository.update({
			id: organization.id,
			name: data.name,
			description: data.description,
			socials: socials.length > 0 ? socials : null,
			helpdeskWebhookUrl: data.helpdeskWebhookUrl,
			avatarImgId: data.logo,
			members: data.members,
			series: data.series.map(({ seriesId, ...series }) => ({
				...series,
				id: seriesId,
			})),
			badges: data.badges,
		});

		await clearMemberCaches(organization.id);

		// which tournaments belong to which series may have changed
		await refreshTentativeTiersCache();

		return redirect(
			tournamentOrganizationPage({ organizationSlug: newOrganization.slug }),
			{
				revalidate: [
					...ORGANIZATION_PAGE_KEYS,
					...ORGANIZATIONS_LISTED_KEYS,
					queries.organizationEditForm.key,
				],
			},
		);
	},
);

/** Bans a user from the organization's events, or updates their ban, by one of its admins. */
export const banUser = defineFormMutation(
	banUserFormSchema,
	async (values, { user }) => {
		const organization = await activeOrganization(values.organizationSlug);

		requirePermission(organization, "BAN");

		const allBannedUsers =
			await TournamentOrganizationRepository.findAllBannedUsersByOrganizationId(
				organization.id,
			);
		const currentlyBannedUsers = allBannedUsers.filter((bannedUser) =>
			OrganizationBan.isActive(bannedUser),
		);

		if (
			currentlyBannedUsers.length >= TOURNAMENT_ORGANIZATION.MAX_BANNED_USERS
		) {
			errorToast(
				`Organization cannot ban more than ${TOURNAMENT_ORGANIZATION.MAX_BANNED_USERS} users`,
			);
		}

		await TournamentOrganizationRepository.upsertBannedUser({
			organizationId: organization.id,
			userId: values.userId,
			privateNote: values.privateNote,
			expiresAt: values.expiresAt
				? dateToDatabaseTimestamp(values.expiresAt)
				: null,
		});

		logger.info(
			`User banned: organization=${organization.name} (${organization.id}), userId=${values.userId}, banned by userId=${user.id}`,
		);

		return reload({ revalidate: [queries.organizationBannedUsers.key] });
	},
);

/** Lifts the organization's ban of a user, by one of its admins. */
export const unbanUser = defineMutation(
	v.object({ organizationSlug: slugSchema, userId: id }),
	async ({ organizationSlug, userId }, { user }) => {
		const organization = await activeOrganization(organizationSlug);

		requirePermission(organization, "BAN");

		await TournamentOrganizationRepository.unbanUser({
			organizationId: organization.id,
			userId,
		});

		logger.info(
			`User unbanned: organization=${organization.name} (${organization.id}), userId=${userId}, unbanned by userId=${user.id}`,
		);

		return reload({ revalidate: [queries.organizationBannedUsers.key] });
	},
);

/** Sets whether the organization counts as established, by a site admin. */
export const updateIsEstablished = defineFormMutation(
	updateIsEstablishedSchema,
	async (values, { user }) => {
		const organization = await activeOrganization(values.organizationSlug);

		requireRole("ADMIN");

		await TournamentOrganizationRepository.updateIsEstablished(
			organization.id,
			values.isEstablished,
		);

		logger.info(
			`Organization isEstablished updated: organization=${organization.name} (${organization.id}), isEstablished=${values.isEstablished}, updated by userId=${user.id}`,
		);

		return reload({ revalidate: [queries.organizationDetails.key] });
	},
);

/** Removes the user from the organization's members, unless they are its only admin. */
export const leaveOrganization = defineMutation(
	slugSchema,
	async (slug, { user }) => {
		const organization = await activeOrganization(slug);

		const member = organization.members.find((m) => m.id === user.id);
		errorToastIfFalsy(member, "You are not a member of this organization", {
			revalidate: ORGANIZATION_PAGE_KEYS,
		});

		const adminCount = organization.members.filter(
			(m) => m.role === "ADMIN",
		).length;
		if (member.role === "ADMIN" && adminCount === 1) {
			errorToast("Cannot leave as the sole admin of the organization");
		}

		await TournamentOrganizationRepository.deleteOwnMembership(organization.id);
		await clearMemberCaches(organization.id);

		logger.info(
			`User left organization: organization=${organization.name} (${organization.id}), userId=${user.id}`,
		);

		return reload({
			revalidate: [
				...ORGANIZATION_PAGE_KEYS,
				...ORGANIZATIONS_LISTED_KEYS,
				queries.organizationEditForm.key,
			],
		});
	},
);

/** Deletes the organization, by a site admin, and goes to the front page (the top nav's menu lists the viewer's organizations). */
export const deleteOrganization = defineMutation(
	slugSchema,
	async (slug, { user }) => {
		const organization = await activeOrganization(slug);

		requireRole("ADMIN");

		await TournamentOrganizationRepository.deleteById(organization.id);

		logger.info(
			`Organization deleted: organization=${organization.name} (${organization.id}), deleted by userId=${user.id}`,
		);

		return redirect("/", {
			revalidate: ORGANIZATIONS_LISTED_KEYS,
		});
	},
);

/** Archives the organization, by a site admin: its page only shows its name until unarchived. */
export const archiveOrganization = defineMutation(
	slugSchema,
	async (slug, { user }) => {
		const organization = await activeOrganization(slug);

		requireRole("ADMIN");

		errorToastIfFalsy(
			await TournamentOrganizationRepository.hasPlayedTournament(
				organization.id,
			),
			"Only an organization that has played a tournament can be archived",
		);

		await TournamentOrganizationRepository.updateIsArchived(
			organization.id,
			true,
		);

		logger.info(
			`Organization archived: organization=${organization.name} (${organization.id}), archived by userId=${user.id}`,
		);

		return reload({
			revalidate: [...ORGANIZATION_PAGE_KEYS, ...ORGANIZATIONS_LISTED_KEYS],
		});
	},
);

/** Brings an archived organization back, by a site admin. */
export const unarchiveOrganization = defineMutation(
	slugSchema,
	async (slug, { user }) => {
		const organization = await organizationBySlug(slug, {
			allowArchived: true,
		});

		requireRole("ADMIN");

		await TournamentOrganizationRepository.updateIsArchived(
			organization.id,
			false,
		);

		logger.info(
			`Organization unarchived: organization=${organization.name} (${organization.id}), unarchived by userId=${user.id}`,
		);

		return reload({
			revalidate: [...ORGANIZATION_PAGE_KEYS, ...ORGANIZATIONS_LISTED_KEYS],
		});
	},
);

/** The organization with the `slug`, an error toast when it is archived (only unarchiving works on one). */
async function activeOrganization(slug: string) {
	const organization = await organizationBySlug(slug, { allowArchived: true });

	if (organization.isArchived) {
		errorToast("Organization is archived", {
			revalidate: ORGANIZATION_PAGE_KEYS,
		});
	}

	return organization;
}

/** Clears what is cached by who the organization's members are: whose tournaments the front page shows as theirs and the permissions of its running and upcoming ones. */
async function clearMemberCaches(organizationId: number) {
	ShowcaseTournaments.clearParticipationInfoMap();

	for (const tournament of await TournamentOrganizationRepository.findAllUnfinalizedEvents(
		organizationId,
	)) {
		clearTournamentDataCache(tournament.id);
	}
}
