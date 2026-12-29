import { renderToString } from "@solidjs/web";
import { describe, expect, test } from "vitest";
import { Markdown } from "./Markdown";
import styles from "./Markdown.module.css";

const MARKDOWN = "# Hi\n\nsome **bold** [link](/a)";

describe("Markdown", () => {
	test("server renders markdown without overrides as elements hydration skips", () => {
		const html = renderToString(() => (
			<Markdown class="text">{MARKDOWN}</Markdown>
		));

		expect(html).toBe(
			`<div class="${styles.markdown} text"><h1 id="hi">Hi</h1><p>some <strong>bold</strong> <a href="/a">link</a></p></div>`,
		);
	});

	test("server renders markdown with overrides as elements to hydrate", () => {
		const html = renderToString(() => (
			<Markdown overrides={{ trophy: { component: () => <b>1st</b> } }}>
				{MARKDOWN}
			</Markdown>
		));

		expect(html).toContain("<h1 _hk=");
	});

	test("server gives a void element as many hydration keys as any other empty element", () => {
		const html = renderToString(() => (
			<Markdown overrides={{ trophy: { component: () => <b>1st</b> } }}>
				{"<br>\n\n<div></div>\n\n<br>\n\n<div></div>"}
			</Markdown>
		));

		const [firstBr, firstDiv, secondBr, secondDiv] = Array.from(
			html.matchAll(/_hk=(\w+)/g),
			(match) => Number.parseInt(match[1], 36),
		);
		expect(firstDiv - firstBr).toBe(secondDiv - secondBr);
		expect(secondBr - firstDiv).toBe(secondDiv - secondBr);
	});

	test("renders nothing for an empty text", () => {
		expect(renderToString(() => <Markdown>{""}</Markdown>)).toBe("");
	});
});
