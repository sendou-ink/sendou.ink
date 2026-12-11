// twin-of: plus.suggestions.browser.test.tsx@a98a309c04ed
import { describe, expect, test } from "vitest";
import type * as PlusSuggestionRepository from "~/features/plus-suggestions/PlusSuggestionRepository.server";
import type { LoggedInUser } from "~/root-loader.server";
import { databaseTimestampNow } from "~/utils/dates";
import { render } from "~/utils/test-render.solid";
import { PlusSuggestionComments } from "./plus.suggestions";

const AUTHOR = {
	id: 5,
	username: "Suggester",
};

const AUTHOR_AS_LOGGED_IN_USER = { id: AUTHOR.id };

const suggestedUser = (id: number, username: string) => ({
	id,
	username,
	customUrl: null,
	avatar: null,
});

const NOW_TIMESTAMP = databaseTimestampNow();

const suggestionOf = (
	suggested: ReturnType<typeof suggestedUser>,
	entryId: number,
): PlusSuggestionRepository.FindAllByMonthItem => ({
	tier: 2,
	suggested,
	entries: [
		{
			id: entryId,
			text: "Great player, deserves a spot",
			createdAtRelative: "3 days ago",
			createdAt: NOW_TIMESTAMP,
			updatedAt: null,
			updatedAtRelative: null,
			author: AUTHOR,
			permissions: {
				EDIT: [AUTHOR.id],
				DELETE: [AUTHOR.id],
			},
		},
	],
});

describe("PlusSuggestionComments", () => {
	test("deleting the suggestion itself warns about the suggestion, not a comment", async () => {
		const suggestions = [
			suggestionOf(suggestedUser(10, "Suggested One"), 100),
			suggestionOf(suggestedUser(11, "Suggested Two"), 101),
		];

		const screen = await render(
			() => (
				<PlusSuggestionComments
					suggestion={suggestions[0]}
					deleteButtonArgs={{
						suggested: suggestions[0].suggested,
						tier: "2",
					}}
					defaultOpen
				/>
			),
			{ user: AUTHOR_AS_LOGGED_IN_USER as LoggedInUser },
		);

		await screen.getByLabelText("Delete comment").click();

		await expect
			.element(
				screen.getByText("Delete your suggestion of Suggested One to +2?"),
			)
			.toBeVisible();
	});
});
