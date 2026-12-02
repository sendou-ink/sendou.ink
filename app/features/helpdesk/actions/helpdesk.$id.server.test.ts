import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import type { sendChatMessageSchema } from "~/features/chat/chat-schemas";
import {
	loader as chatMessagesLoader,
	action as sendChatMessageAction,
} from "~/features/chat/routes/api.chat.rooms.$id.messages";
import { wrappedAction, wrappedLoader } from "~/utils/Test";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import type { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { loader } from "../loaders/helpdesk.$id.server";
import { action } from "./helpdesk.$id.server";

const postAction = wrappedAction<typeof helpdeskPostActionSchema>({ action });
const loadPost = wrappedLoader<Awaited<ReturnType<typeof loader>>>({ loader });
const sendChatMessage = wrappedAction<typeof sendChatMessageSchema>({
	action: sendChatMessageAction,
	isJsonSubmission: true,
});
const loadChatMessages = wrappedLoader<
	Awaited<ReturnType<typeof chatMessagesLoader>>
>({ loader: chatMessagesLoader });

const users = UserFactory.pool();
// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is left out
const requesterId = () => users.id(2);
const otherUserId = () => users.id(3);

let postId: number;
let threadRoomId: number;

beforeEach(async () => {
	await users.create(3);
	const post = await HelpdeskPostFactory.create({ authorId: requesterId() });
	postId = post.id;
	threadRoomId = post.chatRoomId;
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

	test("shows the post's unvalidated images to its requester and site staff only", async () => {
		const staff = await UserFactory.createStaff();
		const { id } = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			imageUrls: ["helpdesk-1.webp", "helpdesk-2.webp"],
		});
		const params = { id: String(id) };

		for (const user of [requesterId(), staff.id]) {
			const data = await loadPost({ user, params });
			expect(data.post.images.map((image) => image.url)).toEqual([
				expect.stringMatching(/\/helpdesk-1\.webp$/),
				expect.stringMatching(/\/helpdesk-2\.webp$/),
			]);
		}
		await expect(loadPost({ user: otherUserId(), params })).rejects.toThrow(
			"404",
		);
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

describe("helpdesk post thread", () => {
	test("opens with a line saying the requester created it", async () => {
		const messages = await ChatRepository.findAllMessagesByRoomId(threadRoomId);

		expect(
			messages.map((message) => [message.type, message.authorUserId]),
		).toEqual([["HELPDESK_CREATED", requesterId()]]);
	});

	test("the page brings the requester the thread with its history", async () => {
		const data = await loadPost({
			user: requesterId(),
			params: { id: String(postId) },
		});

		expect(data.chatRooms.map((entry) => entry.room.id)).toEqual([
			threadRoomId,
		]);
		expect(data.chatRooms[0].messages).toHaveLength(1);
	});

	test("canceling writes a line and closes the thread to new messages", async () => {
		await postAction(
			{ _action: "CANCEL" },
			{ user: requesterId(), params: { id: String(postId) } },
		);

		const messages = await ChatRepository.findAllMessagesByRoomId(threadRoomId);
		expect(messages.at(-1)?.type).toBe("HELPDESK_CANCELED");
		await expect(
			sendChatMessage(
				{ publicId: "aaaaaaaaaa", contents: "one more thing" },
				{ user: requesterId(), params: { id: String(threadRoomId) } },
			),
		).rejects.toThrow("403");
	});
});

describe("helpdesk post internal notes", () => {
	const addFirstNote = (userId: number) =>
		postAction(
			{ _action: "ADD_FIRST_NOTE", publicId: "nnnnnnnnnn", contents: "note" },
			{ user: userId, params: { id: String(postId) } },
		);

	test("staff open the notes with their first note", async () => {
		const staff = await UserFactory.createStaff();

		await addFirstNote(staff.id);

		const post = await HelpdeskRepository.findById(postId);
		const messages = await ChatRepository.findAllMessagesByRoomId(
			post!.internalChatRoomId!,
		);
		expect(messages.map((message) => message.contents)).toEqual(["note"]);
	});

	test("the requester can't write a note", async () => {
		await expect(addFirstNote(requesterId())).rejects.toThrow("403");

		expect(
			(await HelpdeskRepository.findById(postId))?.internalChatRoomId,
		).toBeNull();
	});

	test("the requester can't read the notes", async () => {
		const staff = await UserFactory.createStaff();
		await addFirstNote(staff.id);
		const notesRoomId = (await HelpdeskRepository.findById(postId))!
			.internalChatRoomId!;

		const data = await loadPost({
			user: requesterId(),
			params: { id: String(postId) },
		});

		expect(data.notesRoomId).toBeNull();
		expect(data.chatRooms.map((entry) => entry.room.id)).toEqual([
			threadRoomId,
		]);
		await expect(
			loadChatMessages({
				user: requesterId(),
				params: { id: String(notesRoomId) },
			}),
		).rejects.toThrow("403");
	});

	test("staff get the notes on the page next to the thread", async () => {
		const staff = await UserFactory.createStaff();
		await addFirstNote(staff.id);

		const data = await loadPost({
			user: staff.id,
			params: { id: String(postId) },
		});

		expect(data.notesRoomId).not.toBeNull();
		expect(data.chatRooms.map((entry) => entry.room.id)).toEqual([
			threadRoomId,
			data.notesRoomId,
		]);
	});

	test("no notes are opened on a resolved post", async () => {
		const staff = await UserFactory.createStaff();
		await postAction(
			{ _action: "CANCEL" },
			{ user: requesterId(), params: { id: String(postId) } },
		);

		const response = await addFirstNote(staff.id);

		expect(errorToastOf(response)).toBe(
			"The request is resolved, reopen it to add notes",
		);
		expect(
			(await HelpdeskRepository.findById(postId))?.internalChatRoomId,
		).toBeNull();
	});

	test("staff add later notes through the chat, nobody else can", async () => {
		const staff = await UserFactory.createStaff();
		await addFirstNote(staff.id);
		const notesRoomId = (await HelpdeskRepository.findById(postId))!
			.internalChatRoomId!;
		const sendNote = (userId: number, publicId: string) =>
			sendChatMessage(
				{ publicId, contents: "another note" },
				{ user: userId, params: { id: String(notesRoomId) } },
			);

		await sendNote(staff.id, "mmmmmmmmmm");
		await expect(sendNote(requesterId(), "oooooooooo")).rejects.toThrow("403");
		await expect(sendNote(otherUserId(), "pppppppppp")).rejects.toThrow("403");

		const messages = await ChatRepository.findAllMessagesByRoomId(notesRoomId);
		expect(messages.map((message) => message.authorUserId)).toEqual([
			staff.id,
			staff.id,
		]);
	});

	test("a non-participant can't read the thread", async () => {
		await expect(
			loadChatMessages({
				user: otherUserId(),
				params: { id: String(threadRoomId) },
			}),
		).rejects.toThrow("403");
	});
});

describe("handling a helpdesk post", () => {
	const adminId = () => users.id(1);
	const act = (
		_action:
			| "ASSIGN_TO_ME"
			| "UNASSIGN"
			| "RESOLVE"
			| "REOPEN"
			| "ESCALATE"
			| "DEESCALATE",
		userId: number,
	) =>
		postAction({ _action }, { user: userId, params: { id: String(postId) } });
	const findPost = async () => (await HelpdeskRepository.findById(postId))!;
	const threadLines = async () =>
		(await ChatRepository.findAllMessagesByRoomId(threadRoomId))
			.filter((message) => message.type !== null)
			.map((message) => [message.type, message.authorUserId]);
	const reply = (userId: number, publicId: string) =>
		sendChatMessage(
			{ publicId, contents: "hello" },
			{ user: userId, params: { id: String(threadRoomId) } },
		);

	test("a handler assigns the post to themselves, writing a line", async () => {
		const staff = await UserFactory.createStaff();

		await act("ASSIGN_TO_ME", staff.id);

		expect((await findPost()).assignedUserId).toBe(staff.id);
		expect((await threadLines()).at(-1)).toEqual([
			"HELPDESK_ASSIGNED",
			staff.id,
		]);
	});

	test("another handler takes the post over", async () => {
		const staff = await UserFactory.createStaff();
		await act("ASSIGN_TO_ME", staff.id);

		await act("ASSIGN_TO_ME", adminId());

		expect((await findPost()).assignedUserId).toBe(adminId());
	});

	test("assigning a post one already has writes no second line", async () => {
		const staff = await UserFactory.createStaff();
		await act("ASSIGN_TO_ME", staff.id);
		await act("ASSIGN_TO_ME", staff.id);

		expect(
			(await threadLines()).filter(([type]) => type === "HELPDESK_ASSIGNED"),
		).toHaveLength(1);
	});

	test("a handler unassigns the post back to open", async () => {
		const staff = await UserFactory.createStaff();
		await act("ASSIGN_TO_ME", staff.id);

		await act("UNASSIGN", staff.id);

		expect((await findPost()).assignedUserId).toBeNull();
		expect((await threadLines()).at(-1)?.[0]).toBe("HELPDESK_UNASSIGNED");
	});

	test("resolving writes a line", async () => {
		const staff = await UserFactory.createStaff();

		await act("RESOLVE", staff.id);

		const post = await findPost();
		expect(post.outcome).toBe("RESOLVED");
		expect(post.resolvedAt).not.toBeNull();
		expect((await threadLines()).at(-1)).toEqual([
			"HELPDESK_RESOLVED",
			staff.id,
		]);
	});

	test("a handler reopens a resolved post, keeping its assignee, and the thread takes messages again", async () => {
		const staff = await UserFactory.createStaff();
		await act("ASSIGN_TO_ME", staff.id);
		await act("RESOLVE", staff.id);

		await act("REOPEN", staff.id);

		const post = await findPost();
		expect(post.resolvedAt).toBeNull();
		expect(post.outcome).toBeNull();
		expect(post.assignedUserId).toBe(staff.id);
		expect((await threadLines()).at(-1)?.[0]).toBe("HELPDESK_REOPENED");
		await reply(requesterId(), "rrrrrrrrrr");
	});

	test("a handler escalates the post and takes the escalation off", async () => {
		const staff = await UserFactory.createStaff();

		await act("ESCALATE", staff.id);
		expect((await findPost()).isEscalated).toBe(1);

		await act("DEESCALATE", adminId());
		expect((await findPost()).isEscalated).toBe(0);
	});

	test.each([
		"ASSIGN_TO_ME",
		"UNASSIGN",
		"RESOLVE",
		"REOPEN",
		"ESCALATE",
		"DEESCALATE",
	] as const)("the requester can't %s", async (handlerAction) => {
		await expect(act(handlerAction, requesterId())).rejects.toThrow("403");
	});

	test("a handler's first reply assigns the unassigned post to them", async () => {
		const staff = await UserFactory.createStaff();

		await reply(staff.id, "ssssssssss");

		expect((await findPost()).assignedUserId).toBe(staff.id);
		expect((await threadLines()).at(-1)).toEqual([
			"HELPDESK_ASSIGNED",
			staff.id,
		]);
	});

	test("a reply never changes an existing assignee", async () => {
		const staff = await UserFactory.createStaff();
		await act("ASSIGN_TO_ME", staff.id);

		await reply(adminId(), "tttttttttt");

		expect((await findPost()).assignedUserId).toBe(staff.id);
	});

	test("the requester's reply assigns nobody", async () => {
		await reply(requesterId(), "uuuuuuuuuu");

		expect((await findPost()).assignedUserId).toBeNull();
	});

	test("an internal note assigns nobody", async () => {
		const staff = await UserFactory.createStaff();

		await postAction(
			{ _action: "ADD_FIRST_NOTE", publicId: "vvvvvvvvvv", contents: "note" },
			{ user: staff.id, params: { id: String(postId) } },
		);

		expect((await findPost()).assignedUserId).toBeNull();
	});

	test("later internal notes, sent through the chat, assign nobody either", async () => {
		const staff = await UserFactory.createStaff();
		await postAction(
			{ _action: "ADD_FIRST_NOTE", publicId: "wwwwwwwwww", contents: "note" },
			{ user: staff.id, params: { id: String(postId) } },
		);
		const linesBefore = await threadLines();

		await sendChatMessage(
			{ publicId: "xxxxxxxxxx", contents: "another note" },
			{
				user: staff.id,
				params: { id: String((await findPost()).internalChatRoomId) },
			},
		);

		expect((await findPost()).assignedUserId).toBeNull();
		expect(await threadLines()).toEqual(linesBefore);
	});

	test.each([
		{ why: "resolving a resolved post", setup: ["RESOLVE"], action: "RESOLVE" },
		{ why: "unassigning an open post", setup: [], action: "UNASSIGN" },
		{ why: "reopening an unresolved post", setup: [], action: "REOPEN" },
	] as const)(
		"$why writes no line",
		async ({ setup, action: handlerAction }) => {
			const staff = await UserFactory.createStaff();
			for (const step of setup) {
				await act(step, staff.id);
			}
			const linesBefore = await threadLines();

			await act(handlerAction, adminId());

			expect(await threadLines()).toEqual(linesBefore);
		},
	);

	test("the page offers the handler what they can do to the post, the requester nothing", async () => {
		const staff = await UserFactory.createStaff();

		const asStaff = await loadPost({
			user: staff.id,
			params: { id: String(postId) },
		});
		const asRequester = await loadPost({
			user: requesterId(),
			params: { id: String(postId) },
		});

		expect(asStaff.handlerActions).toEqual([
			"ASSIGN_TO_ME",
			"RESOLVE",
			"ESCALATE",
		]);
		expect(asRequester.handlerActions).toEqual([]);
	});
});

function errorToastOf(response: unknown) {
	if (!(response instanceof Response)) return null;

	return new URLSearchParams(
		response.headers.get("location")?.split("?")[1],
	).get("__error");
}
