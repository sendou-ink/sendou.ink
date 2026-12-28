import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { tournamentSharedCached } from "~/features/tournament-bracket/core/Tournament.server";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
} from "~/utils/Test";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import * as mutations from "./organization-mutations";
import * as queries from "./organization-queries";

const ORGANIZATION_PAGE_MUTATIONS = {
	archiveOrganization: mutations.archiveOrganization,
	unarchiveOrganization: mutations.unarchiveOrganization,
	deleteOrganization: mutations.deleteOrganization,
	leaveOrganization: mutations.leaveOrganization,
};

type OrganizationMutation = keyof typeof ORGANIZATION_PAGE_MUTATIONS;

/** Calls the mutation for the organization `slug` as `user`, its error toast or status returned as the `Response` it is. */
const orgPageMutation = (
	mutation: OrganizationMutation,
	{ user, slug }: { user: TestUser; slug: string },
) =>
	callMutationAnswer(() => ORGANIZATION_PAGE_MUTATIONS[mutation](slug), {
		user,
	});

const users = UserFactory.pool();
const orgAdminId = () => users.id(1);
const orgMemberId = () => users.id(2);

describe("organization page mutations", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(4);
	});

	test("archives an organization that has played a tournament", async () => {
		const org = await createOrg({ withPlayedTournament: true });

		await orgPageMutation("archiveOrganization", {
			user: "admin",
			slug: org.slug,
		});

		expect(await isArchived(org.slug)).toBe(true);
	});

	test("refuses to archive an organization without a finalized tournament", async () => {
		const org = await createOrg({ withPlayedTournament: false });
		await TournamentFactory.create({
			authorId: orgAdminId(),
			organizationId: org.id,
		});

		const response = await orgPageMutation("archiveOrganization", {
			user: "admin",
			slug: org.slug,
		});

		assertResponseErrored(response, "played a tournament");
		expect(await isArchived(org.slug)).toBe(false);
	});

	test("rejects archiving by the organization's own admin", async () => {
		const org = await createOrg({ withPlayedTournament: true });

		const response = await orgPageMutation("archiveOrganization", {
			user: orgAdminId(),
			slug: org.slug,
		});

		expect((response as Response).status).toBe(403);

		expect(await isArchived(org.slug)).toBe(false);
	});

	test("rejects unarchiving by the organization's own admin", async () => {
		const org = await createOrg({ withPlayedTournament: true });
		await TournamentOrganizationRepository.updateIsArchived(org.id, true);

		const response = await orgPageMutation("unarchiveOrganization", {
			user: orgAdminId(),
			slug: org.slug,
		});

		expect((response as Response).status).toBe(403);

		expect(await isArchived(org.slug)).toBe(true);
	});

	test("unarchives an organization", async () => {
		const org = await createOrg({ withPlayedTournament: true });
		await TournamentOrganizationRepository.updateIsArchived(org.id, true);

		await orgPageMutation("unarchiveOrganization", {
			user: "admin",
			slug: org.slug,
		});

		expect(await isArchived(org.slug)).toBe(false);
	});

	test.each([
		{
			why: "deleting by a site admin",
			mutation: "deleteOrganization" as const,
			actor: (): TestUser => "admin",
		},
		{
			why: "leaving by a member",
			mutation: "leaveOrganization" as const,
			actor: (): TestUser => orgMemberId(),
		},
	])("refuses $why while archived", async ({ mutation, actor }) => {
		const org = await createOrg({ withPlayedTournament: true });
		await TournamentOrganizationRepository.updateIsArchived(org.id, true);

		const response = await orgPageMutation(mutation, {
			user: actor(),
			slug: org.slug,
		});

		assertResponseErrored(response, "Organization is archived");
		const organization = await TournamentOrganizationRepository.findBySlug(
			org.slug,
		);
		expect(organization?.members.map((member) => member.id)).toContain(
			orgMemberId(),
		);
	});
});

