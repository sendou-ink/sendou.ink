// twin-of: NoScreenSetting.browser.test.tsx@a4b110c36a60
import { beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
import { NoScreenSetting } from "./NoScreenSetting";

const submittedActions: string[] = [];

// stub standing in for the settings route's action, recording what was posted
vi.mock("~/glue/fetcher", () => ({
	useFetcher: () => ({
		data: () => undefined,
		state: () => "idle",
		submit: async (payload: FormData) => {
			submittedActions.push(String(payload.get("_action")));
		},
		load: vi.fn(),
	}),
	pendingFetchers: () => 0,
	pendingSubmissions: () => 0,
}));

function renderSetting(state: "OFF" | "ENABLED") {
	return render(() => <NoScreenSetting isEnabled={state === "ENABLED"} />);
}

const enableButton = () => page.getByRole("button", { name: "Enable" });
const enabledStatus = () => page.getByText("Enabled", { exact: true });
const acknowledgement = () => page.getByRole("dialog");
const acknowledgeCheckbox = () =>
	page.getByRole("checkbox", { name: /I have read this/ });
const confirmButton = () => page.getByRole("button", { name: "Confirm" });

describe("NoScreenSetting", () => {
	beforeEach(() => {
		submittedActions.length = 0;
	});

	describe("off", () => {
		test("enabling opens the acknowledgement and saves nothing yet", async () => {
			await renderSetting("OFF");

			await enableButton().click();

			await expect.element(acknowledgement()).toBeVisible();
			await expect.element(enabledStatus()).not.toBeInTheDocument();
			expect(submittedActions).toEqual([]);
		});

		test("lists the banned weapons and what is not a good reason", async () => {
			await renderSetting("OFF");

			await enableButton().click();

			await expect
				.element(page.getByRole("img", { name: "Foil Squeezer" }))
				.toBeVisible();
			await expect
				.element(page.getByRole("img", { name: "Foil Flingza Roller" }))
				.toBeVisible();
			await expect
				.element(
					page.getByText("You don't like playing against Splattercolor Screen"),
				)
				.toBeVisible();
		});

		test("says the setting is one-way and that a teammate enables it themselves", async () => {
			await renderSetting("OFF");

			await enableButton().click();

			await expect
				.element(page.getByText(/This setting is one-way/))
				.toBeVisible();
			await expect
				.element(
					page.getByText("Your teammate should enable this setting themselves"),
				)
				.toBeVisible();
		});

		test("confirming is disabled until the checkbox is ticked", async () => {
			await renderSetting("OFF");

			await enableButton().click();

			await expect.element(confirmButton()).toBeDisabled();

			await acknowledgeCheckbox().click();

			await expect.element(confirmButton()).toBeEnabled();
		});

		test("confirming saves the setting at once", async () => {
			await renderSetting("OFF");

			await enableButton().click();
			await acknowledgeCheckbox().click();
			await confirmButton().click();

			await expect.poll(() => submittedActions).toEqual(["ENABLE_NO_SCREEN"]);
		});

		test("dismissing the acknowledgement saves nothing", async () => {
			await renderSetting("OFF");

			await enableButton().click();
			await expect.element(acknowledgement()).toBeVisible();
			await acknowledgeCheckbox().click();
			await userEvent.keyboard("{Escape}");

			await expect.element(acknowledgement()).not.toBeInTheDocument();
			await expect.element(enableButton()).toBeVisible();
			expect(submittedActions).toEqual([]);
		});

		test("the checkbox starts unticked every time the acknowledgement opens", async () => {
			await renderSetting("OFF");

			await enableButton().click();
			await acknowledgeCheckbox().click();
			await userEvent.keyboard("{Escape}");
			await expect.element(acknowledgement()).not.toBeInTheDocument();

			await enableButton().click();

			await expect.element(acknowledgeCheckbox()).not.toBeChecked();
		});
	});

	describe("enabled", () => {
		test("shows as enabled with nothing to turn it off, only where to ask", async () => {
			await renderSetting("ENABLED");

			await expect.element(enabledStatus()).toBeVisible();
			await expect.element(enableButton()).not.toBeInTheDocument();
			await expect
				.element(page.getByRole("link", { name: "our Discord helpdesk" }))
				.toBeVisible();
		});
	});
});
