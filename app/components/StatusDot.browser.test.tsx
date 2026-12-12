import { describe, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import type { PresenceStatus } from "~/features/presence/presence-types";
import { StatusDot } from "./StatusDot";

const STATUSES: Array<{ status: PresenceStatus; label: string }> = [
	{ status: "STREAMING", label: "Streaming" },
	{ status: "FREE_TO_PLAY", label: "Free to play" },
	{ status: "ONLINE", label: "Online" },
	{ status: "IDLE", label: "Idle" },
	{ status: "OFFLINE", label: "Offline" },
];

describe("StatusDot", () => {
	test.each(STATUSES)(
		"$status is labeled and titled $label",
		async ({ status, label }) => {
			const screen = await render(<StatusDot status={status} />);

			const dot = screen.getByRole("img", { name: label });
			await expect.element(dot).toBeVisible();
			await expect.element(dot).toHaveAttribute("title", label);
		},
	);

	test("every status has a shape of its own", async () => {
		const screen = await render(
			<div>
				{STATUSES.map(({ status }) => (
					<StatusDot key={status} status={status} />
				))}
			</div>,
		);

		const shapes = STATUSES.map(({ label }) =>
			screen
				.getByRole("img", { name: label })
				.element()
				.querySelector("path")
				?.getAttribute("d"),
		);

		expect(new Set(shapes).size).toBe(STATUSES.length);
	});

	test("every status has a color of its own", async () => {
		const screen = await render(
			<div>
				{STATUSES.map(({ status }) => (
					<StatusDot key={status} status={status} />
				))}
			</div>,
		);

		const colors = STATUSES.map(
			({ label }) =>
				getComputedStyle(screen.getByRole("img", { name: label }).element())
					.color,
		);

		expect(new Set(colors).size).toBe(STATUSES.length);
	});

	test("cut out parts of a shape show the background", async () => {
		const screen = await render(<StatusDot status="OFFLINE" />);

		const dot = screen.getByRole("img", { name: "Offline" }).element();
		const background = getComputedStyle(dot).backgroundColor;

		expect(background).not.toBe("rgba(0, 0, 0, 0)");
		expect(background).toBe(getComputedStyle(dot).borderTopColor);
	});
});
