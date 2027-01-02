import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SidebarStream } from "~/features/core/streams/streams.server";
import { render } from "~/utils/test-render";
import { StreamListItems } from "./StreamListItems";

const NOW = Temporal.Instant.from("2026-12-24T12:00:30Z");

describe("StreamListItems", () => {
	beforeEach(() => {
		vi.useFakeTimers({
			now: NOW.epochMilliseconds,
			toFake: ["Date", "setTimeout"],
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const badgeCount = () =>
		document.body.textContent?.match(/LIVE/g)?.length ?? 0;
	const renderStreams = (startTimes: Temporal.Instant[]) =>
		render(() => (
			<StreamListItems
				streams={startTimes.map((startsAt, i) =>
					stream({ id: `upcoming-${i}`, startsAt }),
				)}
			/>
		));

	test("an upcoming tournament turns live when it starts", async () => {
		await renderStreams([NOW.add({ minutes: 2 }), NOW.add({ minutes: 60 })]);
		expect(badgeCount()).toBe(0);
		expect(document.body.textContent).not.toContain("Upcoming");

		vi.advanceTimersByTime(3 * 60_000);
		flush();

		expect(badgeCount()).toBe(1);
		expect(document.body.textContent).toContain("Upcoming");
	});

	test("a stream whose start is the moment it was read is live", async () => {
		await renderStreams([NOW]);

		expect(badgeCount()).toBe(1);
	});
});

function stream({
	id,
	startsAt,
}: {
	id: string;
	startsAt: Temporal.Instant;
}): SidebarStream {
	return {
		id,
		name: `Stream ${id}`,
		imageUrl: "",
		url: "/",
		subtitle: "",
		startsAt,
		tier: null,
	};
}
