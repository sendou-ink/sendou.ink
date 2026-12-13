import * as v from "valibot";
import { describe, expect, test } from "vitest";
import { getFormFieldMetadata } from "~/form/fields";
import {
	HELPDESK_POST,
	type HelpdeskCategory as HelpdeskCategoryType,
	type HelpdeskOneClickAction,
	type HelpdeskPostFields,
} from "../helpdesk-constants";
import {
	HELPDESK_REQUEST_SCHEMAS,
	newSitePostSchema,
} from "../helpdesk-schemas";
import * as HelpdeskCategory from "./HelpdeskCategory";

describe("newSitePostSchema", () => {
	test("accepts an X Rank player id", () => {
		const result = v.safeParse(newSitePostSchema, {
			category: "LINK_X_RANK",
			playerId: "123",
			message: null,
			images: [],
		});

		expect(result.success).toBe(true);
	});

	test.each([
		{ why: "a whole link", playerId: "https://sendou.ink/xsearch/player/123" },
		{ why: "a name", playerId: "Sendou" },
		{ why: "nothing", playerId: "" },
	])("rejects $why as the X Rank player id", ({ playerId }) => {
		const result = v.safeParse(newSitePostSchema, {
			category: "LINK_X_RANK",
			playerId,
			message: null,
		});

		expect(result.success).toBe(false);
	});

	const webp = "data:image/webp;base64,AAAA";

	test.each([
		{
			why: "a webp and a jpeg",
			images: [webp, "data:image/jpeg;base64,AAAA"],
			success: true,
		},
		{ why: "a png", images: ["data:image/png;base64,AAAA"], success: false },
		{
			why: "something else than a data URL",
			images: ["https://x.com/a.webp"],
			success: false,
		},
		{
			why: "too many images",
			images: Array(HELPDESK_POST.IMAGES_MAX_COUNT + 1).fill(webp),
			success: false,
		},
	])("images: $why → valid $success", ({ images, success }) => {
		const result = v.safeParse(newSitePostSchema, {
			category: "OTHER",
			message: "Look",
			images,
		});

		expect(result.success).toBe(success);
	});

	test("requires a message where the category has nothing else to go on", () => {
		const result = v.safeParse(newSitePostSchema, {
			category: "OTHER",
			message: "",
		});

		expect(result.success).toBe(false);
	});
});

describe("X Rank player id field", () => {
	const metadata = getFormFieldMetadata(
		HELPDESK_REQUEST_SCHEMAS.LINK_X_RANK.entries.playerId,
	);
	const transform = (value: string) =>
		metadata?.type === "text-field" && metadata.transformValue
			? metadata.transformValue(value)
			: value;

	test.each([
		{
			why: "a full link",
			value: "https://sendou.ink/xsearch/player/123",
			expected: "123",
		},
		{
			why: "a link with a trailing slash",
			value: "https://sendou.ink/xsearch/player/123/",
			expected: "123",
		},
		{
			why: "a link with a query string",
			value: "https://sendou.ink/xsearch/player/123?tab=2",
			expected: "123",
		},
		{
			why: "a link without the scheme",
			value: "sendou.ink/xsearch/player/9",
			expected: "9",
		},
		{ why: "a bare id with whitespace", value: " 456 ", expected: "456" },
		{ why: "unrelated text", value: "Sendou", expected: "Sendou" },
	])("reduces $why to $expected", ({ value, expected }) => {
		expect(transform(value)).toBe(expected);
	});
});

describe("HelpdeskCategory.splitRequest", () => {
	test("keeps the category, message and images apart from the category's fields", () => {
		expect(
			HelpdeskCategory.splitRequest({
				category: "REQUEST_ROLE",
				role: "ARTIST",
				workUrl: null,
				message: "I draw",
				images: ["data:image/webp;base64,AAAA"],
			}),
		).toEqual({
			category: "REQUEST_ROLE",
			message: "I draw",
			fields: { role: "ARTIST", workUrl: null },
			images: ["data:image/webp;base64,AAAA"],
		});
	});
});

describe("HelpdeskCategory.factsOf", () => {
	test("reads each field as the kind of fact its form field is", () => {
		expect(
			HelpdeskCategory.factsOf("REQUEST_ROLE", {
				role: "VIDEO_ADDER",
				workUrl: "https://youtube.com/@me",
			}),
		).toEqual([
			{
				label: "forms:labels.helpdeskRole",
				type: "OPTION",
				labelKey: "forms:options.helpdeskRole.VIDEO_ADDER",
			},
			{
				label: "forms:labels.helpdeskWorkUrl",
				type: "URL",
				value: "https://youtube.com/@me",
			},
		]);
	});

	test("reads a picked user as a user fact", () => {
		expect(HelpdeskCategory.factsOf("MERGE_ACCOUNTS", { oldUser: 42 })).toEqual(
			[{ label: "forms:labels.helpdeskOldAccount", type: "USER", userId: 42 }],
		);
	});

	test("leaves out empty fields and fields the category doesn't have", () => {
		expect(
			HelpdeskCategory.factsOf("BUG_REPORT", {
				pageUrl: null,
				friendCode: "1234-5678-9012",
			}),
		).toEqual([]);
	});

	test("reads a field with a link prefix as a link", () => {
		expect(
			HelpdeskCategory.factsOf("LINK_X_RANK", { playerId: "123" }),
		).toEqual([
			{
				label: "forms:labels.helpdeskXRankPlayerId",
				type: "URL",
				value: "https://sendou.ink/xsearch/player/123",
			},
		]);
	});

	test("reads plain text fields as text", () => {
		expect(
			HelpdeskCategory.factsOf("CHANGE_FRIEND_CODE", {
				friendCode: "1234-5678-9012",
			}),
		).toEqual([
			{
				label: "forms:labels.friendCode",
				type: "TEXT",
				value: "1234-5678-9012",
			},
		]);
	});
});

describe("HelpdeskCategory.userIdsOf", () => {
	test("lists the users the fields refer to", () => {
		expect(
			HelpdeskCategory.userIdsOf("MERGE_ACCOUNTS", { oldUser: 7 }),
		).toEqual([7]);
		expect(HelpdeskCategory.userIdsOf("OTHER", {})).toEqual([]);
	});
});

describe("HelpdeskCategory.oneClickActionOf", () => {
	test.each<{
		category: HelpdeskCategoryType;
		fields: HelpdeskPostFields;
		expected: HelpdeskOneClickAction | null;
	}>([
		{
			category: "REQUEST_ROLE",
			fields: { role: "ARTIST" },
			expected: "GRANT_ARTIST",
		},
		{
			category: "REQUEST_ROLE",
			fields: { role: "VIDEO_ADDER" },
			expected: "GRANT_VIDEO_ADDER",
		},
		{ category: "REQUEST_ROLE", fields: { role: "UNKNOWN" }, expected: null },
		{
			category: "CHANGE_FRIEND_CODE",
			fields: { friendCode: "1234-1234-1234" },
			expected: "UPDATE_FRIEND_CODE",
		},
		{
			category: "LINK_X_RANK",
			fields: { playerId: "1" },
			expected: "LINK_PLAYER",
		},
		{
			category: "MERGE_ACCOUNTS",
			fields: { oldUser: 1 },
			expected: null,
		},
		{ category: "BUG_REPORT", fields: {}, expected: null },
		{ category: "OTHER", fields: {}, expected: null },
	])("$category $fields → $expected", ({ category, fields, expected }) => {
		expect(HelpdeskCategory.oneClickActionOf(category, fields)).toBe(expected);
	});
});
