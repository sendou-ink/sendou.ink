// twin-of: MatchTabs.browser.test.tsx@f33a6f3a3d68
import { useLocation } from "@solidjs/router";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render.solid";
import { SendouTabPanel } from "../elements/Tabs";
import { MatchTabs } from "./MatchTabs";

const MOBILE_WIDTH = 375;

function renderMatchTabs({ search = "" }: { search?: string } = {}) {
	return render(
		() => (
			<div style={{ width: `${MOBILE_WIDTH}px` }}>
				<LocationSearch />
				<MatchTabs tabs={["rosters", "action", "result"]}>
					<SendouTabPanel id="rosters">Rosters panel</SendouTabPanel>
					<SendouTabPanel id="action">Action panel</SendouTabPanel>
					<SendouTabPanel id="result">Result panel</SendouTabPanel>
				</MatchTabs>
			</div>
		),
		{ path: `/${search}` },
	);
}

// the memory router leaves window.location as is, the URL is read from the router
function LocationSearch() {
	const location = useLocation();

	return <output data-testid="location-search">{location.search}</output>;
}

function urlTab() {
	const search =
		document.querySelector('[data-testid="location-search"]')?.textContent ??
		"";

	return new URLSearchParams(search).get("tab");
}

function pane(name: string) {
	return document.querySelector<HTMLElement>(`[data-pane="${name}"]`)!;
}

function isPaneInView(name: string) {
	const strip = pane(name).parentElement!;
	return (
		Math.abs(
			pane(name).getBoundingClientRect().left -
				strip.getBoundingClientRect().left,
		) < 1
	);
}

describe("MatchTabs", () => {
	test("swiping to a pane selects its tab and keeps it in the URL", async () => {
		const screen = await renderMatchTabs();

		await expect.element(screen.getByText("Action panel")).toBeInTheDocument();
		pane("action").scrollIntoView({ inline: "start", block: "nearest" });

		await expect
			.element(screen.getByRole("tab").nth(1))
			.toHaveAttribute("aria-selected", "true");
		await expect.poll(urlTab).toBe("action");
	});

	test("opens on the pane of the tab in the URL", async () => {
		const screen = await renderMatchTabs({ search: "?tab=result" });

		await expect
			.element(screen.getByRole("tab").nth(2))
			.toHaveAttribute("aria-selected", "true");
		await expect.poll(() => isPaneInView("result")).toBe(true);
	});
});
