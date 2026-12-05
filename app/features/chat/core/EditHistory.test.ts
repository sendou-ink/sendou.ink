import { describe, expect, test } from "vitest";
import * as EditHistory from "./EditHistory";

const at = (draft: string) => ({ draft, caret: draft.length });

function recordAll(
	edits: ReadonlyArray<
		readonly [draft: string, kind: EditHistory.EditKind, now: number]
	>,
) {
	return edits.reduce(
		(history, [draft, kind, now]) =>
			EditHistory.record(history, at(draft), kind, now),
		EditHistory.create(),
	);
}

function undoneDrafts(history: EditHistory.History) {
	const drafts: string[] = [];
	let current = history;
	while (true) {
		const result = EditHistory.undo(current);
		if (!result) return drafts;
		drafts.push(result.snapshot.draft);
		current = result.history;
	}
}

describe("EditHistory.record", () => {
	test("folds a run of typing into one step", () => {
		const history = recordAll([
			["h", "insert", 0],
			["hi", "insert", 100],
			["hi!", "insert", 200],
		]);

		expect(undoneDrafts(history)).toEqual([""]);
	});

	test.each([
		{
			why: "a pause in typing",
			edits: [
				["a", "insert", 0],
				["ab", "insert", 2_000],
			],
			expected: ["a", ""],
		},
		{
			why: "deleting after typing",
			edits: [
				["ab", "insert", 0],
				["a", "delete", 100],
			],
			expected: ["ab", ""],
		},
		{
			why: "an edit other than typing",
			edits: [
				["a", "other", 0],
				["ab", "other", 100],
			],
			expected: ["a", ""],
		},
	] as const)("starts a new step after $why", ({ edits, expected }) => {
		expect(undoneDrafts(recordAll(edits))).toEqual(expected);
	});

	test("only moves the caret when the draft is the same", () => {
		const history = EditHistory.record(
			recordAll([["hello", "insert", 0]]),
			{ draft: "hello", caret: 2 },
			"other",
			100,
		);

		expect(history.entries).toEqual([at(""), { draft: "hello", caret: 2 }]);
	});

	test("drops the steps that could be redone", () => {
		const undone = EditHistory.undo(
			recordAll([
				["a", "other", 0],
				["ab", "other", 0],
			]),
		)!.history;
		const history = EditHistory.record(undone, at("ac"), "other", 0);

		expect(history.entries.map((entry) => entry.draft)).toEqual([
			"",
			"a",
			"ac",
		]);
		expect(EditHistory.redo(history)).toBeNull();
	});

	test("typing right after an undo starts a new step", () => {
		const undone = EditHistory.undo(
			recordAll([
				["a", "insert", 0],
				["", "delete", 2_000],
			]),
		)!.history;
		const history = EditHistory.record(undone, at("ab"), "insert", 2_100);

		expect(undoneDrafts(history)).toEqual(["a", ""]);
	});
});

describe("EditHistory.undo", () => {
	test("returns null with nothing to undo", () => {
		expect(EditHistory.undo(EditHistory.create())).toBeNull();
	});
});

describe("EditHistory.redo", () => {
	test("steps forward again after an undo", () => {
		const history = recordAll([["a", "other", 0]]);
		const undone = EditHistory.undo(history)!;
		const redone = EditHistory.redo(undone.history);

		expect(undone.snapshot.draft).toBe("");
		expect(redone?.snapshot.draft).toBe("a");
	});

	test("returns null with nothing to redo", () => {
		expect(EditHistory.redo(recordAll([["a", "other", 0]]))).toBeNull();
	});
});
