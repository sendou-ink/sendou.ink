import sharp from "sharp";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import { HELPDESK_POST } from "../helpdesk-constants";
import type { newSitePostSchema } from "../helpdesk-schemas";
import { action } from "./helpdesk.new.server";

vi.mock("~/features/img-upload/s3.server", () => ({
	uploadStreamToS3: vi.fn(
		async (_data: unknown, filename: string) =>
			`https://storage.example.com/${filename}`,
	),
}));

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
				images: [],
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
			{ category: "OTHER", message: "One more", images: [] },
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
});

async function webpDataUrl() {
	const webp = await sharp({
		create: { width: 8, height: 8, channels: 3, background: "#ff0000" },
	})
		.webp()
		.toBuffer();

	return `data:image/webp;base64,${webp.toString("base64")}`;
}
