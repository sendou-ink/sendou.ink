import { describe, expect, test } from "vitest";
import { CUSTOM_STICKER_MAX_BYTES } from "./chat-constants";
import { customStickerFileError } from "./custom-sticker-image";

const GIF_HEADER = [..."GIF89a"].map((char) => char.charCodeAt(0));
const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0];

const file = (header: number[], size = 100, name = "sticker.gif") => {
	const bytes = new Uint8Array(size);
	bytes.set(header);
	return new File([bytes], name);
};

describe("customStickerFileError", () => {
	test.each([
		{ why: "gif", picked: file(GIF_HEADER), expected: null },
		{ why: "png named .gif", picked: file(PNG_HEADER), expected: null },
		{
			why: "gif at the size limit",
			picked: file(GIF_HEADER, CUSTOM_STICKER_MAX_BYTES),
			expected: null,
		},
		{
			why: "gif over the size limit",
			picked: file(GIF_HEADER, CUSTOM_STICKER_MAX_BYTES + 1),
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
	])("$why", async ({ picked, expected }) => {
		expect(await customStickerFileError(picked)).toBe(expected);
	});
});
