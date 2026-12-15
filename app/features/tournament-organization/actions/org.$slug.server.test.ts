import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	assertResponseErrored,
	type TestUser,
	wrappedAction,
} from "~/utils/Test";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import type { orgPageActionSchema } from "../tournament-organization-schemas";
import { action } from "./org.$slug.server";

const orgPageAction = wrappedAction<typeof orgPageActionSchema>({ action });

const users = UserFactory.pool();
const orgAdminId = () => users.id(1);
const orgMemberId = () => users.id(2);

const FORBIDDEN = "Response thrown with status code: 403";

describe("action", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(4);
	});

	test("archives an organization that has played a tournament", async () => {
		const org = await createOrg({ withPlayedTournament: true });

		await orgPageAction(
			{ _action: "ARCHIVE_ORGANIZATION" },
			{ user: "admin", params: { slug: org.slug } },
		);

		expect(await isArchived(org.slug)).toBe(true);
	});

	test("refuses to archive an organization without a finalized tournament", async () => {
		const org = await createOrg({ withPlayedTournament: false });
		await TournamentFactory.create({
			authorId: orgAdminId(),
			organizationId: org.id,
		});

		const response = await orgPageAction(
			{ _action: "ARCHIVE_ORGANIZATION" },
			{ user: "admin", params: { slug: org.slug } },
		);

		assertResponseErrored(response, "played a tournament");
		expect(await isArchived(org.slug)).toBe(false);
	});

	test("rejects archiving by the organization's own admin", async () => {
		const org = await createOrg({ withPlayedTournament: true });

		await expect(
			orgPageAction(
				{ _action: "ARCHIVE_ORGANIZATION" },
				{ user: orgAdminId(), params: { slug: org.slug } },
			),
		).rejects.toThrow(FORBIDDEN);

		expect(await isArchived(org.slug)).toBe(false);
	});

	test("rejects unarchiving by the organization's own admin", async () => {
		const org = await createOrg({ withPlayedTournament: true });
		await TournamentOrganizationRepository.updateIsArchived(org.id, true);

		await expect(
			orgPageAction(
				{ _action: "UNARCHIVE_ORGANIZATION" },
				{ user: orgAdminId(), params: { slug: org.slug } },
			),
		).rejects.toThrow(FORBIDDEN);

		expect(await isArchived(org.slug)).toBe(true);
	});

	test("unarchives an organization", async () => {
		const org = await createOrg({ withPlayedTournament: true });
		await TournamentOrganizationRepository.updateIsArchived(org.id, true);

		await orgPageAction(
			{ _action: "UNARCHIVE_ORGANIZATION" },
			{ user: "admin", params: { slug: org.slug } },
		);

		expect(await isArchived(org.slug)).toBe(false);
	});

	test.each([
		{
			why: "deleting by a site admin",
			_action: "DELETE_ORGANIZATION" as const,
			actor: (): TestUser => "admin",
		},
		{
			why: "leaving by a member",
			_action: "LEAVE_ORGANIZATION" as const,
			actor: (): TestUser => orgMemberId(),
		},
	])("refuses $why while archived", async ({ _action, actor }) => {
		const org = await createOrg({ withPlayedTournament: true });
		await TournamentOrganizationRepository.updateIsArchived(org.id, true);

		const response = await orgPageAction(
			{ _action },
			{ user: actor(), params: { slug: org.slug } },
		);

		assertResponseErrored(response, "Organization is archived");
		const organization = await TournamentOrganizationRepository.findBySlug(
			org.slug,
		);
		expect(organization?.members.map((member) => member.id)).toContain(
			orgMemberId(),
		);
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
