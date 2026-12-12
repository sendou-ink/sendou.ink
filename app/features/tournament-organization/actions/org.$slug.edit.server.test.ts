import { beforeEach, describe, expect, test } from "vitest";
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
		badges: [],
	} as any;
}
