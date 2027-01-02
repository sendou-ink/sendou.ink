import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as VodFactory from "~/db/seed/factories/VodFactory";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { callMutation, type TestUser } from "~/utils/Test";
import * as VodRepository from "../VodRepository.server";
import * as mutations from "./vod-mutations";

const saveVod = (
	values: Parameters<typeof mutations.saveVod>[0],
	{ user }: { user: TestUser },
) =>
	callMutation<unknown>(() => mutations.saveVod(values), {
		user,
	}) as Promise<Response>;

const users = UserFactory.pool();
const povUserId = () => users.id(1);
const submitterId = () => users.id(2);

const weaponPoolOf = (count: number) =>
	Array.from({ length: count }, () => ({
		id: 1000 as MainWeaponId,
		isFavorite: false,
	}));

const vodFields = ({
	type,
	weapon,
	teamOneCount = 0,
	teamTwoCount = 0,
	pov = type === "CAST" ? undefined : { type: "NAME", name: "Sendou" },
}: {
	type: "TOURNAMENT" | "CAST";
	weapon?: MainWeaponId;
	teamOneCount?: number;
	teamTwoCount?: number;
	pov?: { type: "USER"; userId?: number } | { type: "NAME"; name: string };
}) => ({
	youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
	title: "Grand finals",
	date: Temporal.PlainDate.from("2025-01-01"),
	type,
	teamSize: "4" as const,
	pov,
	matches: [
		{
			startsAt: "0:00",
			mode: "SZ" as const,
			stageId: 1 as const,
			weapon,
			weaponsTeamOne: weaponPoolOf(teamOneCount),
			weaponsTeamTwo: weaponPoolOf(teamTwoCount),
		},
	],
});

describe("saveVod", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { roles: ["VIDEO_ADDER"] });
		await users.create(2);
	});

	test.each([
		{
			why: "with the POV player's weapon",
			fields: { type: "TOURNAMENT", weapon: 1000 },
		},
		{
			why: "cast with full teams",
			fields: { type: "CAST", teamOneCount: 4, teamTwoCount: 4 },
		},
	] as const)("saves a vod $why", async ({ fields }) => {
		const response = await saveVod(vodFields(fields), { user: "regular" });

		expect(response.headers.get("Location")).toMatch(/^\/vods\/\d+$/);
	});

	test.each([
		{
			why: "without the POV player's weapon",
			fields: { type: "TOURNAMENT" },
			expected: { "matches[0].weapon": "forms:errors.required" },
		},
		{
			why: "whose POV player was never picked",
			fields: { type: "TOURNAMENT", weapon: 1000, pov: { type: "USER" } },
			expected: { pov: "forms:errors.required" },
		},
		{
			why: "cast missing a weapon",
			fields: { type: "CAST", teamOneCount: 4, teamTwoCount: 3 },
			expected: { "matches[0].weaponsTeamTwo": "forms:errors.required" },
		},
	] as const)("rejects a vod $why", async ({ fields, expected }) => {
		const response = await saveVod(vodFields(fields), { user: "regular" });

		expect(response).toEqual({ fieldErrors: expected });
	});

	// the POV field is hidden for a cast but keeps the value picked before switching the type
	test("drops a POV picked before switching the type to cast", async () => {
		const response = await saveVod(
			vodFields({
				type: "CAST",
				teamOneCount: 4,
				teamTwoCount: 4,
				pov: { type: "USER", userId: povUserId() },
			}),
			{ user: "regular" },
		);
		const vodId = Number(response.headers.get("Location")!.split("/").at(-1));

		const vod = await VodRepository.findVodById(vodId);

		expect(vod!.pov).toBeUndefined();
		expect(await VodRepository.findByUserId(povUserId())).toEqual([]);
	});

	test("lets the POV player edit the vod without the video adder role", async () => {
		const vod = await VodFactory.create({
			submitterUserId: submitterId(),
			pov: { type: "USER", userId: povUserId() },
		});

		const response = await saveVod(
			{
				...vodFields({
					type: "TOURNAMENT",
					weapon: 1000,
					pov: { type: "USER", userId: povUserId() },
				}),
				vodToEditId: vod.id,
			},
			{ user: povUserId() },
		);

		expect(response.headers.get("Location")).toBe(`/vods/${vod.id}`);
	});

	test("lets the POV player change the video, title, type and POV without the video adder role", async () => {
		const vod = await VodFactory.create({
			submitterUserId: submitterId(),
			title: "Original title",
			youtubeUrl: "https://www.youtube.com/watch?v=original",
			pov: { type: "USER", userId: povUserId() },
		});

		await saveVod(
			{
				...vodFields({
					type: "CAST",
					teamOneCount: 4,
					teamTwoCount: 4,
				}),
				vodToEditId: vod.id,
			},
			{ user: povUserId() },
		);

		const edited = await VodRepository.findVodById(vod.id);

		expect(edited).toMatchObject({
			title: "Grand finals",
			youtubeId: "dQw4w9WgXcQ",
			type: "CAST",
		});
		expect(edited?.pov).toBeUndefined();
	});
});
