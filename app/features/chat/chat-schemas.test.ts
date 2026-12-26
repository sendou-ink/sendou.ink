import * as v from "valibot";
import { describe, expect, test } from "vitest";
import {
	HELPDESK_MESSAGE_MAX_LENGTH,
	MESSAGE_MAX_LENGTH,
} from "./chat-constants";
import {
	sendChatMessageSchemaOf,
	sendHelpdeskChatMessageSchema,
} from "./chat-schemas";

describe("sendChatMessageSchemaOf", () => {
	const schema = sendChatMessageSchemaOf(MESSAGE_MAX_LENGTH);

	test.each([
		{
			why: "emojis and emotes counting one character each",
			contents: `${"<emoji-1f44d><emote-weapon-40>".repeat(50)}${"a".repeat(MESSAGE_MAX_LENGTH - 100)}`,
			valid: true,
		},
		{
			why: "one character past the length limit",
			contents: `${"<emoji-1f44d><emote-weapon-40>".repeat(50)}${"a".repeat(MESSAGE_MAX_LENGTH - 99)}`,
			valid: false,
		},
		{
			why: "an emoji token that is no emoji",
			contents: "hi <emoji-41>",
			valid: false,
		},
		{
			why: "an unknown emote",
			contents: "hi <emote-weapon-99999>",
			valid: false,
		},
	])("$why", ({ contents, valid }) => {
		expect(
			v.safeParse(schema, { publicId: "abcdefghij", contents }).success,
		).toBe(valid);
	});
});

describe("sendHelpdeskChatMessageSchema", () => {
	test.each([
		{
			why: "emojis and emotes counting one character each",
			contents: `${"<emoji-1f44d><emote-weapon-40>".repeat(100)}${"a".repeat(HELPDESK_MESSAGE_MAX_LENGTH - 200)}`,
			valid: true,
		},
		{
			why: "one character past the length limit",
			contents: "a".repeat(HELPDESK_MESSAGE_MAX_LENGTH + 1),
			valid: false,
		},
	])("$why", ({ contents, valid }) => {
		expect(
			v.safeParse(sendHelpdeskChatMessageSchema, {
				publicId: "abcdefghij",
				contents,
			}).success,
		).toBe(valid);
	});
});
