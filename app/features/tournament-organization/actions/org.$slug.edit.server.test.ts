import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { i18nMiddleware } from "~/modules/i18n/i18next.server";
import {
	type ActionFunctionArgs,
	createRouterContextProvider,
} from "~/utils/http";
import { invariant } from "~/utils/invariant";
import { wrappedAction } from "~/utils/Test";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import type { organizationEditFormSchema } from "../tournament-organization-schemas";
import { action } from "./org.$slug.edit.server";

const editOrgAction = wrappedAction<typeof organizationEditFormSchema>({
	action: actionWithI18n,
	isJsonSubmission: true,
});

const ORG_WEBHOOK_URL = "https://discord.com/api/webhooks/1/org";
const SERIES_WEBHOOK_URL = "https://discord.com/api/webhooks/2/series";

const users = UserFactory.pool();
const adminId = () => users.id(1);
const otherAdminId = () => users.id(2);
const memberId = () => users.id(3);
const outsiderId = () => users.id(4);

const FORBIDDEN = "Response thrown with status code: 403";
const UNAUTHORIZED = "Response thrown with status code: 401";

describe("action", () => {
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
			params: { slug: org.slug },
		});

		expect(response.fieldErrors?.name).toBe("forms:errors.duplicateOrgName");
		expect(
			(await TournamentOrganizationRepository.findBySlug(org.slug))?.name,
		).toBe("My Org");
	});

	test("allows a new name that keeps the organization's own slug", async () => {
		const org = await TournamentOrganizationFactory.create({
			ownerId: adminId(),
			name: "My Org",
		});

		const response = await editOrgAction(editFields("My Org!"), {
			user: adminId(),
			params: { slug: org.slug },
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
				{ user: actorId, params: { slug } },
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
			await expect(takeOver(actor())).rejects.toThrow(FORBIDDEN);

			expect(await organizationNow()).toEqual(untouchedOrganization());
		});

		test("rejects a logged-out visitor", async () => {
			await expect(takeOver(undefined)).rejects.toThrow(UNAUTHORIZED);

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
				{ user: adminId(), params: { slug } },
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

	test("throws 404 for an archived organization", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: adminId(), name: "My Org" },
			{ isArchived: true },
		);

		await expect(
			editOrgAction(editFields("Renamed Org"), {
				user: adminId(),
				params: { slug: org.slug },
			}),
		).rejects.toThrow("Response thrown with status code: 404");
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
			{ user: adminId(), params: { slug: org.slug } },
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
			{ user: adminId(), params: { slug: org.slug } },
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

// the action reads the request's i18n store, which the root middleware sets up in the app
async function actionWithI18n(args: ActionFunctionArgs) {
	let result: unknown;
	await i18nMiddleware(
		{ ...args, context: createRouterContextProvider() } as any,
		async () => {
			result = await action(args);
			return new Response();
		},
	);

	return result;
}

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
