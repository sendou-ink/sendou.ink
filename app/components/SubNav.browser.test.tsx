import type { ParentProps } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { renderRoutes } from "~/utils/test-render";
import { SubNav, SubNavLink } from "./SubNav";

describe("SubNavLink", () => {
	test("stays marked as current on the pages below it", async () => {
		const screen = await renderRoutes([
			{
				path: "/",
				component: (props: ParentProps) => (
					<>
						<SubNav>
							<SubNavLink to="/admin" end={false}>
								Admin
							</SubNavLink>
						</SubNav>
						{props.children}
					</>
				),
				children: [
					{ path: "/" },
					{
						path: "/admin",
						component: () => <a href="/admin/audit">Audit log</a>,
					},
					{ path: "/admin/audit", component: () => <p>Audit page</p> },
				],
			},
		]);
		const adminLink = screen.getByRole("link", { name: "Admin" });

		await adminLink.click();
		await screen.getByRole("link", { name: "Audit log" }).click();
		await expect.element(screen.getByText("Audit page")).toBeVisible();

		await vi.waitFor(() => {
			expect(adminLink.element().getAttribute("aria-current")).toBe("true");
		});
	});
});
