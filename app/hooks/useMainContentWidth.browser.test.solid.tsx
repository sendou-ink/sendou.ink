// twin-of: useMainContentWidth.browser.test.tsx@2b075d06fb9c
// twin-of: useMainContentWidth.browser.test.tsx@0
import { createSignal, flush, Show } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render.solid";
import { useMainContentWidth } from "./useMainContentWidth";

function WidthReader(props: { testId: string }) {
	const width = useMainContentWidth();

	return <span data-testid={props.testId}>{width()}</span>;
}

async function renderApp(options: { withPageReader: boolean }) {
	const [page, setPage] = createSignal({ name: "match", mainWidth: 500 });
	const screen = await render(() => (
		<>
			<aside>
				<WidthReader testId="persistent-width" />
			</aside>
			<Show when={page()} keyed>
				{(current) => (
					<main style={{ width: `${current.mainWidth}px` }}>
						{options.withPageReader ? (
							<WidthReader testId="page-width" />
						) : null}
					</main>
				)}
			</Show>
		</>
	));

	return {
		screen,
		navigate: (name: string, mainWidth: number) => {
			setPage({ name, mainWidth });
			flush();
		},
	};
}

describe("useMainContentWidth", () => {
	test("reports the width of the main element that replaced the one a persistent subscriber started observing", async () => {
		const { screen, navigate } = await renderApp({ withPageReader: true });

		await expect
			.element(screen.getByTestId("page-width"))
			.toHaveTextContent("500");

		navigate("looking", 600);

		await expect
			.element(screen.getByTestId("page-width"))
			.toHaveTextContent("600");
	});

	test("follows a replaced main element with only a subscriber outside of it", async () => {
		const { screen, navigate } = await renderApp({ withPageReader: false });

		await expect
			.element(screen.getByTestId("persistent-width"))
			.toHaveTextContent("500");

		navigate("looking", 600);

		await expect
			.element(screen.getByTestId("persistent-width"))
			.toHaveTextContent("600");
	});
});
