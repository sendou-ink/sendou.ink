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

	test("lets go of every held style when an animation starts after the last one ended but before it let go", async () => {
		const div = element();
		div.style.translate = "1px 1px";

		const first = Flip.animate(
			div,
			{ translate: ["0px 20px", "0 0"] },
			OPTIONS,
		);
		first.finish();
		const second = Flip.animate(
			div,
			{ translate: ["0px 40px", "0 0"] },
			OPTIONS,
		);
		await first.finished;

		expect(div.style.translate).toBe("0px 40px");

		second.finish();
		await second.finished;

		expect(div.style.translate).toBe("1px 1px");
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
