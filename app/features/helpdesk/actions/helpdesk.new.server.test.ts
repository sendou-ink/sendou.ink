import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import { HELPDESK_POST } from "../helpdesk-constants";
import type { newSitePostSchema } from "../helpdesk-schemas";
import { action } from "./helpdesk.new.server";

const submit = wrappedAction<typeof newSitePostSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();
const requesterId = () => users.id(1);
const otherUserId = () => users.id(2);

beforeEach(async () => {
	await users.create(2);
});

describe("new helpdesk post", () => {
	test("files the post and redirects to it", async () => {
		const response = await submit(
			{
				category: "REQUEST_ROLE",
				role: "ARTIST",
				workUrl: "https://x.com/me",
				message: "I draw Splatoon fan art",
			},
			{ user: requesterId() },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(requesterId());
		expect(response.headers.get("Location")).toBe(`/helpdesk/${post.id}`);
		expect(post.category).toBe("REQUEST_ROLE");
		expect(post.message).toBe("I draw Splatoon fan art");
		expect(post.tournamentId).toBeNull();
	});

	test("refuses a new post when the user has the maximum number of open ones", async () => {
		await HelpdeskPostFactory.createMany(
			HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
			{
				authorId: requesterId(),
			},
		);

		const response = await submit(
			{ category: "OTHER", message: "One more" },
			{ user: requesterId() },
		);

		assertResponseErrored(response, "maximum number of open requests");
	});

	test("resolved posts don't count towards the limit", async () => {
		await HelpdeskPostFactory.createMany(
			HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
			{ authorId: requesterId() },
			{ resolved: { outcome: "CANCELED" } },
		);

		await submit(
			{ category: "OTHER", message: "One more" },
			{ user: requesterId() },
		);

		expect(
			await HelpdeskRepository.countOpenByAuthorId({
				authorId: requesterId(),
				tournamentId: null,
			}),
		).toBe(1);
	});

	test("refuses merging the account into itself", async () => {
		const response = await submit(
			{ category: "MERGE_ACCOUNTS", oldUser: requesterId(), message: null },
			{ user: requesterId() },
		);

		assertResponseErrored(response);
	});

	test("accepts merging another account", async () => {
		await submit(
			{ category: "MERGE_ACCOUNTS", oldUser: otherUserId(), message: null },
			{ user: requesterId() },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(requesterId());
		const fullPost = await HelpdeskRepository.findById(post.id);
		expect(fullPost?.fields).toEqual({ oldUser: otherUserId() });
	});
});
