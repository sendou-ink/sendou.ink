import { subHours } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as PlusSuggestionFactory from "~/db/seed/factories/PlusSuggestionFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	nextNonCompletedVoting,
	rangeToMonthYear,
} from "~/features/plus-voting/core";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { wrappedAction } from "~/utils/Test";
import * as PlusSuggestionRepository from "../PlusSuggestionRepository.server";
import type {
	editSuggestionFormSchema,
	suggestionActionSchema,
} from "../plus-suggestions-schemas";
import { action } from "./plus.suggestions.server";

const editSuggestionAction = wrappedAction<typeof editSuggestionFormSchema>({
	action,
	isJsonSubmission: true,
});
const suggestionsPageAction = wrappedAction<typeof suggestionActionSchema>({
	action,
});

// suggestions are locked during a voting and unreachable once no voting is scheduled
const BETWEEN_VOTINGS = new Date("2026-12-10T12:00:00Z");

const FORBIDDEN = "Response thrown with status code: 403";
const UNAUTHORIZED = "Response thrown with status code: 401";

const SUGGESTION_TEXT = "They would fit right in";
const COMMENT_TEXT = "Played with them, agreed";

const users = UserFactory.pool();
const suggesterId = () => users.id(1);
const commenterId = () => users.id(2);
const bystanderId = () => users.id(3);
const candidateId = () => users.id(4);

describe("action", () => {
	let suggestionId: number;
	let commentId: number;

	const editSuggestion = (actorId: number | undefined, entryId: number) =>
		editSuggestionAction(
			{ _action: "EDIT_SUGGESTION", suggestionId: entryId, comment: "Edited" },
			{ user: actorId },
		);

	const deleteEntry = (actorId: number | undefined, entryId: number) =>
		suggestionsPageAction(
			{ _action: "DELETE_COMMENT", suggestionId: entryId },
			{ user: actorId },
		);

	const entryTextsNow = async () => {
		const voting = nextNonCompletedVoting(new Date());
		invariant(voting, "No upcoming voting");

		const suggestions = await PlusSuggestionRepository.findAllByMonth(
			rangeToMonthYear(voting),
		);

		return suggestions.flatMap((suggestion) =>
			suggestion.entries.map((entry) => entry.text),
		);
	};

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(BETWEEN_VOTINGS);

		await UserFactory.createAdmin();
		await users.create(4);
		for (const memberId of [suggesterId(), commenterId(), bystanderId()]) {
			await UserFactory.grant(memberId, { plusTier: 1 });
		}

		// the oldest entry is the suggestion itself, the rest its comments
		const suggestion = await PlusSuggestionFactory.create({
			authorId: suggesterId(),
			suggestedId: candidateId(),
			text: SUGGESTION_TEXT,
			createdAt: dateToDatabaseTimestamp(subHours(new Date(), 2)),
		});
		const comment = await PlusSuggestionFactory.create({
			authorId: commenterId(),
			suggestedId: candidateId(),
			text: COMMENT_TEXT,
			createdAt: dateToDatabaseTimestamp(subHours(new Date(), 1)),
		});
		suggestionId = suggestion.id;
		commentId = comment.id;
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("the author edits their suggestion", async () => {
		const response = await editSuggestion(suggesterId(), suggestionId);

		expect(response.status).toBe(302);
		expect(await entryTextsNow()).toEqual(["Edited", COMMENT_TEXT]);
	});

	test.each([
		{ why: "another plus member", actor: bystanderId },
		{ why: "the suggested user", actor: candidateId },
		{ why: "a member who commented on it", actor: commenterId },
	])("rejects $why editing the suggestion", async ({ actor }) => {
		await expect(editSuggestion(actor(), suggestionId)).rejects.toThrow(
			FORBIDDEN,
		);

		expect(await entryTextsNow()).toEqual([SUGGESTION_TEXT, COMMENT_TEXT]);
	});

	test("rejects editing a comment, even by its author", async () => {
		await expect(editSuggestion(commenterId(), commentId)).rejects.toThrow(
			FORBIDDEN,
		);

		expect(await entryTextsNow()).toEqual([SUGGESTION_TEXT, COMMENT_TEXT]);
	});

	test("the author deletes their comment", async () => {
		const response = await deleteEntry(commenterId(), commentId);

		expect(response).toBeNull();
		expect(await entryTextsNow()).toEqual([SUGGESTION_TEXT]);
	});

	test.each([
		{ why: "another plus member", actor: bystanderId },
		{ why: "the suggested user", actor: candidateId },
		{ why: "the member who made the suggestion", actor: suggesterId },
	])("rejects $why deleting the comment", async ({ actor }) => {
		await expect(deleteEntry(actor(), commentId)).rejects.toThrow(FORBIDDEN);

		expect(await entryTextsNow()).toEqual([SUGGESTION_TEXT, COMMENT_TEXT]);
	});

	test.each([
		{ why: "its author once it has comments", actor: suggesterId },
		{ why: "a member who commented on it", actor: commenterId },
	])("rejects $why deleting the suggestion", async ({ actor }) => {
		await expect(deleteEntry(actor(), suggestionId)).rejects.toThrow(FORBIDDEN);

		expect(await entryTextsNow()).toEqual([SUGGESTION_TEXT, COMMENT_TEXT]);
	});

	test.each([
		{ why: "editing a suggestion", attempt: editSuggestion },
		{ why: "deleting a suggestion", attempt: deleteEntry },
	])("rejects a logged-out visitor $why", async ({ attempt }) => {
		await expect(attempt(undefined, suggestionId)).rejects.toThrow(
			UNAUTHORIZED,
		);

		expect(await entryTextsNow()).toEqual([SUGGESTION_TEXT, COMMENT_TEXT]);
	});
});
