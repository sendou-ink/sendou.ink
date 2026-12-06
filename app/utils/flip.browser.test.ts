import { afterEach, describe, expect, test } from "vitest";
import * as Flip from "./flip";

const OPTIONS = { duration: 1000 };

function element() {
	const div = document.createElement("div");
	document.body.append(div);
	return div;
}

afterEach(() => {
	document.body.replaceChildren();
});

describe("Flip.animate", () => {
	test("holds the first keyframe inline while the animation runs", () => {
		const div = element();

		Flip.animate(div, { paddingBlockEnd: ["40px", "0px"] }, OPTIONS);

		expect(div.style.paddingBlockEnd).toBe("40px");
	});

	test("lets go of the held style when the animation ends, keeping what was inline before", async () => {
		const div = element();
		div.style.height = "10px";

		const animation = Flip.animate(
			div,
			{ height: ["50px", "10px"], translate: ["0px 20px", "0 0"] },
			OPTIONS,
		);
		animation.finish();
		await animation.finished;

		expect(div.style.height).toBe("10px");
		expect(div.style.translate).toBe("");
	});
});

describe("Flip.cancel", () => {
	test("lets go of the held style right away", () => {
		const div = element();
		const animation = Flip.animate(
			div,
			{ translate: ["0px 20px", "0 0"] },
			OPTIONS,
		);

		Flip.cancel(animation);

		expect(div.style.translate).toBe("");
		expect(div.getAnimations()).toHaveLength(0);
	});
});
