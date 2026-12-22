import { beforeEach, describe, expect, test } from "vitest";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import * as queries from "./plans-queries";

const users = UserFactory.pool();
const memberId = () => users.id(1);
const outsiderId = () => users.id(2);

describe("mapNoteTeams", () => {
	beforeEach(async () => {
		await users.create(2);
		await TeamFactory.create({ name: "Own", memberUserIds: [memberId()] });
		await TeamFactory.create({ name: "Other", memberUserIds: [outsiderId()] });
	});

	test("sends the viewer's own teams", async () => {
		const teams = await readQuery(() => queries.mapNoteTeams(), {
			user: memberId(),
		});

		expect(teams).toEqual([{ id: expect.any(Number), name: "Own" }]);
	});

	test("sends none to a logged out viewer", async () => {
		expect(await readQuery(() => queries.mapNoteTeams())).toEqual([]);
	});
});
