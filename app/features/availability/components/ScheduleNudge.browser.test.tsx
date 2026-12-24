import { flush } from "solid-js";
import { expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import { ScheduleNudge } from "./ScheduleNudge";

vi.mock("../api/schedule-mutations", () => ({
	dismissScheduleNudge: () => new Promise(() => {}),
}));

test("is gone as soon as it is dismissed, before the server has answered", async () => {
	const screen = await render(() => <ScheduleNudge />);

	await screen.getByRole("button").click();
	flush();

	await expect.element(screen.getByRole("link")).not.toBeInTheDocument();
});
