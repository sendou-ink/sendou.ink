import type { Duration } from "date-fns";
import { describe, expect, test } from "vitest";
import { publicCacheControl } from "./cache-control";

describe("publicCacheControl", () => {
	test.each<[Duration, string]>([
		[{ hours: 6 }, "public, max-age=21600"],
		[{ minutes: 10 }, "public, max-age=600"],
		[{ seconds: 59 }, "public, max-age=59"],
		[{ hours: 1, minutes: 30 }, "public, max-age=5400"],
		[{ seconds: 0 }, "public, max-age=0"],
	])("%o -> %s", (maxAge, expected) => {
		expect(publicCacheControl(maxAge)).toBe(expected);
	});
});
