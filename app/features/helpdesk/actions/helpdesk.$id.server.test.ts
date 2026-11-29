import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { wrappedAction, wrappedLoader } from "~/utils/Test";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import type { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { loader } from "../loaders/helpdesk.$id.server";
import { action } from "./helpdesk.$id.server";

const postAction = wrappedAction<typeof helpdeskPostActionSchema>({ action });
const loadPost = wrappedLoader<Awaited<ReturnType<typeof loader>>>({ loader });

const users = UserFactory.pool();
const requesterId = () => users.id(1);
const otherUserId = () => users.id(2);

let postId: number;

beforeEach(async () => {
	await users.create(2);
	postId = (await HelpdeskPostFactory.create({ authorId: requesterId() })).id;
});

describe("helpdesk post page", () => {
	test("shows the post to its requester", async () => {
		const data = await loadPost({
			user: requesterId(),
			params: { id: String(postId) },
		});

		expect(data.post.status).toBe("OPEN");
	});

	test("shows the post to site staff", async () => {
		const staff = await UserFactory.createStaff();

		const data = await loadPost({
			user: staff.id,
			params: { id: String(postId) },
		});

		expect(data.post.id).toBe(postId);
	});

	test("is not found for anyone else", async () => {
		await expect(
			loadPost({ user: otherUserId(), params: { id: String(postId) } }),
		).rejects.toThrow("404");
	});

	test("is not found when logged out", async () => {
		await expect(loadPost({ params: { id: String(postId) } })).rejects.toThrow(
			"404",
		);
	});
});

describe("canceling a helpdesk post", () => {
	test("the requester can cancel their post", async () => {
		await postAction(
			{ _action: "CANCEL" },
			{ user: requesterId(), params: { id: String(postId) } },
		);

		expect((await HelpdeskRepository.findById(postId))?.outcome).toBe(
			"CANCELED",
		);
	});

	test("nobody else can cancel it", async () => {
		await expect(
			postAction(
				{ _action: "CANCEL" },
				{ user: otherUserId(), params: { id: String(postId) } },
			),
		).rejects.toThrow("403");

		expect((await HelpdeskRepository.findById(postId))?.resolvedAt).toBeNull();
	});
});