describe("leaveOrganization", () => {
	const organizerId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	test("takes the organizer permissions of the organization's tournaments with it", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: orgAdminId() },
			{ members: [{ userId: organizerId(), role: "ORGANIZER" }] },
		);
		const tournament = await TournamentFactory.create({
			authorId: orgAdminId(),
			organizationId: org.id,
		});
		const isOrganizer = async () =>
			(await tournamentSharedCached(tournament.id)).isOrganizer({
				id: organizerId(),
			});
		expect(await isOrganizer()).toBe(true);

		await orgPageMutation("leaveOrganization", {
			user: organizerId(),
			slug: org.slug,
		});

		expect(await isOrganizer()).toBe(false);
	});
});

async function createOrg({
	withPlayedTournament,
}: {
	withPlayedTournament: boolean;
}) {
	const org = await TournamentOrganizationFactory.create(
		{ ownerId: orgAdminId() },
		{ members: [{ userId: orgMemberId(), role: "MEMBER" }] },
	);

	if (withPlayedTournament) {
		await TournamentFactory.createPlayed(
			{
				authorId: orgAdminId(),
				organizationId: org.id,
				minMembersPerTeam: 2,
			},
			{
				teamRosters: [
					[users.id(1), users.id(2)],
					[users.id(3), users.id(4)],
				],
				playedOut: "all",
			},
		);
	}

	return org;
}

async function isArchived(slug: string) {
	const organization = await TournamentOrganizationRepository.findBySlug(slug);

	return Boolean(organization?.isArchived);
}

describe("banUser and unbanUser", () => {
	const bannedUserId = () => users.id(3);

	beforeEach(async () => {
		await users.create(4);
	});

	const banUser = (user: TestUser, slug: string) =>
		callMutationAnswer(
			() =>
				mutations.banUser({
					organizationSlug: slug,
					userId: bannedUserId(),
					privateNote: "Toxic in chat",
				}),
			{ user },
		);

	const unbanUser = (user: TestUser, slug: string) =>
		callMutationAnswer(
			() =>
				mutations.unbanUser({ organizationSlug: slug, userId: bannedUserId() }),
			{ user },
		);

	test("bans a user by an admin of the organization", async () => {
		const org = await createOrg({ withPlayedTournament: false });

		await banUser(orgAdminId(), org.slug);

		expect(await bannedUsers(org.id)).toEqual([
			{ id: bannedUserId(), privateNote: "Toxic in chat" },
		]);
	});

	test("a ban and lifting it answer with the page's data, the banned users in it", async () => {
		const org = await createOrg({ withPlayedTournament: false });

		for (const change of [banUser, unbanUser]) {
			const response = await change(orgAdminId(), org.slug);

			expect(
				(response as unknown as Response).headers.get("X-Revalidate"),
			).toBe(queries.organizationDetails.key);
		}
	});

	test("rejects a ban by a member of the organization", async () => {
		const org = await createOrg({ withPlayedTournament: false });

		const response = await banUser(orgMemberId(), org.slug);

		expect((response as Response).status).toBe(403);
		expect(await bannedUsers(org.id)).toEqual([]);
	});

	test("lifts a ban by an admin of the organization", async () => {
		const org = await createOrg({ withPlayedTournament: false });
		await banUser(orgAdminId(), org.slug);

		await unbanUser(orgAdminId(), org.slug);

		expect(await bannedUsers(org.id)).toEqual([]);
	});

	test("rejects lifting a ban by a member of the organization", async () => {
		const org = await createOrg({ withPlayedTournament: false });
		await banUser(orgAdminId(), org.slug);

		const response = await unbanUser(orgMemberId(), org.slug);

		expect((response as Response).status).toBe(403);
		expect(await bannedUsers(org.id)).toHaveLength(1);
	});
});

async function bannedUsers(organizationId: number) {
	const rows =
		await TournamentOrganizationRepository.findAllBannedUsersByOrganizationId(
			organizationId,
		);

	return rows.map((row) => ({ id: row.id, privateNote: row.privateNote }));
}
