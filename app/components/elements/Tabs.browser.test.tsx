import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render, renderByNavigation } from "~/utils/test-render";
import { SendouTab, SendouTabList, SendouTabPanel, SendouTabs } from "./Tabs";

interface TabsProps {
	orientation?: "horizontal" | "vertical";
	linkTabs?: boolean;
}

function Tabs(props: TabsProps) {
	return (
		<SendouTabs orientation={props.orientation}>
			<SendouTabList>
				<SendouTab id="one" href={props.linkTabs ? "/one" : undefined}>
					One
				</SendouTab>
				<SendouTab id="two" href={props.linkTabs ? "/two" : undefined}>
					Two
				</SendouTab>
				<SendouTab id="three">Three</SendouTab>
			</SendouTabList>
			<SendouTabPanel id="one">Panel one</SendouTabPanel>
			<SendouTabPanel id="two">Panel two</SendouTabPanel>
			<SendouTabPanel id="three">Panel three</SendouTabPanel>
		</SendouTabs>
	);
}

async function renderTabs(props: TabsProps = {}) {
	return render(() => <Tabs {...props} />);
}

describe("SendouTabs", () => {
	test("scrolls the selected tab into view on a page reached by a link", async () => {
		const screen = await renderByNavigation(() => (
			<div style={{ width: "120px" }}>
				<SendouTabs defaultSelectedKey="tab-9">
					<SendouTabList>
						{Array.from({ length: 10 }, (_, idx) => (
							<SendouTab id={`tab-${idx}`}>Tab number {idx}</SendouTab>
						))}
					</SendouTabList>
				</SendouTabs>
			</div>
		));

		await expect
			.poll(
				() => screen.getByRole("tablist").element().parentElement!.scrollLeft,
			)
			.toBeGreaterThan(0);
	});

	test("selects the first tab and shows its panel without a default", async () => {
		const screen = await renderTabs();

		await expect
			.element(screen.getByRole("tab", { name: "One" }))
			.toHaveAttribute("aria-selected", "true");
		await expect
			.element(screen.getByRole("tabpanel"))
			.toHaveTextContent("Panel one");
	});

	test("horizontal tabs move with ArrowRight/ArrowLeft, wrapping around", async () => {
		const screen = await renderTabs();

		(await screen.getByRole("tab", { name: "One" }).element()).focus();
		await userEvent.keyboard("{ArrowRight}");

		await expect
			.element(screen.getByRole("tab", { name: "Two" }))
			.toHaveFocus();
		await expect
			.element(screen.getByRole("tabpanel"))
			.toHaveTextContent("Panel two");

		await userEvent.keyboard("{ArrowLeft}");
		await userEvent.keyboard("{ArrowLeft}");
		await expect
			.element(screen.getByRole("tab", { name: "Three" }))
			.toHaveFocus();

		await userEvent.keyboard("{ArrowDown}");
		await expect
			.element(screen.getByRole("tab", { name: "Three" }))
			.toHaveFocus();
	});

	test("vertical tabs move with ArrowDown/ArrowUp", async () => {
		const screen = await renderTabs({ orientation: "vertical" });

		(await screen.getByRole("tab", { name: "One" }).element()).focus();
		await userEvent.keyboard("{ArrowDown}");

		await expect
			.element(screen.getByRole("tab", { name: "Two" }))
			.toHaveFocus();

		await userEvent.keyboard("{ArrowRight}");
		await expect
			.element(screen.getByRole("tab", { name: "Two" }))
			.toHaveFocus();

		await userEvent.keyboard("{ArrowUp}");
		await expect
			.element(screen.getByRole("tab", { name: "One" }))
			.toHaveFocus();
	});

	test("Home and End jump to the first and last tab", async () => {
		const screen = await renderTabs();

		(await screen.getByRole("tab", { name: "Two" }).element()).focus();

		await userEvent.keyboard("{End}");
		await expect
			.element(screen.getByRole("tab", { name: "Three" }))
			.toHaveFocus();

		await userEvent.keyboard("{Home}");
		await expect
			.element(screen.getByRole("tab", { name: "One" }))
			.toHaveFocus();
	});

	test("link tabs and plain tabs form one roving group", async () => {
		const screen = await renderTabs({ linkTabs: true });

		(await screen.getByRole("tab", { name: "One" }).element()).focus();
		await userEvent.keyboard("{ArrowRight}");
		await expect
			.element(screen.getByRole("tab", { name: "Two" }))
			.toHaveFocus();

		await userEvent.keyboard("{ArrowRight}");
		await expect
			.element(screen.getByRole("tab", { name: "Three" }))
			.toHaveFocus();
		await expect
			.element(screen.getByRole("tab", { name: "Three" }))
			.toHaveAttribute("tabindex", "0");
	});
});
