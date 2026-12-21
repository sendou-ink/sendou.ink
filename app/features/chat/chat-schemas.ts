import * as v from "valibot";
import { hidden, textField } from "~/form/fields";
import { SHORT_NANOID_LENGTH } from "~/utils/id";
import {
	HELPDESK_MESSAGE_MAX_LENGTH,
	MESSAGE_MAX_LENGTH,
	messageMaxRawLength,
} from "./chat-constants";
import * as Emojis from "./core/Emojis";
import * as Emotes from "./core/Emotes";
import * as Mentions from "./core/Mentions";
import * as Replies from "./core/Replies";
import * as Stickers from "./core/Stickers";

/** A chat message counting at most `maxLength` characters, see `messageMaxLength`. */
export function sendChatMessageSchemaOf(maxLength: number) {
	return v.object({
		publicId: hidden(v.pipe(v.string(), v.length(SHORT_NANOID_LENGTH))),
		contents: v.pipe(
			textField({
				maxLength: messageMaxRawLength(maxLength),
				placeholder: "placeholders.chatMessage",
				validate: {
					func: (contents) =>
						Mentions.visibleLength(
							Emotes.collapseTokens(
								Emojis.collapseTokens(
									Stickers.split(Replies.split(contents).rest).text,
								),
							),
						) <= maxLength,
					message: "forms:errors.messageTooLong",
				},
			}),
			v.check(Stickers.hasValid, "forms:errors.invalidSticker"),
			v.check(Replies.hasValid, "forms:errors.invalidReply"),
			v.check(Emojis.hasValid, "forms:errors.invalidEmoji"),
			v.check(Emotes.hasValid, "forms:errors.invalidEmote"),
			v.check(
				(contents) => Replies.split(contents).rest.length > 0,
				"forms:errors.required",
			),
		),
	});
}

export const sendChatMessageSchema =
	sendChatMessageSchemaOf(MESSAGE_MAX_LENGTH);

/** A message of a helpdesk thread or notes room. */
export const sendHelpdeskChatMessageSchema = sendChatMessageSchemaOf(
	HELPDESK_MESSAGE_MAX_LENGTH,
);
