import { renderToString } from "@solidjs/web";
import { describe, expect, test } from "vitest";
import { createDndAccessibility } from "./DragAndDrop";

function DragHandle() {
	const accessibility = createDndAccessibility();

	return (
		<button type="button" aria-describedby={accessibility.describedById}>
			Drag
		</button>
	);
}

describe("createDndAccessibility", () => {
	test("gives the instructions the same id on every server render, the one the browser hydrates with", () => {
		const firstRender = renderToString(() => <DragHandle />);

		expect(renderToString(() => <DragHandle />)).toBe(firstRender);
	});
});
