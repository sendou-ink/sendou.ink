import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { invariant } from "~/utils/invariant";
import { callMutationAnswer, type TestUser } from "~/utils/Test";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import * as mutations from "./organization-mutations";

/** Saves the edit form of the organization `slug` as `user`, its redirect returned as the `Response` it is. */
const editOrgAction = (
	values: Record<string, unknown>,
	{ user, slug }: { user: TestUser | undefined; slug: string },
) =>
	callMutationAnswer(
		() =>
			mutations.editOrganization({
				...values,
				organizationSlug: slug,
			} as never),
		{ user },
	) as Promise<Response & { fieldErrors?: Record<string, string> }>;

const ORG_WEBHOOK_URL = "https://discord.com/api/webhooks/1/org";
const SERIES_WEBHOOK_URL = "https://discord.com/api/webhooks/2/series";

const users = UserFactory.pool();
const adminId = () => users.id(1);
const otherAdminId = () => users.id(2);
const memberId = () => users.id(3);
const outsiderId = () => users.id(4);

describe("editOrganization", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("returns a name field error when the new name's slug belongs to another organization", async () => {
		await TournamentOrganizationFactory.create({
			ownerId: otherAdminId(),
			name: "Splat Zones Weekly",
		});
		const org = await TournamentOrganizationFactory.create({
			ownerId: adminId(),
			name: "My Org",
		});

		const response = await editOrgAction(editFields("Splat Zones Weekly!"), {
			user: adminId(),
			slug: org.slug,
		});

		expect(response.fieldErrors?.name).toBe("forms:errors.duplicateOrgName");
		expect(
			(await TournamentOrganizationRepository.findBySlug(org.slug))?.name,
		).toBe("My Org");
	});

	test.each([
		{ why: "removes themselves", members: () => [] },
		{
			why: "demotes themselves",
			members: () => [
				{ userId: adminId(), role: "MEMBER", roleDisplayName: null },
			],
		},
	])(
		"returns a members field error when the admin $why",
		async ({ members }) => {
			const org = await TournamentOrganizationFactory.create({
				ownerId: adminId(),
				name: "My Org",
			});

			const response = await editOrgAction(
				{ ...editFields("Renamed Org"), members: members() },
				{ user: adminId(), slug: org.slug },
			);

			expect(response.fieldErrors?.members).toBe(
				"org:edit.form.errors.noUnadmin",
			);
			const stored = await TournamentOrganizationRepository.findBySlug(
				org.slug,
			);
			expect(stored?.name).toBe("My Org");
			expect(
				stored?.members.find((member) => member.id === adminId())?.role,
			).toBe("ADMIN");
		},
	);

	test("allows a new name that keeps the organization's own slug", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: adminId(),
			name: "My Org",
		});

		const response = await editOrgAction(editFields("My Org!"), {
			user: adminId(),
			slug: org.slug,
		});

		expect(response.status).toBe(302);
		expect(
			(await TournamentOrganizationRepository.findBySlug(org.slug))?.name,
		).toBe("My Org!");
	});

	describe("by someone who is not an admin of the organization", () => {
		let slug: string;

		const takeOver = (actorId: number | undefined) =>
			editOrgAction(
				{
					...editFields("Hijacked Org"),
					members: [
						{
							userId: actorId ?? outsiderId(),
							role: "ADMIN",
							roleDisplayName: null,
						},
					],
				},
				{ user: actorId, slug },
			);

		const organizationNow = async () => {
			const organization =
				await TournamentOrganizationRepository.findBySlug(slug);
			invariant(organization, "The organization is gone");

			return {
				name: organization.name,
				adminIds: organization.permissions.EDIT,
				memberIds: new Set(organization.members.map((member) => member.id)),
			};
		};

		const untouchedOrganization = () => ({
			name: "My Org",
			adminIds: [adminId()],
			memberIds: new Set([adminId(), memberId()]),
		});

		beforeEach(async () => {
			const org = await TournamentOrganizationFactory.create(
				{ ownerId: adminId(), name: "My Org" },
				{ members: [{ userId: memberId(), role: "MEMBER" }] },
			);
			slug = org.slug;
		});

		test.each([
			{ why: "a plain member of the organization", actor: memberId },
			{ why: "a user outside the organization", actor: outsiderId },
		])("rejects $why", async ({ actor }) => {
			expect((await takeOver(actor())).status).toBe(403);

			expect(await organizationNow()).toEqual(untouchedOrganization());
		});

		test("rejects a logged-out visitor", async () => {
			expect((await takeOver(undefined)).status).toBe(401);

			expect(await organizationNow()).toEqual(untouchedOrganization());
		});
	});

	describe("badges", () => {
		const attachedBadgeIds = async (slug: string) =>
			(await TournamentOrganizationRepository.findBySlug(slug))?.badges.map(
				(badge) => badge.id,
			);

		const saveBadges = (
			slug: string,
			badges: number[],
			members = [{ userId: adminId(), role: "ADMIN", roleDisplayName: null }],
		) =>
			editOrgAction(
				{ ...editFields("My Org"), members, badges },
				{ user: adminId(), slug },
			);

		test("attaches a badge a member manages", async () => {
			const org = await TournamentOrganizationFactory.create(
				{ ownerId: adminId(), name: "My Org" },
				{ members: [{ userId: memberId(), role: "MEMBER" }] },
			);
			const badge = await BadgeFactory.create(null, {
				managerIds: [memberId()],
			});

			const response = await saveBadges(
				org.slug,
				[badge.id],
				[
					{ userId: adminId(), role: "ADMIN", roleDisplayName: null },
					{ userId: memberId(), role: "MEMBER", roleDisplayName: null },
				],
			);

			expect(response.headers.get("Location")).toBe(`/org/${org.slug}`);
			expect(await attachedBadgeIds(org.slug)).toEqual([badge.id]);
		});

		test("refuses a badge no member manages", async () => {
			const org = await TournamentOrganizationFactory.create({
				ownerId: adminId(),
				name: "My Org",
			});
			const foreignBadge = await BadgeFactory.create(null, {
				managerIds: [outsiderId()],
			});

			const response = await saveBadges(org.slug, [foreignBadge.id]);

			expect(response.headers.get("Location")).toContain("__error");

			expect(await attachedBadgeIds(org.slug)).toEqual([]);
		});

		test("refuses a foreign badge sent alongside a managed one", async () => {
			const org = await TournamentOrganizationFactory.create({
				ownerId: adminId(),
				name: "My Org",
			});
			const managedBadge = await BadgeFactory.create(null, {
				managerIds: [adminId()],
			});
			const foreignBadge = await BadgeFactory.create(null, {
				managerIds: [outsiderId()],
			});

			const response = await saveBadges(org.slug, [
				managedBadge.id,
				foreignBadge.id,
			]);

			expect(response.headers.get("Location")).toContain("__error");
			expect(await attachedBadgeIds(org.slug)).toEqual([]);
		});

		test("keeps an attached badge after its manager leaves the organization", async () => {
			const org = await TournamentOrganizationFactory.create(
				{ ownerId: adminId(), name: "My Org" },
				{ members: [{ userId: memberId(), role: "MEMBER" }] },
			);
			const badge = await BadgeFactory.create(null, {
				managerIds: [memberId()],
			});
			await saveBadges(
				org.slug,
				[badge.id],
				[
					{ userId: adminId(), role: "ADMIN", roleDisplayName: null },
					{ userId: memberId(), role: "MEMBER", roleDisplayName: null },
				],
			);
			await saveBadges(org.slug, [badge.id]);

			const response = await saveBadges(org.slug, [badge.id]);

			expect(response.headers.get("Location")).toBe(`/org/${org.slug}`);
			expect(await attachedBadgeIds(org.slug)).toEqual([badge.id]);
		});
	});

	test("answers 404 for an archived organization", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: adminId(), name: "My Org" },
			{ isArchived: true },
		);

		const response = await editOrgAction(editFields("Renamed Org"), {
			user: adminId(),
			slug: org.slug,
		});

		expect(response.status).toBe(404);
		expect(
			(await TournamentOrganizationRepository.findBySlug(org.slug))?.name,
		).toBe("My Org");
	});

	test("saves the organization's and its series' helpdesk webhooks", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: adminId(),
			name: "My Org",
		});

		const response = await editOrgAction(
			{
				...editFields("My Org"),
				helpdeskWebhookUrl: ORG_WEBHOOK_URL,
				series: [
					{
						name: "PICNIC",
						description: null,
						showLeaderboard: false,
						helpdeskWebhookUrl: SERIES_WEBHOOK_URL,
					},
					{
						name: "Other Cup",
						description: null,
						showLeaderboard: false,
						helpdeskWebhookUrl: null,
					},
				],
			},
			{ user: adminId(), slug: org.slug },
		);

		expect(response.status).toBe(302);
		const saved =
			await TournamentOrganizationRepository.findHelpdeskWebhookUrlsById(
				org.id,
			);
		expect(saved?.helpdeskWebhookUrl).toBe(ORG_WEBHOOK_URL);
		expect(saved?.series.map((series) => series.helpdeskWebhookUrl)).toEqual(
			expect.arrayContaining([SERIES_WEBHOOK_URL, null]),
		);
	});

	test("refuses a helpdesk webhook that isn't a Discord webhook link", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: adminId(),
			name: "My Org",
		});

		const response = await editOrgAction(
			{
				...editFields("My Org"),
				helpdeskWebhookUrl: "https://example.com/api/webhooks/1/abc",
			},
			{ user: adminId(), slug: org.slug },
		);

		expect(response.fieldErrors?.helpdeskWebhookUrl).toBe(
			"forms:errors.invalidDiscordWebhookUrl",
		);
		expect(
			(
				await TournamentOrganizationRepository.findHelpdeskWebhookUrlsById(
					org.id,
				)
			)?.helpdeskWebhookUrl,
		).toBeNull();
	});
});

function editFields(name: string) {
	return {
		name,
		logo: null,
		description: null,
		members: [{ userId: adminId(), role: "ADMIN", roleDisplayName: null }],
		socials: [],
		series: [],
		helpdeskWebhookUrl: null,
		badges: [],
	} as any;
}
