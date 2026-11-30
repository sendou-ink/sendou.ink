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

function errorToastOf(response: unknown) {
	if (!(response instanceof Response)) return null;

	return new URLSearchParams(
		response.headers.get("location")?.split("?")[1],
	).get("__error");
}
