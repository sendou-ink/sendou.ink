// twin-of: FormWithConfirm.browser.test.tsx@be6fee56dc92
// twin-of: FormWithConfirm.browser.test.tsx@0
import { describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
import { FormWithConfirm } from "./FormWithConfirm";

describe("FormWithConfirm", () => {
	test("names the dialog after its heading", async () => {
		await render(() => (
			<FormWithConfirm dialogHeading="Delete the build?" onConfirm={() => {}}>
				<button type="button">Delete</button>
			</FormWithConfirm>
		));

		await page.getByRole("button", { name: "Delete" }).click();

		await expect
			.element(page.getByRole("dialog", { name: "Delete the build?" }))
			.toBeVisible();
	});

	test("returns the focus to the trigger after confirming", async () => {
		const onConfirm = vi.fn();
		await render(() => (
			<FormWithConfirm
				dialogHeading="Delete the build?"
				submitButtonText="Confirm"
				onConfirm={onConfirm}
			>
				<button type="button">Delete</button>
			</FormWithConfirm>
		));

		await page.getByRole("button", { name: "Delete" }).click();
		await page.getByRole("button", { name: "Confirm" }).click();

		expect(onConfirm).toHaveBeenCalledOnce();
		await expect
			.element(page.getByRole("button", { name: "Delete" }))
			.toHaveFocus();
	});
});
