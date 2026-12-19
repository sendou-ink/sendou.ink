import { beforeEach, describe, expect, test } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as ThemePalette from "~/features/theme/core/ThemePalette";
import { invariant } from "~/utils/invariant";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
} from "~/utils/Test";
import { createTeamOwnedByRegular } from "../tests/fixtures";
import * as mutations from "./team-mutations";

type Answer = Response & { fieldErrors?: Record<string, string> };

const editTeam = (
	values: Record<string, unknown>,
	{ user, customUrl }: { user: TestUser; customUrl: string },
) =>
	callMutationAnswer(
		() => mutations.editTeam({ ...values, customUrl } as never),
		{ user },
	) as Promise<Answer>;

const updateTheme = (
	newValue: unknown,
	{ user, customUrl }: { user: TestUser; customUrl: string },
) =>
	callMutationAnswer(
		() => mutations.updateTeamCustomTheme({ customUrl, newValue } as never),
		{ user },
	) as Promise<Answer>;

const DEFAULT_EDIT_FIELDS = {
	name: "Team 1",
	bio: "",
	bsky: "",
	tag: "",
	logo: null,
	banner: null,
} as const;

const VALID_CUSTOM_THEME = {
	baseHue: 180,
	baseChroma: 0.05,
	accentHue: 200,
	accentChroma: 0.1,
	bgLightness: 0.17,
	chatHue: null,
	radiusBox: 3,
	radiusField: 2,
	radiusSelector: 2,
	borderWidth: 2,
	sizeField: 1,
	sizeSelector: 1,
	sizeSpacing: 1,
} as const;

const expectedStoredTheme = () =>
	JSON.parse(JSON.stringify(ThemePalette.build(VALID_CUSTOM_THEME)));

const users = UserFactory.pool();
const victimId = () => users.id(1);
const managerId = () => users.id(2);
const plainMemberId = () => users.id(3);
const outsiderId = () => users.id(4);

const existingImage = (imgId: number) => ({
	type: "EXISTING" as const,
	imgId,
	url: "https://example.com/test-avatar.jpg",
});

describe("team name editing", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	test("can't take another team's name via editing", async () => {
		const team = await createTeamOwnedByRegular("Team 1");
		await createTeamOwnedByRegular("Team 2", false);

		const res = await editTeam(
			{ ...DEFAULT_EDIT_FIELDS, name: "Team 2" },
			{ user: "regular", customUrl: team.customUrl },
		);

		expect(res.fieldErrors?.name).toBe("forms:errors.duplicateName");
	});

	test("prevents editing team name to only special characters", async () => {
		const team = await createTeamOwnedByRegular("Team 1");

		const res = await editTeam(
			{ ...DEFAULT_EDIT_FIELDS, name: "★★★" },
			{ user: "regular", customUrl: team.customUrl },
		);

		expect(res.fieldErrors?.name).toBe("forms:errors.noOnlySpecialCharacters");
	});
});

