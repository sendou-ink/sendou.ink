import { describe, expect, test } from "vitest";
import { render, renderByNavigation } from "~/utils/test-render";
import { ExpandableText } from "./ExpandableText";

const LONG_TEXT = "Looking for a relaxed scrim this evening. ".repeat(20);

function Text(props: { text: string }) {
	return (
		<div style={{ width: "300px" }}>
			<ExpandableText text={props.text} />
		</div>
	);
}

describe("ExpandableText", () => {
	test("has no button for a text which fits", async () => {
		const screen = await render(() => <Text text="Short" />);

		await expect.element(screen.getByText("Short")).toBeVisible();
		await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
	});

	test("expands a cut text", async () => {
		const screen = await render(() => <Text text={LONG_TEXT} />);

		await screen.getByRole("button", { name: "Show more" }).click();

		await expect
			.element(screen.getByRole("button", { name: "Show less" }))
			.toBeVisible();
	});

	test("keeps the button of a cut text on a page reached by a link", async () => {
		const screen = await renderByNavigation(() => <Text text={LONG_TEXT} />);
		// past the measuring of the page once it is swapped in
		await new Promise((resolve) => setTimeout(resolve, 100));

		await expect
			.element(screen.getByRole("button", { name: "Show more" }))
			.toBeVisible();
	});
});
