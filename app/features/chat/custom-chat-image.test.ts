import * as v from "valibot";
import { describe, expect, test } from "vitest";
import { CUSTOM_IMAGE_LIMITS } from "./chat-constants";
import { customImageFileError, customImageValue } from "./custom-chat-image";

const GIF_HEADER = [..."GIF89a"].map((char) => char.charCodeAt(0));
const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0];
const WEBP_HEADER = [..."RIFF\0\0\0\0WEBPVP8 "].map((char) =>
	char.charCodeAt(0),
);

const STICKER_MAX_BYTES = CUSTOM_IMAGE_LIMITS.STICKER.maxBytes;
const EMOTE_MAX_BYTES = CUSTOM_IMAGE_LIMITS.EMOTE.maxBytes;

const file = (header: number[], size = 100, name = "sticker.gif") => {
	const bytes = new Uint8Array(size);
	bytes.set(header);
	return new File([bytes], name);
};

describe("customImageFileError", () => {
	test.each([
		{ why: "gif", picked: file(GIF_HEADER), expected: null },
		{ why: "png named .gif", picked: file(PNG_HEADER), expected: null },
		{
			why: "gif at the size limit",
			picked: file(GIF_HEADER, STICKER_MAX_BYTES),
			expected: null,
		},
		{
			why: "gif over the size limit",
			picked: file(GIF_HEADER, STICKER_MAX_BYTES + 1),
			expected: "forms:errors.stickerTooLarge",
		},
		{
			why: "jpeg",
			picked: file(JPEG_HEADER),
			expected: "forms:errors.stickerFormat",
		},
		{
			why: "not an image",
			picked: file([0x3c, 0x73, 0x76, 0x67], 100, "sticker.svg"),
			expected: "forms:errors.stickerFormat",
		},
	])("sticker: $why", async ({ picked, expected }) => {
		expect(await customImageFileError(picked, "STICKER")).toBe(expected);
	});

	test.each([
		{ why: "png", picked: file(PNG_HEADER), expected: null },
		{
			why: "png at the size limit",
			picked: file(PNG_HEADER, EMOTE_MAX_BYTES),
			expected: null,
		},
		{
			why: "png over the emote size limit, under the sticker one",
			picked: file(PNG_HEADER, EMOTE_MAX_BYTES + 1),
			expected: "forms:errors.emoteTooLarge",
		},
		{
			why: "jpeg",
			picked: file(JPEG_HEADER),
			expected: "forms:errors.emoteFormat",
		},
	])("emote: $why", async ({ picked, expected }) => {
		expect(await customImageFileError(picked, "EMOTE")).toBe(expected);
	});
});

/** What `FileReader.readAsDataURL` gives: labeled with the file's type, which the browser takes from its extension. */
const dataUrl = (header: number[], mimeType: string) => {
	const bytes = new Uint8Array(100);
	bytes.set(header);
	return `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
};

describe("customImageValue", () => {
	test.each([
		{ why: "png", image: dataUrl(PNG_HEADER, "image/png"), expected: [] },
		{
			why: "webp named .jpg",
			image: dataUrl(WEBP_HEADER, "image/jpeg"),
			expected: [],
		},
		{
			why: "png named .jpg",
			image: dataUrl(PNG_HEADER, "image/jpeg"),
			expected: [],
		},
		{
			why: "gif with no extension",
			image: dataUrl(GIF_HEADER, "application/octet-stream"),
			expected: [],
		},
		{
			why: "jpeg named .png",
			image: dataUrl(JPEG_HEADER, "image/png"),
			expected: ["forms:errors.emoteFormat"],
		},
		{
			why: "not base64",
			image: "data:image/png,hello",
			expected: ["forms:errors.emoteFormat"],
		},
		{
			why: "not a data url",
			image: "https://sendou.ink/emote.png",
			expected: ["forms:errors.emoteFormat"],
		},
	])("$why", ({ image, expected }) => {
		const result = v.safeParse(customImageValue("EMOTE"), image);

		expect(result.issues?.map((issue) => issue.message) ?? []).toEqual(
			expected,
		);
	});
});