describe("team page editing", () => {
	let customUrl: string;

	const createTeam = async (
		options?: Parameters<typeof TeamFactory.create>[1],
	) => {
		const team = await TeamFactory.create(
			{ name: "Team 1", memberUserIds: [REGULAR_USER_TEST_ID] },
			options,
		);
		customUrl = team.customUrl;
	};

	const teamRow = async () => {
		const team = await TeamRepository.findByCustomUrl(customUrl);
		invariant(team, `No team with the custom url ${customUrl}`);

		return team;
	};

	beforeEach(async () => {
		// a patron because setting a custom theme is a patron only feature
		await UserFactory.createRegular(null, { patronTier: 2 });
	});

	describe("bio", () => {
		beforeEach(() => createTeam());

		test("keeps a JSON-object-shaped bio as text (not a parsed object)", async () => {
			await editTeam(
				// a bio the user typed that happens to be valid JSON of object shape
				{ ...DEFAULT_EDIT_FIELDS, bio: '{"note":"gg"}' },
				{ user: "regular", customUrl },
			);

			// the team page renders bio directly as a React child; an object would 500 the page
			expect(typeof (await teamRow()).bio).toBe("string");
		});
	});

	describe("custom theme", () => {
		beforeEach(() => createTeam());

		test("sets a custom theme via UPDATE_CUSTOM_THEME", async () => {
			const response = await updateTheme(VALID_CUSTOM_THEME, {
				user: "regular",
				customUrl,
			});

			expect(response.status).toBe(200);
			expect((await teamRow()).customTheme).toEqual(expectedStoredTheme());
		});

		test("clears a custom theme via UPDATE_CUSTOM_THEME with null", async () => {
			await updateTheme(VALID_CUSTOM_THEME, { user: "regular", customUrl });

			const response = await updateTheme(null, { user: "regular", customUrl });

			expect(response.status).toBe(200);
			expect((await teamRow()).customTheme).toBeNull();
		});

		test.each([
			{ why: "base hue above max", field: "baseHue", value: 500 },
			{ why: "bg lightness below min", field: "bgLightness", value: 0.05 },
			{ why: "bg lightness above max", field: "bgLightness", value: 0.18 },
			{ why: "bg lightness off step", field: "bgLightness", value: 0.125 },
		])(
			"prevents setting an invalid custom theme ($why)",
			async ({ field, value }) => {
				const response = await updateTheme(
					{ ...VALID_CUSTOM_THEME, [field]: value },
					{ user: "regular", customUrl },
				);

				expect(response.status).toBe(400);
			},
		);

		test("preserves an existing custom theme when editing the team profile", async () => {
			await updateTheme(VALID_CUSTOM_THEME, { user: "regular", customUrl });

			const response = await editTeam(
				{ ...DEFAULT_EDIT_FIELDS, bio: "Updated bio" },
				{ user: "regular", customUrl },
			);

			expect(response.status).toBe(302);

			const team = await teamRow();
			expect(team.customTheme).toEqual(expectedStoredTheme());
			expect(team.bio).toBe("Updated bio");
		});
	});

	describe("logo", () => {
		let imageId: number;

		const imageExists = async (id: number) =>
			Boolean(await ImageRepository.findById(id));

		beforeEach(async () => {
			await createTeam({ hasAvatar: true });

			const avatarImgId = (await teamRow()).avatarImgId;
			invariant(avatarImgId, "The team was created without a logo");
			imageId = avatarImgId;
		});

		test("deletes the submitted image row when an image is removed while editing", async () => {
			await editTeam(
				{ ...DEFAULT_EDIT_FIELDS },
				{ user: "regular", customUrl },
			);

			expect((await teamRow()).avatarImgId).toBeNull();
			expect(await imageExists(imageId)).toBe(false);
		});

		test("keeps the submitted image row when an existing image is unchanged", async () => {
			await editTeam(
				{
					...DEFAULT_EDIT_FIELDS,
					logo: {
						type: "EXISTING",
						imgId: imageId,
						url: "https://example.com/test-avatar.jpg",
					},
				},
				{ user: "regular", customUrl },
			);

			expect((await teamRow()).avatarImgId).toBe(imageId);
			expect(await imageExists(imageId)).toBe(true);
		});
	});

	describe("keeping an image someone else uploaded", () => {
		const imageExists = async (id: number) =>
			Boolean(await ImageRepository.findById(id));

		beforeEach(() => users.create(2));

		test("rejects another user's image the team does not hold, leaving that image be", async () => {
			await createTeam();
			const victimImage = await ImageFactory.create({
				submitterUserId: victimId(),
			});

			const response = await editTeam(
				{ ...DEFAULT_EDIT_FIELDS, logo: existingImage(victimImage.id) },
				{ user: "regular", customUrl },
			);

			assertResponseErrored(response, "Image does not belong to you");
			expect(await imageExists(victimImage.id)).toBe(true);
			expect((await teamRow()).avatarImgId).toBeNull();
		});

		test("lets a manager keep the logo the owner uploaded", async () => {
			const team = await TeamFactory.create(
				{ name: "Team 1", memberUserIds: [REGULAR_USER_TEST_ID, managerId()] },
				{ hasAvatar: true, managerUserIds: [managerId()] },
			);
			customUrl = team.customUrl;
			const avatarImgId = (await teamRow()).avatarImgId;
			invariant(avatarImgId, "The team was created without a logo");

			const response = await editTeam(
				{ ...DEFAULT_EDIT_FIELDS, logo: existingImage(avatarImgId) },
				{ user: managerId(), customUrl },
			);

			expect(response.status).toBe(302);
			expect(response.headers.get("Location")).not.toContain("__error");
			expect((await teamRow()).avatarImgId).toBe(avatarImgId);
			expect(await imageExists(avatarImgId)).toBe(true);
		});
	});

	describe("by someone who can't edit the team", () => {
		beforeEach(async () => {
			await users.create(4);

			const team = await TeamFactory.create(
				{
					name: "Team 1",
					memberUserIds: [REGULAR_USER_TEST_ID, plainMemberId()],
				},
				{ profile: { bio: "Original bio" } },
			);
			customUrl = team.customUrl;
		});

		test.each([
			{ why: "a member who is not a manager", actor: plainMemberId },
			{ why: "a user outside the team", actor: outsiderId },
		])("rejects $why", async ({ actor }) => {
			const response = await editTeam(
				{ ...DEFAULT_EDIT_FIELDS, name: "Hijacked", bio: "Hijacked" },
				{ user: actor(), customUrl },
			);

			expect(response.status).toBe(403);

			const team = await teamRow();
			expect(team.name).toBe("Team 1");
			expect(team.bio).toBe("Original bio");
		});
	});
});
