import { createSignal, flush } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { Markdown } from "./Markdown";
import styles from "./Markdown.module.css";

async function renderHtml(
	markdown: string,
	overrides?: Parameters<typeof Markdown>[0]["overrides"],
) {
	const screen = await render(() => (
		<div data-testid="markdown">
			<Markdown overrides={overrides}>{markdown}</Markdown>
		</div>
	));
	return screen.getByTestId("markdown").element().firstElementChild!.innerHTML;
}

describe("Markdown", () => {
	test.each([
		{
			why: "meta refresh redirect",
			markdown: `hi <meta http-equiv="refresh" content="0;url=https://evil.example"> there`,
			forbidden: "<meta",
		},
		{
			why: "base href hijack",
			markdown: `<base href="https://evil.example/">[x](/relative)`,
			forbidden: "<base",
		},
		{
			why: "void stylesheet link",
			markdown: `<link rel="stylesheet" href="https://evil.example/x.css">`,
			forbidden: "<link",
		},
		{
			why: "self-closing stylesheet link",
			markdown: `<link rel="stylesheet" href="https://evil.example/x.css"/>`,
			forbidden: "<link",
		},
		{
			why: "object",
			markdown: `<object data="https://evil.example"></object>`,
			forbidden: "<object",
		},
		{
			why: "embed",
			markdown: `<embed src="https://evil.example">`,
			forbidden: "<embed",
		},
		{
			why: "phishing form",
			markdown: `<form action="https://evil.example"><input name="pw"></form>`,
			forbidden: "<form",
		},
		{
			why: "svg href animation",
			markdown: `<svg><a><set attributeName="href" to="javascript:alert(1)"/><text>x</text></a></svg>`,
			forbidden: "<set",
		},
		{
			why: "event handler",
			markdown: `<div onclick="alert(1)">c</div>`,
			forbidden: "onclick",
		},
	])("does not render $why", async ({ markdown, forbidden }) => {
		expect(await renderHtml(markdown)).not.toContain(forbidden);
	});

	test("renders inline svg gradients authored by users", async () => {
		const html = await renderHtml(
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"></stop><animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="1 1" dur="4s" repeatCount="indefinite"></animateTransform></linearGradient></defs><rect width="10" height="10" fill="url(#g)"></rect></svg>`,
		);

		expect(html).toContain('<linearGradient id="g">');
		expect(html).toContain(
			'<animateTransform attributeName="gradientTransform"',
		);
		expect(html).toContain('fill="url(#g)"');
		expect(document.querySelector("linearGradient")).toBeInstanceOf(
			SVGLinearGradientElement,
		);
	});

	test("forces no-referrer on images regardless of the authored policy", async () => {
		const html = await renderHtml(
			`<img src="https://x/a.png" referrerpolicy="unsafe-url" alt="a">`,
		);

		expect(html).toBe(
			`<img src="https://x/a.png" alt="a" referrerpolicy="no-referrer">`,
		);
	});

	test.each([
		{
			why: "the text content of an unknown element",
			markdown: `<TextType align="center"><font color="red">hi</font></TextType>`,
			expected: `<font color="red">hi</font>`,
		},
		{
			why: "a prototype-named element as text",
			markdown: `<constructor href="x">text</constructor>`,
			expected: "text",
		},
		{
			why: "video with sources",
			markdown: `<video controls>\n  <source src="https://files.example/x.mp4" type="video/mp4">\nfallback\n</video>`,
			expected: `<video controls=""><source src="https://files.example/x.mp4" type="video/mp4"> fallback </video>`,
		},
		{
			why: "task lists",
			markdown: "- [ ] todo\n- [x] done",
			// `checked` is set as the property
			expected: `<ul><li><input readonly="" type="checkbox"> todo</li><li><input readonly="" type="checkbox"> done</li></ul>`,
		},
		{
			why: "standard markdown",
			markdown:
				"## Rules\n\n**bold** [link](https://x)\n\n```js\nconst a = 1;\n```",
			expected: `<h2 id="rules">Rules</h2><p><strong>bold</strong> <a href="https://x">link</a></p><pre><code class="language-js lang-js">const a = 1;</code></pre>`,
		},
		{
			why: "new-tab links with a forced rel",
			markdown: `<a href="https://x" target="_blank" rel="opener">x</a>`,
			expected: `<a href="https://x" target="_blank" rel="noopener noreferrer">x</a>`,
		},
		{
			why: "inline styles without url()",
			markdown: `<span style="color: red; background: url(https://x/a.png)">a</span>`,
			expected: `<span style="color: red;">a</span>`,
		},
		{
			why: "a single line starting like a list as text",
			markdown: "1. not a list",
			expected: "1. not a list",
		},
	])("renders $why", async ({ markdown, expected }) => {
		expect(await renderHtml(markdown)).toBe(expected);
	});

	test("checks done tasks", async () => {
		await renderHtml("- [ ] todo\n- [x] done");

		const checkboxes = document.querySelectorAll("input");
		expect([...checkboxes].map((checkbox) => checkbox.checked)).toEqual([
			false,
			true,
		]);
	});

	test("renders a font element as HTML", async () => {
		await renderHtml(`<font color="red">hi</font>`);

		expect(document.querySelector("font")).toBeInstanceOf(HTMLElement);
	});

	test("renders markdown following malformed html", async () => {
		const html = await renderHtml(
			`<div a's>x</div>\n\n![alt](https://x/a.png)`,
		);

		expect(html).toContain(`<img alt="alt" src="https://x/a.png"`);
	});

	test("renders an overridden tag with the caller's component", async () => {
		const html = await renderHtml(
			"# Prize\n\n<trophy />\n\n<b>bold</b> <object>x</object>",
			{ trophy: { component: TrophyStub } },
		);

		expect(html).toBe(
			`<h1 id="prize">Prize</h1><div data-testid="trophy"></div><p><b>bold</b> x</p>`,
		);
	});

	test("replaces the elements when the text changes", async () => {
		const [markdown, setMarkdown] = createSignal("# First\n\ntext");
		const screen = await render(() => (
			<div data-testid="markdown">
				<Markdown class="text">{markdown()}</Markdown>
			</div>
		));

		setMarkdown("second");
		flush();

		expect(screen.getByTestId("markdown").element().innerHTML).toBe(
			`<div class="${styles.markdown} text">second</div>`,
		);
	});

	test("scales an image stating a larger size down in proportion", async () => {
		const screen = await render(() => (
			<div style={{ width: "100px" }}>
				<Markdown>
					{`<img src="/test.png" alt="Test" width="800" height="400">`}
				</Markdown>
			</div>
		));

		const { width, height } = screen
			.getByAltText("Test")
			.element()
			.getBoundingClientRect();

		expect({ width, height }).toEqual({ width: 100, height: 50 });
	});

	test("does not render a tag without an override", async () => {
		expect(await renderHtml("# Prize\n\n<trophy />")).toBe(
			`<h1 id="prize">Prize</h1>`,
		);
	});
});

function TrophyStub() {
	return <div data-testid="trophy" />;
}
