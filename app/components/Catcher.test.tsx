import { createRouter, memoryHistory } from "@solidjs/router";
import { renderToString } from "@solidjs/web";
import { describe, expect, test } from "vitest";
import { UserProvider } from "~/features/auth/core/user";
import { Catcher } from "./Catcher";

describe("Catcher", () => {
	test("leaves the server's file paths out of the error report it renders", () => {
		const error = new Error("Internal Server Error");
		error.stack = `${error}\n    at render (file:///srv/node_modules/x.js:1:1)`;
		const Router = createRouter({
			routes: [{ path: "/*rest", component: () => <Catcher error={error} /> }],
			history: memoryHistory("/lfg"),
		});

		const html = renderToString(() => (
			<UserProvider user={undefined}>
				<Router />
			</UserProvider>
		));

		expect(html).toContain("Internal Server Error");
		expect(html).not.toContain("file:///srv");
	});
});
