import { describe, expect, test } from "vitest";
import {
	friendActivitySortValue,
	friendSectionSortValue,
} from "./friends-constants";

describe("friendSectionSortValue", () => {
	test.each([
		{
			why: "pinned with activity",
			isPinned: true,
			activityType: "SENDOUQ",
			presence: "OFFLINE",
			expected: 0,
		},
		{
			why: "unpinned with activity",
			isPinned: false,
			activityType: "TOURNAMENT_MATCH",
			presence: "FREE_TO_PLAY",
			expected: 1,
		},
		{
			why: "pinned without activity, streaming",
			isPinned: true,
			activityType: null,
			presence: "STREAMING",
			expected: 2,
		},
		{
			why: "pinned without activity, free to play",
			isPinned: true,
			activityType: null,
			presence: "FREE_TO_PLAY",
			expected: 3,
		},
		{
			why: "pinned without activity, offline",
			isPinned: true,
			activityType: null,
			presence: "OFFLINE",
			expected: 6,
		},
		{
			why: "unpinned without activity, streaming",
			isPinned: false,
			activityType: null,
			presence: "STREAMING",
			expected: 7,
		},
		{
			why: "unpinned without activity, free to play",
			isPinned: false,
			activityType: null,
			presence: "FREE_TO_PLAY",
			expected: 8,
		},
		{
			why: "unpinned without activity, online",
			isPinned: false,
			activityType: null,
			presence: "ONLINE",
			expected: 9,
		},
		{
			why: "unpinned without activity, idle",
			isPinned: false,
			activityType: null,
			presence: "IDLE",
			expected: 10,
		},
		{
			why: "unpinned without activity, offline",
			isPinned: false,
			activityType: null,
			presence: "OFFLINE",
			expected: 11,
		},
	] as const)(
		"$why sorts as $expected",
		({ isPinned, activityType, presence, expected }) => {
			expect(friendSectionSortValue({ isPinned, activityType, presence })).toBe(
				expected,
			);
		},
	);
});

describe("friendActivitySortValue", () => {
	test.each([
		{ activityType: "SENDOUQ", expected: 4 },
		{ activityType: "LOBBY", expected: 4 },
		{ activityType: "TOURNAMENT_SUB", expected: 3 },
		{ activityType: "LOBBY_UPCOMING", expected: 3 },
		{ activityType: "SENDOUQ_MATCH", expected: 2 },
		{ activityType: "SENDOUQ_LOOKING", expected: 2 },
		{ activityType: "LOBBY_PLAYING", expected: 2 },
		{ activityType: "TOURNAMENT_MATCH", expected: 2 },
		{ activityType: "TOURNAMENT_WAITING", expected: 2 },
		{ activityType: null, expected: 0 },
	] as const)(
		"$activityType sorts as $expected",
		({ activityType, expected }) => {
			expect(friendActivitySortValue(activityType)).toBe(expected);
		},
	);
});
