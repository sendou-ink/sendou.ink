import { isResponseEnvelope, redirect } from "@solidjs/web";
import * as v from "valibot";
import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { errorToast } from "~/utils/remix.server";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
} from "~/utils/Test";
import { defineFormMutation, defineMutation } from "./mutation.server";

const users = UserFactory.pool();
const actorId = () => users.id(1);

const echoUserId = defineMutation(
	v.number(),
	async (input, { user }) => `${input}:${user.id}`,
);

const saveName = defineFormMutation(
	v.object({ name: v.pipe(v.string(), v.minLength(3)) }),
	async (values) => values.name,
);

const failWithToast = defineFormMutation(v.object({}), async () =>
	errorToast("Not today"),
);

const throwRedirect = defineFormMutation(v.object({}), async () => {
	throw redirect("/builds");
});

describe("defineMutation", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("runs the handler with the parsed input and the user", async () => {
		const result = await callMutation(() => echoUserId(5), {
			user: actorId(),
		});

		expect(result).toBe(`5:${actorId()}`);
	});

	test("answers an input not fitting the schema with a 400", async () => {
		const thrown = await callMutation(
			() => echoUserId("5" as unknown as number),
			{ user: actorId() },
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(400);
	});

	test("answers a call without a user with a 401", async () => {
		const thrown = await callMutation(() => echoUserId(5)).catch(
			(error: unknown) => error,
		);

		expect((thrown as Response).status).toBe(401);
	});
});

describe("defineFormMutation", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("answers invalid values with field errors", async () => {
		const result = await callMutation(() => saveName({ name: "ab" }), {
			user: actorId(),
		});

		expect(result).toEqual({ fieldErrors: { name: expect.any(String) } });
	});

	test("runs the handler with valid values", async () => {
		const result = await callMutation(() => saveName({ name: "abc" }), {
			user: actorId(),
		});

		expect(result).toBe("abc");
	});

	test("answers an error toast with its redirect, marked as one", async () => {
		const thrown = await callMutationAnswer(() => failWithToast({}), {
			user: actorId(),
		});

		assertResponseErrored(thrown, "Not today");
		expect((thrown as Response).status).toBe(302);
		expect(isResponseEnvelope(thrown) && thrown.value).toEqual({
			isErrorToast: true,
		});
	});

	test("leaves any other thrown redirect as it is", async () => {
		const thrown = await callMutationAnswer(() => throwRedirect({}), {
			user: actorId(),
		});

		expect((thrown as Response).headers.get("Location")).toBe("/builds");
		expect(isResponseEnvelope(thrown)).toBe(false);
	});
});
