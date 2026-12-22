import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as VodFactory from "~/db/seed/factories/VodFactory";
import { readQuery } from "~/utils/Test";
import { VODS_PAGE_BATCH_SIZE } from "../vods-constants";
import { vodsSearchParams } from "../vods-search-params";
import * as queries from "./vod-queries";

const users = UserFactory.pool();

const vods = (values: Partial<Parameters<typeof queries.vods>[0]> = {}) =>
	readQuery(() =>
		queries.vods({
			...vodsSearchParams.parse(new URLSearchParams()),
			...values,
		}),
	);

const createVods = (count: number, type: "TOURNAMENT" | "SCRIM") =>
	VodFactory.createMany(count, {
		type,
		submitterUserId: users.id(1),
		pov: { type: "USER", userId: users.id(1) },
	});

describe("vods", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("sends one page of the VoDs with the page count", async () => {
		await createVods(VODS_PAGE_BATCH_SIZE + 2, "TOURNAMENT");

		const firstPage = await vods();
		const secondPage = await vods({ page: 2 });

		expect(firstPage.vods).toHaveLength(VODS_PAGE_BATCH_SIZE);
		expect(firstPage.pagesCount).toBe(2);
		expect(secondPage.vods).toHaveLength(2);
		expect(secondPage.currentPage).toBe(2);
	});

	test("counts the pages of the VoDs matching the filters only", async () => {
		await createVods(VODS_PAGE_BATCH_SIZE, "TOURNAMENT");
		await createVods(1, "SCRIM");

		const scrims = await vods({ type: "SCRIM" });

		expect(scrims.vods).toHaveLength(1);
		expect(scrims.pagesCount).toBe(1);
	});

	test("has one empty page when nothing matches", async () => {
		await expect(vods()).resolves.toEqual({
			vods: [],
			currentPage: 1,
			pagesCount: 1,
		});
	});

	test("redirects a page past the last to the last one, keeping the filters", async () => {
		await createVods(1, "SCRIM");

		const response = await vods({ page: 3, type: "SCRIM" }).catch(
			(error) => error,
		);

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe("/vods?type=SCRIM");
	});
});
