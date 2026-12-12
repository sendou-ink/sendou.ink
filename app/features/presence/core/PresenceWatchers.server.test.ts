import { beforeEach, describe, expect, test } from "vitest";
import * as PresenceWatchers from "./PresenceWatchers.server";

beforeEach(() => {
	PresenceWatchers.clear();
});

describe("PresenceWatchers.replace", () => {
	test("makes the connection a watcher of each user", () => {
		PresenceWatchers.replace("a", [1, 2]);
		PresenceWatchers.replace("b", [2]);

		expect(PresenceWatchers.connectionsWatching(1)).toEqual(["a"]);
		expect(PresenceWatchers.connectionsWatching(2)).toEqual(["a", "b"]);
	});

	test("replaces the watched users wholesale", () => {
		PresenceWatchers.replace("a", [1, 2]);
		PresenceWatchers.replace("a", [2, 3]);

		expect(PresenceWatchers.connectionsWatching(1)).toEqual([]);
		expect(PresenceWatchers.connectionsWatching(2)).toEqual(["a"]);
		expect(PresenceWatchers.connectionsWatching(3)).toEqual(["a"]);
	});

	test("counts a user listed twice once", () => {
		PresenceWatchers.replace("a", [1, 1]);

		expect(PresenceWatchers.connectionsWatching(1)).toEqual(["a"]);
	});
});

describe("PresenceWatchers.remove", () => {
	test("stops the connection watching anyone and leaves other connections be", () => {
		PresenceWatchers.replace("a", [1, 2]);
		PresenceWatchers.replace("b", [1]);

		PresenceWatchers.remove("a");

		expect(PresenceWatchers.connectionsWatching(1)).toEqual(["b"]);
		expect(PresenceWatchers.connectionsWatching(2)).toEqual([]);
	});

	test("ignores a connection watching no one", () => {
		PresenceWatchers.remove("a");

		expect(PresenceWatchers.connectionsWatching(1)).toEqual([]);
	});
});
