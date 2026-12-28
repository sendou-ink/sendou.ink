import { addMinutes } from "date-fns";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SidebarStream } from "~/features/core/streams/streams.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { render } from "~/utils/test-render";
import { StreamListItems } from "./StreamListItems";

const NOW = new Date("2026-12-24T12:00:30Z");

describe("StreamListItems", () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout"] });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	const badgeCount = () =>
		document.body.textContent?.match(/LIVE/g)?.length ?? 0;
	const renderStreams = (startTimes: Date[]) =>
		render(() => (
			<StreamListItems
				streams={startTimes.map((startsAt, i) =>
					stream({ id: `upcoming-${i}`, startsAt }),
				)}
			/>
		));

	test("an upcoming tournament turns live when it starts", async () => {
		await renderStreams([addMinutes(NOW, 2), addMinutes(NOW, 60)]);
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
	startsAt: Date;
}): SidebarStream {
	return {
		id,
		name: `Stream ${id}`,
		imageUrl: "",
		url: "/",
		subtitle: "",
		startsAt: dateToDatabaseTimestamp(startsAt),
		tier: null,
	};
}
