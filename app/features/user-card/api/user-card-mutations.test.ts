import { beforeEach, describe, expect, test } from "vitest";
import * as PrivateUserNoteFactory from "~/db/seed/factories/PrivateUserNoteFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { callMutation, callMutationAnswer, withUserId } from "~/utils/Test";
import * as UserCardRepository from "../UserCardRepository.server";
import * as mutations from "./user-card-mutations";

const users = UserFactory.pool();
const viewerId = () => users.id(1);
const targetId = () => users.id(2);

const cardOf = async (userId: number, seenBy = userId) =>
	(
		await withUserId(seenBy, () =>
			UserCardRepository.findAllByUserIds({ userIds: [userId] }),
		)
	).userCards[userId];

const cardValues = (overrides: Record<string, unknown> = {}) => ({
	shortBio: "Hello there",
	bannerType: "COLOR",
	bannerColor: "#112233",
	bannerStageId: 1,
	bannerImage: null,
	xpDivision: null,
	unverifiedXpPoints: undefined,
	hideXp: false,
	hideDiv: false,
	returnTo: null,
	...overrides,
});

beforeEach(async () => {
	await users.create(2);
});

describe("updateUserCard", () => {
	test("saves the card and goes to the user's page", async () => {
		const response = (await callMutationAnswer(
			() => mutations.updateUserCard(cardValues() as never),
			{ user: viewerId() },
		)) as Response;

		expect(response.headers.get("Location")).toMatch(/^\/u\//);
		expect((await cardOf(viewerId()))?.shortBio).toBe("Hello there");
	});

	test("goes back where the edit started", async () => {
		const response = (await callMutationAnswer(
			() =>
				mutations.updateUserCard(
					cardValues({ returnTo: "/settings?tab=match-profile" }) as never,
				),
			{ user: viewerId() },
		)) as Response;

		expect(response.headers.get("Location")).toBe(
			"/settings?tab=match-profile",
		);
	});

	test("rejects a self-reported peak XP without a verified one", async () => {
		const result = (await callMutation(
			() =>
				mutations.updateUserCard(
					cardValues({ unverifiedXpPoints: 3000 }) as never,
				),
			{ user: viewerId() },
		)) as { fieldErrors?: Record<string, string> };

		expect(result.fieldErrors?.unverifiedXpPoints).toBe(
			"forms:errors.unverifiedXpNotAboveVerified",
		);
		expect((await cardOf(viewerId()))?.shortBio).toBeNull();
	});
});

describe("saveUserCardNote", () => {
	test("saves the viewer's note on the user", async () => {
		await callMutation(
			() =>
				mutations.saveUserCardNote({
					targetUserId: targetId(),
					comment: "good teammate",
					sentiment: "POSITIVE",
				}),
			{ user: viewerId() },
		);

		expect((await cardOf(targetId(), viewerId()))?.privateNote).toMatchObject({
			sentiment: "POSITIVE",
			text: "good teammate",
		});
	});

	test("deletes the note when saved empty and neutral", async () => {
		await PrivateUserNoteFactory.create({
			authorId: viewerId(),
			targetId: targetId(),
			sentiment: "NEGATIVE",
		});

		await callMutation(
			() =>
				mutations.saveUserCardNote({
					targetUserId: targetId(),
					comment: null,
					sentiment: "NEUTRAL",
				}),
			{ user: viewerId() },
		);

		expect((await cardOf(targetId(), viewerId()))?.privateNote).toBeNull();
	});
});

describe("deleteUserCardNote", () => {
	test("deletes the viewer's note on the user", async () => {
		await PrivateUserNoteFactory.create({
			authorId: viewerId(),
			targetId: targetId(),
			text: "hmm",
		});

		await callMutation(() => mutations.deleteUserCardNote(targetId()), {
			user: viewerId(),
		});

		expect((await cardOf(targetId(), viewerId()))?.privateNote).toBeNull();
	});
});
