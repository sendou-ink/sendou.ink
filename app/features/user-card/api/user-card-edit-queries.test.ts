import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import * as queries from "./user-card-edit-queries";

const users = UserFactory.pool();
const viewerId = () => users.id(1);

describe("userCardEditForm", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("needs a logged in user", async () => {
		await expect(
			readQuery(() => queries.userCardEditForm()),
		).rejects.toMatchObject({ status: 401 });
	});

	test("is the viewer's own card", async () => {
		const data = await readQuery(() => queries.userCardEditForm(), {
			user: viewerId(),
		});

		expect(data.card.id).toBe(viewerId());
		expect(data.hasLinkedPlayer).toBe(false);
		expect(data.verifiedPeakXp).toBeNull();
	});
});
