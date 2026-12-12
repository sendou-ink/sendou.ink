import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/persisted-state/persisted-state-test-utils";
import { readBeforeAskingPersisted } from "./helpdesk-persisted";

describe("readBeforeAskingPersisted", () => {
	test("round-trips", () => {
		assertRoundTrips(readBeforeAskingPersisted, [true, false]);
	});

	test("malformed values decode to the default", () => {
		assertDecodesToDefault(readBeforeAskingPersisted, ["yes", "{"]);
	});
});
