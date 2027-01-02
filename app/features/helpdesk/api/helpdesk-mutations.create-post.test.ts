import sharp from "sharp";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Bans from "~/features/ban/core/Bans.server";
import * as EventBus from "~/features/events/core/EventBus.server";
import { userChannel } from "~/features/events/events-types";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import { sendHelpdeskSupporterDiscordWebhook } from "~/modules/discord-webhook.server";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
} from "~/utils/Test";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import { HELPDESK_POST } from "../helpdesk-constants";
import { createPost } from "./helpdesk-mutations";

vi.mock("~/features/img-upload/s3.server", () => ({
	uploadImmutableToS3: vi.fn(),
}));

vi.mock("~/modules/discord-webhook.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/modules/discord-webhook.server")
	>()),
	sendHelpdeskSupporterDiscordWebhook: vi.fn(),
}));

const submit = (
	values: Parameters<typeof createPost>[0],
	options: { user: TestUser; url?: string },
) => callMutationAnswer(() => createPost(values), options);

const users = UserFactory.pool();
const requesterId = () => users.id(1);
const otherUserId = () => users.id(2);
const supporterId = () => users.id(3);

beforeEach(async () => {
	vi.mocked(sendHelpdeskSupporterDiscordWebhook).mockClear();
	await users.create(3);
	await UserFactory.grant(supporterId(), { patronTier: 2 });
});

