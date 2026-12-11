// twin-of: BadgeDisplay.browser.test.tsx@846310f607bb
import { createSignal, flush } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render.solid";
import { BadgeDisplay } from "./BadgeDisplay";

const badge = (id: number, displayName: string) => ({
	id,
	code: `badge-${id}`,
	displayName,
	hue: null,
});

describe("BadgeDisplay", () => {
	test("shows the badges of the props it is given after they change", async () => {
		// e.g. navigating between organization pages: only the badges prop changes
		const [badges, setBadges] = createSignal([badge(1, "Alpha Invitational")]);
		const screen = await render(() => <BadgeDisplay badges={badges()} />);

		await expect
			.element(screen.getByRole("img", { name: "Alpha Invitational" }))
			.toBeInTheDocument();

		setBadges([badge(2, "Beta Open")]);
		flush();

		await expect
			.element(screen.getByRole("img", { name: "Beta Open" }), {
				timeout: 1500,
			})
			.toBeInTheDocument();
	});
});
