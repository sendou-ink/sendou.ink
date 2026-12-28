import { beforeEach, describe, expect, test } from "vitest";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { invariant } from "~/utils/invariant";
import { readQuery } from "~/utils/Test";
import * as TeamRepository from "../TeamRepository.server";
import * as queries from "./team-queries";

const users = UserFactory.pool();
const ownerId = () => users.id(1);
const memberId = () => users.id(2);
const outsiderId = () => users.id(3);

describe("team queries", () => {
	let customUrl: string;

	const inviteCode = async () => {
		const team = await TeamRepository.findByCustomUrl(customUrl, {
			includeInviteCode: true,
		});
		invariant(team?.inviteCode, "The team has no invite code");

		return team.inviteCode;
	};

	beforeEach(async () => {
		await users.create(3);

		const team = await TeamFactory.create({
			name: "Team 1",
			memberUserIds: [ownerId(), memberId()],
		});
		customUrl = team.customUrl;
	});

	test("teamLayout throws a 404 for an unknown team", async () => {
		await expect(
			readQuery(() => queries.teamLayout("no-such-team")),
		).rejects.toMatchObject({ status: 404 });
	});

	test("teamLayout has its members' user cards", async () => {
		const data = await readQuery(() => queries.teamLayout(customUrl));

		expect(
			Object.keys(data.userCards)
				.map(Number)
				.sort((a, b) => a - b),
		).toEqual([ownerId(), memberId()].sort((a, b) => a - b));
	});

	test("teamEditForm sends one who can't edit the team to its page", async () => {
		await expect(
			readQuery(() => queries.teamEditForm(customUrl), { user: memberId() }),
		).rejects.toMatchObject({ status: 302 });
	});

	test("teamRoster is a 403 to one who can't manage the roster", async () => {
		await expect(
			readQuery(() => queries.teamRoster(customUrl), { user: outsiderId() }),
		).rejects.toMatchObject({ status: 403 });
	});

	test.each([
		{ why: "a valid code", code: "valid", expected: "VALID" },
		{ why: "a code of the wrong length", code: "abc", expected: "SHORT_CODE" },
		{ why: "a missing code", code: null, expected: "SHORT_CODE" },
		{
			why: "a wrong code",
			code: "0123456789",
			expected: "INVITE_CODE_WRONG",
		},
	])("teamJoin validates $why", async ({ code, expected }) => {
		const codeToUse = code === "valid" ? await inviteCode() : code;

		const data = await readQuery(() => queries.teamJoin(customUrl, codeToUse), {
			user: outsiderId(),
		});

		expect(data.validation).toBe(expected);
	});

	test("teamJoin sends a member to the team's page", async () => {
		const code = await inviteCode();

		await expect(
			readQuery(() => queries.teamJoin(customUrl, code), { user: memberId() }),
		).rejects.toMatchObject({ status: 302 });
	});
});