describe("createPost", () => {
	test("files the post and redirects to it", async () => {
		const response = await submit(
			{
				category: "REQUEST_ROLE",
				role: "ARTIST",
				workUrl: "https://x.com/me",
				message: "I draw Splatoon fan art",
				images: [],
			},
			{ user: requesterId() },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(requesterId());
		expect((response as Response).headers.get("Location")).toBe(
			`/helpdesk/${post.id}`,
		);
		expect(post.category).toBe("REQUEST_ROLE");
		expect(post.message).toBe("I draw Splatoon fan art");
		expect(post.tournamentId).toBeNull();
	});

	test("announces the new thread to the requester's chat list", async () => {
		const events = EventBus.subscribe(
			[userChannel(requesterId())],
			AbortSignal.timeout(5_000),
		);

		await submit(
			{ category: "OTHER", message: "Hello", images: [] },
			{ user: requesterId() },
		);

		for await (const event of events) {
			expect(event).toMatchObject({ kind: "roomsChanged" });
			return;
		}
		expect.fail("No event reached the requester");
	});

	test("refuses a new post when the user has the maximum number of open ones", async () => {
		await HelpdeskPostFactory.createMany(
			HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
			{
				authorId: requesterId(),
			},
		);

		const response = await submit(
			{ category: "OTHER", message: "One more", images: [] },
			{ user: requesterId() },
		);

		assertResponseErrored(response, "maximum number of open requests");
	});

	test("posts sent at the same time don't get past the limit", async () => {
		const responses = await Promise.all(
			Array.from({ length: HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE + 2 }, () =>
				submit(
					{ category: "OTHER", message: "Hello", images: [] },
					{ user: requesterId() },
				),
			),
		);

		expect(
			await HelpdeskRepository.findAllByAuthorId(requesterId()),
		).toHaveLength(HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE);
		assertResponseErrored(responses.at(-1)!, "maximum number of requests");
	});

	test("resolved posts don't count towards the limit", async () => {
		await HelpdeskPostFactory.createMany(
			HELPDESK_POST.MAX_OPEN_POSTS_PER_SCOPE,
			{ authorId: requesterId() },
			{ resolved: { outcome: "CANCELED" } },
		);

		await submit(
			{ category: "OTHER", message: "One more", images: [] },
			{ user: requesterId() },
		);

		expect(
			await HelpdeskRepository.countOpenByAuthorId({
				authorId: requesterId(),
				tournamentId: null,
			}),
		).toBe(1);
	});

	test("refuses a new post after the day's maximum, canceled ones included", async () => {
		await HelpdeskPostFactory.createMany(
			HELPDESK_POST.MAX_POSTS_PER_DAY,
			{ authorId: requesterId() },
			{ resolved: { outcome: "CANCELED" } },
		);

		const response = await submit(
			{ category: "OTHER", message: "One more", images: [] },
			{ user: requesterId() },
		);

		assertResponseErrored(response, "TOO_MANY_RECENT");
	});

	test("a suspended user appeals their ban", async () => {
		await UserFactory.grant(otherUserId(), {
			ban: {
				bannedUntil: null,
				bannedReason: null,
				bannedByUserId: requesterId(),
			},
		});
		await Bans.refresh();

		await submit(
			{ category: "BAN_APPEAL", message: "It was a mistake", images: [] },
			{ user: otherUserId(), url: "/helpdesk/new" },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(otherUserId());
		expect(post.category).toBe("BAN_APPEAL");
	});

	test("refuses a ban appeal from a user who isn't suspended", async () => {
		const response = await submit(
			{ category: "BAN_APPEAL", message: "Unban me", images: [] },
			{ user: otherUserId() },
		);

		assertResponseErrored(response, "Only a suspended user can appeal");
	});

	test("refuses merging the account into itself", async () => {
		const response = await submit(
			{
				category: "MERGE_ACCOUNTS",
				oldUser: requesterId(),
				message: null,
				images: [],
			},
			{ user: requesterId() },
		);

		assertResponseErrored(response);
	});

	test("accepts merging another account", async () => {
		await submit(
			{
				category: "MERGE_ACCOUNTS",
				oldUser: otherUserId(),
				message: null,
				images: [],
			},
			{ user: requesterId() },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(requesterId());
		const fullPost = await HelpdeskRepository.findById(post.id);
		expect(fullPost?.fields).toEqual({ oldUser: otherUserId() });
	});

	test("attaches the images to the post, out of the image validation queue", async () => {
		const image = await webpDataUrl();

		await submit(
			{ category: "OTHER", message: "See these", images: [image, image] },
			{ user: requesterId() },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(requesterId());
		const fullPost = await HelpdeskRepository.findById(post.id);
		expect(fullPost?.images).toHaveLength(2);
		expect(fullPost?.images[0].url).toMatch(/helpdesk-.+\.webp$/);
		expect(await ImageRepository.countAllUnvalidated()).toBe(0);
	});

	test.each([
		{
			why: "an image that isn't one",
			image: () =>
				`data:image/webp;base64,${Buffer.from("not an image").toString("base64")}`,
		},
		{
			why: "a failing upload",
			image: async () => {
				vi.mocked(uploadImmutableToS3).mockRejectedValueOnce(new Error("down"));
				return webpDataUrl();
			},
		},
	])("refuses $why with an error toast, filing nothing", async ({ image }) => {
		const response = await submit(
			{ category: "OTHER", message: "See this", images: [await image()] },
			{ user: requesterId() },
		);

		assertResponseErrored(response, "Couldn't upload the images");
		expect(
			await HelpdeskRepository.findAllByAuthorId(requesterId()),
		).toHaveLength(0);
	});

	test("posts a supporter's request to the staff's Discord channel", async () => {
		await submit(
			{
				category: "REQUEST_ROLE",
				role: "ARTIST",
				workUrl: "https://x.com/me",
				message: "I draw Splatoon fan art",
				images: [],
			},
			{ user: supporterId() },
		);

		const [post] = await HelpdeskRepository.findAllByAuthorId(supporterId());
		expect(sendHelpdeskSupporterDiscordWebhook).toHaveBeenCalledOnce();
		const [embed] = vi.mocked(sendHelpdeskSupporterDiscordWebhook).mock
			.calls[0];
		expect(embed.title).toBe("Supporter priority request: Request a role");
		expect(embed.url).toMatch(new RegExp(`/helpdesk/${post.id}$`));
		expect(embed.fields).toEqual([
			{ name: "Requested by", value: expect.stringContaining("/u/") },
			{ name: "Which role?", value: "Artist" },
			{ name: "Link to your work", value: "<https://x.com/me>" },
			{ name: "Message", value: "I draw Splatoon fan art" },
		]);
	});

	test("doesn't post a request of a non-supporter to Discord", async () => {
		await submit(
			{ category: "OTHER", message: "Hello", images: [] },
			{ user: requesterId() },
		);

		expect(sendHelpdeskSupporterDiscordWebhook).not.toHaveBeenCalled();
	});
});

async function webpDataUrl() {
	const webp = await sharp({
		create: { width: 8, height: 8, channels: 3, background: "#ff0000" },
	})
		.webp()
		.toBuffer();

	return `data:image/webp;base64,${webp.toString("base64")}`;
}
