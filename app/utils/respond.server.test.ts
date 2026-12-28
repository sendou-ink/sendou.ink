import { respond } from "@solidjs/web";
import { describe, expect, test, vi } from "vitest";

// ours: patches/@solidjs__web
describe("respond", () => {
	test("builds the JSON body only once something reads it", async () => {
		const toJSON = vi.fn(() => "value");
		const value: unknown = { toJSON };

		const response = respond(value) as Response;
		await Promise.resolve();
		expect(toJSON).not.toHaveBeenCalled();

		await expect(response.json()).resolves.toBe("value");
		expect(toJSON).toHaveBeenCalledTimes(1);
	});
});
