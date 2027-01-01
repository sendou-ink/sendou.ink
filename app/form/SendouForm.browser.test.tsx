import { captureArtifact } from "@solidjs/diagnostics";
import { createEffect, createSignal, flush } from "solid-js";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { SendouToastRegion, toastQueue } from "~/components/elements/Toast";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { localTimeZone } from "~/utils/dates";
import { render } from "~/utils/test-render";
import { CALENDAR_VENUE_SEARCH_ROUTE } from "~/utils/urls";
import { FormField } from "./FormField";
import {
	addressSearchOptional,
	array,
	checkboxGroup,
	datetime,
	datetimeOptional,
	dualSelectOptional,
	fieldset,
	image,
	mapPoolOptional,
	radioGroup,
	select,
	selectDynamic,
	selectOptional,
	stageSelect,
	subWeaponSelect,
	teamSearchOptional,
	textArea,
	textAreaOptional,
	textField,
	textFieldOptional,
	timeRangeOptional,
	toggle as toggleField,
	tournamentSearchOptional,
	userSearch,
	weaponPool,
	weaponSelect,
} from "./fields";
import { TimeRangeFormField } from "./fields/TimeRangeFormField";
import type { FormMutation } from "./mutation.server";
import {
	FormStep,
	SendouForm,
	useFormFieldContext,
	useFormValue,
} from "./SendouForm";
import type {
	ArrayItemRenderContext,
	FormObjectSchema,
	FormTimeZone,
} from "./types";
import { UnsavedChangesGuard } from "./UnsavedChangesGuard";

let submitAnswer: unknown;
const submitMutation = vi.fn(async () => submitAnswer);
let venueSearchAnswer: unknown;

/** `fieldset` registers its metadata onto the object it is handed, so anything nested needs a fresh one. */
const singleTextField = () =>
	v.object({
		name: textField({ label: "labels.name", maxLength: 100 }),
	});

const SINGLE_TEXT_FIELD = singleTextField();

const ERROR_TOAST_ANSWER = {
	toast: { message: "Not today", variant: "error" },
};
const SUCCESS_TOAST_ANSWER = {
	toast: { message: "Saved it", variant: "success" },
};

const NESTED_FIELDSET = v.object({
	member: fieldset({
		label: "labels.teamEditor",
		fields: singleTextField(),
	}),
});

const FIELDSET_ARRAY = v.object({
	members: array({
		label: "labels.members",
		min: 0,
		max: 10,
		field: fieldset({ fields: singleTextField() }),
	}),
});

const TEXT_FIELD_ARRAY = v.object({
	urls: array({
		label: "labels.urls",
		min: 0,
		max: 5,
		field: textField({ maxLength: 100 }),
	}),
});

const TOGGLE = v.object({
	noScreen: toggleField({ label: "labels.noScreen" }),
});

const CHECKBOX_GROUP = v.object({
	modes: checkboxGroup({
		label: "labels.buildModes",
		items: [
			{ label: "modes.TW", value: "TW" },
			{ label: "modes.SZ", value: "SZ" },
		],
		minLength: 1,
	}),
});

const DATETIME = v.object({
	startTime: datetime({ label: "labels.startTime" }),
});

const TIME_RANGE = v.object({
	times: timeRangeOptional({}),
});

function renderForm(
	schema: FormObjectSchema,
	options?: {
		defaultValues?: Record<string, unknown>;
		title?: string;
		submitButtonText?: string;
		mode?: "autoSubmit";
	},
) {
	return render(() => (
		<SendouForm
			schema={schema}
			mutation={formMutation<Record<string, unknown>>(submitMutation)}
			defaultValues={options?.defaultValues}
			title={options?.title}
			submitButtonText={options?.submitButtonText}
			mode={options?.mode}
		>
			{Object.keys(schema.entries).map((name) => (
				<FormField name={name} />
			))}
		</SendouForm>
	));
}

/** Stands in for a mutation defined with `defineFormMutation`. */
function formMutation<Values = { name: string }>(
	answer: () => Promise<unknown>,
) {
	return answer as unknown as FormMutation<Values>;
}

describe("SendouForm", () => {
	beforeEach(() => {
		submitAnswer = undefined;
		submitMutation.mockClear();
	});

	describe("basic form rendering", () => {
		test("renders form with title", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD, {
				title: "Test Form",
			});

			await expect.element(screen.getByText("Test Form")).toBeVisible();
		});

		test("renders submit button with default text", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);

			await expect
				.element(screen.getByRole("button", { name: "Submit" }))
				.toBeVisible();
		});

		test("renders submit button with custom text", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD, {
				submitButtonText: "Save Changes",
			});

			await expect
				.element(screen.getByRole("button", { name: "Save Changes" }))
				.toBeVisible();
		});

		test("keeps the browser from restoring values the form does not hold after a reload", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);

			expect(screen.container.querySelector("form")?.autocomplete).toBe("off");
		});

		test("hides submit button in autoSubmit mode", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD, {
				mode: "autoSubmit",
			});

			const submitButton = screen.container.querySelector(
				'button[type="submit"]',
			);
			expect(submitButton).toBeNull();
		});
	});

	describe("text field", () => {
		test("renders with label", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);

			await expect.element(screen.getByLabelText("Name")).toBeVisible();
		});

		test("typing updates value", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);
			const input = screen.getByLabelText("Name");

			await userEvent.type(input.element(), "Test Value");

			await expect.element(input).toHaveValue("Test Value");
		});

		test("shows error on blur when required field is empty", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);
			const input = screen.getByLabelText("Name");

			await userEvent.click(input.element());
			await userEvent.tab();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});

		test("shows error on submit when required field is empty", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});

		test("clears error when valid value is entered after submit", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);

			await screen.getByRole("button", { name: "Submit" }).click();
			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();

			const input = screen.getByLabelText("Name");
			await userEvent.type(input.element(), "Valid Name");

			const errorElement = screen.container.querySelector("#name-error");
			expect(errorElement).toBeNull();
		});

		test("clears the error of a blurred field as soon as its value is valid", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD);
			const input = screen.getByLabelText("Name");
			const error = screen.getByText("This field is required");

			await userEvent.click(input.element());
			await userEvent.tab();
			await expect.element(error).toBeVisible();
			await userEvent.type(input.element(), "V");

			await expect.element(error).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
		});

		test("optional text field does not show error when empty", async () => {
			const schema = v.object({
				bio: textFieldOptional({ label: "labels.bio", maxLength: 500 }),
			});

			const screen = await renderForm(schema);

			await screen.getByRole("button", { name: "Submit" }).click();

			const errorElement = screen.container.querySelector('[id$="-error"]');
			expect(errorElement?.textContent).toBeFalsy();
		});

		test("initializes with default value", async () => {
			const screen = await renderForm(SINGLE_TEXT_FIELD, {
				defaultValues: { name: "Default Name" },
			});

			await expect
				.element(screen.getByLabelText("Name"))
				.toHaveValue("Default Name");
		});
	});

	describe("datetime field", () => {
		test("shows required error on submit when empty", async () => {
			const screen = await renderForm(DATETIME);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});

		test("shows invalid date error on submit when the date is incomplete", async () => {
			const screen = await renderForm(DATETIME, {
				defaultValues: {
					startTime: Temporal.PlainDateTime.from("2026-09-15T18:00")
						.toZonedDateTime(localTimeZone())
						.toInstant(),
				},
			});

			await userEvent.click(screen.getByLabelText("Start time").element());
			await userEvent.keyboard("{Backspace}");
			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("Date is incomplete or doesn't exist"))
				.toBeVisible();
		});
	});

	describe("date and time inputs whose error clears", () => {
		test("datetime keeps the date typed after a required error", async () => {
			const screen = await renderForm(DATETIME);
			const input = screen.getByLabelText("Start time");
			const blur = () => (input.element() as HTMLInputElement).blur();

			await input.click();
			blur();
			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();

			await input.fill("2027-02-15T10:30");
			blur();

			await expect
				.element(screen.getByText("This field is required"))
				.not.toBeInTheDocument();
			await expect.element(input).toHaveValue("2027-02-15T10:30");
		});

		test("time range keeps its times as the error comes and goes", async () => {
			const [error, setError] = createSignal<string | undefined>();
			const [value, setValue] = createSignal<{
				start: string;
				end: string;
			} | null>({ start: "10:00", end: "12:00" });
			const screen = await render(() => (
				<TimeRangeFormField
					name="times"
					startLabel="labels.start"
					endLabel="labels.end"
					value={value()}
					onChange={setValue}
					error={error()}
				/>
			));
			const start = screen.getByLabelText("Start");
			const end = screen.getByLabelText("End");

			setError("errors.required");
			flush();
			await expect.element(start).toHaveAttribute("aria-invalid", "true");
			await expect.element(start).toHaveValue("10:00");
			await expect.element(end).toHaveValue("12:00");

			await start.fill("11:15");
			setError(undefined);
			flush();
			await expect.element(start).not.toHaveAttribute("aria-invalid", "true");
			await expect.element(start).toHaveValue("11:15");
			await expect.element(end).toHaveValue("12:00");
			expect(value()).toEqual({ start: "11:15", end: "12:00" });
		});
	});

	describe("datetime field with a time zone", () => {
		// 10:00 in Chicago, whatever zone the test browser runs in
		const CHICAGO_TEN_AM = Temporal.Instant.from("2026-11-20T16:00:00Z");

		const zonedSchema = () =>
			v.object({
				zone: textFieldOptional({ label: "labels.name", maxLength: 100 }),
				startTime: datetime({ label: "labels.startTime" }),
				brackets: array({
					label: "labels.brackets",
					max: 3,
					field: fieldset({
						fields: v.object({
							startTime: datetimeOptional({ label: "labels.startTime" }),
						}),
					}),
				}),
			});

		const renderZonedForm = async (
			timeZone: FormTimeZone,
			{ withOnApply = true }: { withOnApply?: boolean } = {},
		) => {
			const onApply = vi.fn();
			const screen = await render(() => (
				<SendouForm
					schema={zonedSchema()}
					defaultValues={{
						zone: "America/Chicago",
						startTime: CHICAGO_TEN_AM,
						brackets: [{ startTime: CHICAGO_TEN_AM }],
					}}
					timeZone={timeZone}
					mutation={submitMutation as never}
					onApply={withOnApply ? onApply : undefined}
				>
					<FormField name="zone" />
					<FormField name="startTime" />
				</SendouForm>
			));
			return { screen, onApply };
		};

		test("shows the wall-clock time of the form's time zone", async () => {
			const { screen } = await renderZonedForm("America/Chicago");

			await expect
				.element(screen.getByLabelText("Start time"))
				.toHaveValue("2026-11-20T10:00");
		});

		test("submits instants in the form's time zone, nested fields too", async () => {
			const { screen, onApply } = await renderZonedForm("America/Chicago");

			await screen.getByRole("button", { name: "Submit" }).click();

			const values = onApply.mock.calls[0][0];
			expect(values.startTime).toEqual(CHICAGO_TEN_AM);
			expect(values.brackets[0].startTime).toEqual(CHICAGO_TEN_AM);
		});

		test("sends instants in the form's time zone to the server", async () => {
			const { screen } = await renderZonedForm("America/Chicago", {
				withOnApply: false,
			});

			await screen.getByRole("button", { name: "Submit" }).click();

			expect(submitMutation).toHaveBeenCalledWith({
				zone: "America/Chicago",
				startTime: CHICAGO_TEN_AM,
				brackets: [expect.objectContaining({ startTime: CHICAGO_TEN_AM })],
			});
		});

		test("keeps a venue time that falls in the browser's spring-forward hour", async () => {
			const { screen, onApply } = await renderZonedForm("America/Chicago");

			// 03:30 doesn't exist on this day in e.g. Europe/Helsinki
			await userEvent.fill(
				screen.getByLabelText("Start time").element(),
				"2026-03-29T03:30",
			);
			await expect
				.element(screen.getByLabelText("Start time"))
				.toHaveValue("2026-03-29T03:30");
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply.mock.calls[0][0].startTime.toString()).toBe(
				"2026-03-29T08:30:00Z",
			);
		});

		test("reads the times in the browser's zone when the zone resolves to none", async () => {
			const { screen, onApply } = await renderZonedForm(() => null);

			await userEvent.fill(
				screen.getByLabelText("Start time").element(),
				"2026-11-20T10:00",
			);
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply.mock.calls[0][0].startTime).toEqual(
				Temporal.PlainDateTime.from("2026-11-20T10:00")
					.toZonedDateTime(localTimeZone())
					.toInstant(),
			);
		});

		test("keeps the typed wall-clock time when the time zone changes", async () => {
			const { screen, onApply } = await renderZonedForm(
				(values) => values.zone as string,
			);

			await userEvent.fill(
				screen.getByLabelText("Name").element(),
				"Asia/Tokyo",
			);
			await expect
				.element(screen.getByLabelText("Start time"))
				.toHaveValue("2026-11-20T10:00");
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply.mock.calls[0][0].startTime.toString()).toBe(
				"2026-11-20T01:00:00Z",
			);
		});
	});

	describe("text area", () => {
		test("renders textarea element", async () => {
			const schema = v.object({
				bio: textAreaOptional({ label: "labels.bio", maxLength: 500 }),
			});

			const screen = await renderForm(schema);

			const textarea = screen.container.querySelector("textarea");
			expect(textarea).not.toBeNull();
		});

		test("displays value counter showing current/max characters", async () => {
			const schema = v.object({
				bio: textAreaOptional({ label: "labels.bio", maxLength: 100 }),
			});

			const screen = await renderForm(schema);

			await expect.element(screen.getByText("0/100")).toBeVisible();
		});

		test("value counter updates as user types", async () => {
			const schema = v.object({
				bio: textAreaOptional({ label: "labels.bio", maxLength: 100 }),
			});

			const screen = await renderForm(schema);
			const textarea = screen.getByLabelText("Bio");

			await expect.element(screen.getByText("0/100")).toBeVisible();

			await userEvent.type(textarea.element(), "Hello");

			await expect.element(screen.getByText("5/100")).toBeVisible();
		});

		test("value counter shows warning style near max length", async () => {
			const schema = v.object({
				bio: textAreaOptional({ label: "labels.bio", maxLength: 10 }),
			});

			const screen = await renderForm(schema, {
				defaultValues: { bio: "123456789" },
			});

			const counter = screen.container.querySelector(
				'[data-testid="label-value-counter"]',
			);
			expect(counter?.getAttribute("data-length-state")).toBe("warning");
		});

		test("value counter shows error style when over max length", async () => {
			const schema = v.object({
				bio: textAreaOptional({ label: "labels.bio", maxLength: 5 }),
			});

			const screen = await renderForm(schema, {
				defaultValues: { bio: "123456" },
			});

			const counter = screen.container.querySelector(
				'[data-testid="label-value-counter"]',
			);
			expect(counter?.getAttribute("data-length-state")).toBe("error");
		});

		test("typing updates value", async () => {
			const schema = v.object({
				bio: textAreaOptional({ label: "labels.bio", maxLength: 500 }),
			});

			const screen = await renderForm(schema);
			const textarea = screen.getByLabelText("Bio");

			await userEvent.type(textarea.element(), "Test bio content");

			await expect.element(textarea).toHaveValue("Test bio content");
		});

		test("required text area shows error when empty", async () => {
			const schema = v.object({
				bio: textArea({ label: "labels.bio", maxLength: 500 }),
			});

			const screen = await renderForm(schema);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});
	});

	describe("select field", () => {
		test("renders with options from schema", async () => {
			const schema = v.object({
				format: select({
					label: "labels.clockFormat",
					items: [
						{ label: "options.clockFormat.auto", value: "auto" },
						{ label: "options.clockFormat.24h", value: "24h" },
						{ label: "options.clockFormat.12h", value: "12h" },
					],
				}),
			});

			const screen = await renderForm(schema);
			const selectElement = screen.getByLabelText("Clock format");

			await expect.element(selectElement).toBeVisible();

			const options = screen.container.querySelectorAll("option");
			expect(options.length).toBe(3);
		});

		test("selecting option updates value", async () => {
			const schema = v.object({
				format: select({
					label: "labels.clockFormat",
					items: [
						{ label: "options.clockFormat.auto", value: "auto" },
						{ label: "options.clockFormat.24h", value: "24h" },
						{ label: "options.clockFormat.12h", value: "12h" },
					],
				}),
			});

			const screen = await renderForm(schema);
			const selectElement = screen.getByLabelText("Clock format");

			await userEvent.selectOptions(selectElement.element(), "24h");

			await expect.element(selectElement).toHaveValue("24h");
		});

		test("initializes with first option as default", async () => {
			const schema = v.object({
				format: select({
					label: "labels.clockFormat",
					items: [
						{ label: "options.clockFormat.auto", value: "auto" },
						{ label: "options.clockFormat.24h", value: "24h" },
					],
				}),
			});

			const screen = await renderForm(schema);
			const selectElement = screen.getByLabelText("Clock format");

			await expect.element(selectElement).toHaveValue("auto");
		});
	});

	describe("optional select field", () => {
		test("allows empty selection", async () => {
			const schema = v.object({
				format: selectOptional({
					label: "labels.clockFormat",
					items: [
						{ label: "options.clockFormat.auto", value: "auto" },
						{ label: "options.clockFormat.24h", value: "24h" },
					],
				}),
			});

			const screen = await renderForm(schema);

			await screen.getByRole("button", { name: "Submit" }).click();

			const errorElement = screen.container.querySelector('[id$="-error"]');
			expect(errorElement?.textContent).toBeFalsy();
		});
	});

	describe("toggle/switch field", () => {
		test("renders toggle with label", async () => {
			const screen = await renderForm(TOGGLE);

			await expect
				.element(screen.getByText("[Accessibility] Avoid Splattercolor Screen"))
				.toBeVisible();
		});

		test("clicking toggles value", async () => {
			const screen = await renderForm(TOGGLE);
			const switchElement = screen.getByRole("switch");

			await expect.element(switchElement).not.toBeChecked();

			const label = screen.getByText(
				"[Accessibility] Avoid Splattercolor Screen",
			);
			await userEvent.click(label.element());

			await expect.element(switchElement).toBeChecked();
		});

		test("initializes with default value", async () => {
			const screen = await renderForm(TOGGLE, {
				defaultValues: { noScreen: true },
			});

			await expect.element(screen.getByRole("switch")).toBeChecked();
		});

		test("follows every click while an auto submit waits for its answer", async () => {
			const { promise: answer, resolve } = Promise.withResolvers<void>();
			const mutation = vi.fn((..._args: unknown[]) => answer);
			const screen = await render(() => (
				<SendouForm
					schema={TOGGLE}
					mutation={formMutation<{ noScreen?: boolean }>(mutation)}
					mode="autoSubmit"
				>
					<FormField name="noScreen" />
				</SendouForm>
			));
			const switchElement = screen.getByRole("switch");
			const label = screen
				.getByText("[Accessibility] Avoid Splattercolor Screen")
				.element();

			await userEvent.click(label);
			await expect.element(switchElement).toBeChecked();

			await userEvent.click(label);
			await expect.element(switchElement).not.toBeChecked();

			resolve();
			expect(mutation.mock.calls).toEqual([
				[{ noScreen: true }],
				[{ noScreen: false }],
			]);
		});
	});

	describe("radio group field", () => {
		test("renders radio options", async () => {
			const schema = v.object({
				vc: radioGroup({
					label: "labels.voiceChat",
					items: [
						{ label: "options.voiceChat.yes", value: "YES" },
						{ label: "options.voiceChat.no", value: "NO" },
						{ label: "options.voiceChat.listenOnly", value: "LISTEN_ONLY" },
					],
				}),
			});

			const screen = await renderForm(schema);

			const radios = screen.container.querySelectorAll('input[type="radio"]');
			expect(radios.length).toBe(3);
		});

		test("clicking option updates value", async () => {
			const schema = v.object({
				vc: radioGroup({
					label: "labels.voiceChat",
					items: [
						{ label: "options.voiceChat.yes", value: "YES" },
						{ label: "options.voiceChat.no", value: "NO" },
					],
				}),
			});

			const screen = await renderForm(schema);
			const noRadio = screen.getByLabelText("No");

			await userEvent.click(noRadio.element());

			await expect.element(noRadio).toBeChecked();
		});

		test("initializes with first option selected", async () => {
			const schema = v.object({
				vc: radioGroup({
					label: "labels.voiceChat",
					items: [
						{ label: "options.voiceChat.yes", value: "YES" },
						{ label: "options.voiceChat.no", value: "NO" },
					],
				}),
			});

			const screen = await renderForm(schema);
			const yesRadio = screen.getByLabelText("Yes");

			await expect.element(yesRadio).toBeChecked();
		});
	});

	describe("checkbox group field", () => {
		test("renders checkbox options", async () => {
			const schema = v.object({
				modes: checkboxGroup({
					label: "labels.buildModes",
					items: [
						{ label: "modes.TW", value: "TW" },
						{ label: "modes.SZ", value: "SZ" },
						{ label: "modes.TC", value: "TC" },
						{ label: "modes.RM", value: "RM" },
						{ label: "modes.CB", value: "CB" },
					],
				}),
			});

			const screen = await renderForm(schema);

			const checkboxes = screen.container.querySelectorAll(
				'input[type="checkbox"]',
			);
			expect(checkboxes.length).toBe(5);
		});

		test("checking options updates array value", async () => {
			const schema = v.object({
				modes: checkboxGroup({
					label: "labels.buildModes",
					items: [
						{ label: "modes.TW", value: "TW" },
						{ label: "modes.SZ", value: "SZ" },
					],
				}),
			});

			const screen = await renderForm(schema);

			const twCheckbox = screen.getByLabelText("Turf War");
			const szCheckbox = screen.getByLabelText("Splat Zones");

			await userEvent.click(twCheckbox.element());
			await userEvent.click(szCheckbox.element());

			await expect.element(twCheckbox).toBeChecked();
			await expect.element(szCheckbox).toBeChecked();
		});

		test("unchecking option removes from array", async () => {
			const schema = v.object({
				modes: checkboxGroup({
					label: "labels.buildModes",
					items: [
						{ label: "modes.TW", value: "TW" },
						{ label: "modes.SZ", value: "SZ" },
					],
				}),
			});

			const screen = await renderForm(schema);

			const twCheckbox = screen.getByLabelText("Turf War");

			await userEvent.click(twCheckbox.element());
			await expect.element(twCheckbox).toBeChecked();

			await userEvent.click(twCheckbox.element());
			await expect.element(twCheckbox).not.toBeChecked();
		});

		test("shows error when minimum selections not met", async () => {
			const screen = await renderForm(CHECKBOX_GROUP);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});

		test("checking an option that satisfies the minimum shows no error", async () => {
			const screen = await renderForm(CHECKBOX_GROUP);

			await userEvent.click(screen.getByLabelText("Turf War").element());

			expect(
				screen.container.querySelector('[id$="-error"]'),
			).not.toBeInTheDocument();
		});

		test("unchecking below the minimum shows the error without a submit", async () => {
			const screen = await renderForm(CHECKBOX_GROUP);
			const twCheckbox = screen.getByLabelText("Turf War");

			await userEvent.click(twCheckbox.element());
			await userEvent.click(twCheckbox.element());

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});
	});

	describe("validation", () => {
		test("validates multiple fields on submit", async () => {
			const schema = v.object({
				name: textField({ label: "labels.name", maxLength: 100 }),
				bio: textArea({ label: "labels.bio", maxLength: 500 }),
			});

			const screen = await renderForm(schema);

			await screen.getByRole("button", { name: "Submit" }).click();

			const errors = screen.container.querySelectorAll('[id$="-error"]');
			const visibleErrors = Array.from(errors).filter(
				(e) => e.textContent === "This field is required",
			);
			expect(visibleErrors.length).toBe(2);
		});
	});

	describe("default values", () => {
		test("initializes multiple fields with default values", async () => {
			const schema = v.object({
				name: textField({ label: "labels.name", maxLength: 100 }),
				bio: textAreaOptional({ label: "labels.bio", maxLength: 500 }),
			});

			const screen = await renderForm(schema, {
				defaultValues: {
					name: "Test Name",
					bio: "Test Bio",
				},
			});

			await expect
				.element(screen.getByLabelText("Name"))
				.toHaveValue("Test Name");
			await expect
				.element(screen.getByLabelText("Bio"))
				.toHaveValue("Test Bio");
		});

		test("falls back to schema initial value when no default provided", async () => {
			const schema = v.object({
				format: select({
					label: "labels.clockFormat",
					items: [
						{ label: "options.clockFormat.auto", value: "auto" },
						{ label: "options.clockFormat.24h", value: "24h" },
					],
				}),
			});

			const screen = await renderForm(schema);

			await expect
				.element(screen.getByLabelText("Clock format"))
				.toHaveValue("auto");
		});

		test("toggle falls back to schema initial value when no default provided", async () => {
			const schema = v.object({
				noScreen: toggleField({ label: "labels.noScreen", initialValue: true }),
			});

			const screen = await renderForm(schema);

			await expect.element(screen.getByRole("switch")).toBeChecked();
		});

		test("dynamic select falls back to schema initial value when no default provided", async () => {
			const schema = v.object({
				threshold: selectDynamic({
					label: "labels.advanceThreshold",
					initialValue: "4",
				}),
			});

			const screen = await render(() => (
				<SendouForm schema={schema}>
					<FormField
						name="threshold"
						options={["3", "4", "5"].map((value) => ({
							value,
							label: value,
						}))}
					/>
				</SendouForm>
			));

			await expect
				.element(screen.getByLabelText("Wins needed to advance"))
				.toHaveValue("4");
		});
	});

	describe("server error fallback", () => {
		test("shows fallback error when server returns error for field without DOM element", async () => {
			submitAnswer = {
				fieldErrors: { hiddenField: "forms:errors.required" },
			};

			const screen = await renderForm(SINGLE_TEXT_FIELD, {
				defaultValues: { name: "Test" },
			});
			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required (hiddenField)"))
				.toBeVisible();
		});

		test("does not show fallback error when server error has corresponding DOM element", async () => {
			submitAnswer = {
				fieldErrors: { name: "forms:errors.required" },
			};

			const screen = await renderForm(SINGLE_TEXT_FIELD, {
				defaultValues: { name: "Test" },
			});
			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
			await expect
				.element(screen.getByTestId("fallback-form-error"))
				.not.toBeInTheDocument();
		});

		test("does not show fallback error for an error of an array as a whole", async () => {
			submitAnswer = {
				fieldErrors: { members: "forms:errors.required" },
			};

			const screen = await renderForm(FIELDSET_ARRAY, {
				defaultValues: { members: [{ name: "Alice" }] },
			});
			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
			await expect
				.element(screen.getByTestId("fallback-form-error"))
				.not.toBeInTheDocument();
		});
	});

	describe("toast answers", () => {
		const renderToastForm = async (
			answer: unknown,
			props?: { resetOnSuccess?: boolean },
		) => {
			const mutation = vi.fn(async () => answer);
			const screen = await render(() => (
				<>
					<SendouForm
						schema={SINGLE_TEXT_FIELD}
						mutation={formMutation(mutation)}
						resetOnSuccess={props?.resetOnSuccess}
					>
						<FormField name="name" />
					</SendouForm>
					<SendouToastRegion />
				</>
			));
			await userEvent.type(screen.getByLabelText("Name").element(), "Typed");
			await screen.getByRole("button", { name: "Submit" }).click();

			return screen;
		};

		afterEach(() => {
			for (const { key } of toastQueue.getSnapshot()) toastQueue.close(key);
		});

		test("an error toast is shown, keeping what the user typed", async () => {
			const screen = await renderToastForm(ERROR_TOAST_ANSWER, {
				resetOnSuccess: true,
			});

			await expect.element(screen.getByText("Not today")).toBeVisible();
			await expect.element(screen.getByLabelText("Name")).toHaveValue("Typed");
		});

		test("a success toast is shown, the form keeping its values", async () => {
			const screen = await renderToastForm(SUCCESS_TOAST_ANSWER);

			await expect.element(screen.getByText("Saved it")).toBeVisible();
			await expect.element(screen.getByLabelText("Name")).toHaveValue("Typed");
		});

		test("resetOnSuccess empties the form", async () => {
			const screen = await renderToastForm(SUCCESS_TOAST_ANSWER, {
				resetOnSuccess: true,
			});

			await expect.element(screen.getByLabelText("Name")).toHaveValue("");
		});
	});

	describe("onSuccess with a mutation", () => {
		const renderMutationForm = (
			answer: () => Promise<unknown>,
			onSuccess: () => void,
		) =>
			render(() => (
				<SendouForm
					schema={SINGLE_TEXT_FIELD}
					mutation={formMutation(answer)}
					defaultValues={{ name: "Test" }}
					onSuccess={onSuccess}
				>
					<FormField name="name" />
				</SendouForm>
			));

		test.each([
			// what `reload()` and `redirect()` resolve to
			{ why: "an answer without a value", answer: undefined },
			{ why: "an answer with a value", answer: { id: 1 } },
			{ why: "a success toast", answer: SUCCESS_TOAST_ANSWER },
		])("is called after $why", async ({ answer }) => {
			const onSuccess = vi.fn();
			const screen = await renderMutationForm(async () => answer, onSuccess);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect.poll(() => onSuccess.mock.calls.length).toBe(1);
		});

		test("may read reactive state", async () => {
			const [count, setCount] = createSignal(1);
			const seen: number[] = [];
			const screen = await renderMutationForm(
				async () => undefined,
				() => {
					seen.push(count());
					setCount((current) => current + 1);
				},
			);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect.poll(() => seen).toEqual([1]);
			expect(count()).toBe(2);
		});

		test.each([
			{
				why: "field errors",
				answer: async () => ({
					fieldErrors: { name: "forms:errors.required" },
				}),
			},
			{ why: "an error toast", answer: async () => ERROR_TOAST_ANSWER },
			{
				why: "a failed call",
				answer: () => Promise.reject(new Error("Unreachable")),
			},
		])("is not called after $why", async ({ answer }) => {
			const onSuccess = vi.fn();
			const mutation = vi.fn(answer);
			const screen = await renderMutationForm(mutation, onSuccess);
			const submitButton = screen.getByRole("button", { name: "Submit" });

			await submitButton.click();
			await expect.poll(() => mutation.mock.calls.length).toBe(1);
			await expect.element(submitButton).toBeEnabled();
			await new Promise((resolve) => setTimeout(resolve, 50));

			expect(onSuccess).not.toHaveBeenCalled();
		});

		test("focuses the first field the mutation answered an error for", async () => {
			const screen = await renderMutationForm(
				async () => ({ fieldErrors: { name: "forms:errors.required" } }),
				() => {},
			);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
			await expect.element(screen.getByLabelText("Name")).toHaveFocus();
		});
	});

	describe("time range field", () => {
		test("renders two time inputs", async () => {
			const screen = await renderForm(TIME_RANGE);

			const timeInputs =
				screen.container.querySelectorAll('input[type="time"]');
			expect(timeInputs.length).toBe(2);
		});

		test("initializes with default value", async () => {
			const screen = await renderForm(TIME_RANGE, {
				defaultValues: { times: { start: "09:00", end: "17:00" } },
			});

			const timeInputs =
				screen.container.querySelectorAll('input[type="time"]');
			expect((timeInputs[0] as HTMLInputElement).value).toBe("09:00");
			expect((timeInputs[1] as HTMLInputElement).value).toBe("17:00");
		});

		test("updating time input changes value", async () => {
			const screen = await renderForm(TIME_RANGE);

			const timeInputs =
				screen.container.querySelectorAll('input[type="time"]');
			const startInput = timeInputs[0] as HTMLInputElement;

			await userEvent.fill(startInput, "10:30");

			expect(startInput.value).toBe("10:30");
		});
	});

	describe("onApply callback", () => {
		test("calls onApply with the form values instead of the mutation", async () => {
			const onApply = vi.fn();

			const screen = await render(() => (
				<SendouForm
					schema={SINGLE_TEXT_FIELD}
					defaultValues={{ name: "Test Value" }}
					onApply={onApply}
				>
					<FormField name="name" />
				</SendouForm>
			));
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({ name: "Test Value" });
		});

		test("does not call onApply when validation fails", async () => {
			const onApply = vi.fn();

			const screen = await render(() => (
				<SendouForm schema={SINGLE_TEXT_FIELD} onApply={onApply}>
					<FormField name="name" />
				</SendouForm>
			));
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).not.toHaveBeenCalled();
			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});
	});

	describe("client mode", () => {
		const TWO_TEXT_FIELDS = v.object({
			name: textField({ label: "labels.name", maxLength: 100 }),
			bio: textField({ label: "labels.bio", maxLength: 100 }),
		});

		const renderClientForm = (saveAttempted?: boolean) => {
			return render(() => (
				<SendouForm
					schema={TWO_TEXT_FIELDS}
					mode="client"
					onApply={vi.fn()}
					saveAttempted={saveAttempted}
				>
					<FormField name="name" />
					<FormField name="bio" />
				</SendouForm>
			));
		};

		test("shows no errors on mount", async () => {
			const screen = await renderClientForm();

			await expect.element(screen.getByLabelText("Name")).toBeVisible();
			expect(screen.container.querySelector("#name-error")).toBeNull();
			expect(screen.container.querySelector("#bio-error")).toBeNull();
		});

		test("shows a field's error only after blur", async () => {
			const screen = await renderClientForm();
			const input = screen.getByLabelText("Name");

			await userEvent.type(input.element(), "a");
			await userEvent.clear(input.element());
			expect(screen.container.querySelector("#name-error")).toBeNull();

			await userEvent.tab();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
			expect(screen.container.querySelector("#bio-error")).toBeNull();
		});

		test("clears a shown error once the value is valid", async () => {
			const screen = await renderClientForm();
			const input = screen.getByLabelText("Name");

			await userEvent.click(input.element());
			await userEvent.tab();
			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();

			await userEvent.type(input.element(), "Valid");

			expect(screen.container.querySelector("#name-error")).toBeNull();
		});

		test("shows every error from mount when save was attempted", async () => {
			const screen = await renderClientForm(true);

			await expect
				.element(screen.getByText("This field is required").nth(1))
				.toBeVisible();
		});
	});

	describe("address search field", () => {
		beforeEach(() => {
			const realFetch = window.fetch;
			const fetchSpy = vi
				.spyOn(window, "fetch")
				.mockImplementation((input, init) =>
					String(input).startsWith(CALENDAR_VENUE_SEARCH_ROUTE)
						? Promise.resolve(Response.json(venueSearchAnswer ?? null))
						: realFetch(input, init),
				);

			return () => fetchSpy.mockRestore();
		});

		const ADDRESS_SEARCH = v.object({
			venue: addressSearchOptional({ label: "labels.venueAddress" }),
		});
		const OAKLAND_ADDRESS =
			"550 10th Street, 94607 Oakland, California, United States";

		test("shows the picked place's address in the trigger, not its name", async () => {
			venueSearchAnswer = {
				query: "oakland",
				results: [
					{
						id: 0,
						name: `Oakland Convention Center, ${OAKLAND_ADDRESS}`,
						placeName: "Oakland Convention Center",
						address: OAKLAND_ADDRESS,
						city: "Oakland",
						countryCode: "US",
						latitude: 37.8013,
						longitude: -122.2768,
						timezone: "America/Los_Angeles",
					},
				],
			};
			const screen = await renderForm(ADDRESS_SEARCH);

			await userEvent.click(screen.getByLabelText("Venue address"));
			await userEvent.type(
				screen.getByTestId("address-search-input"),
				"oakland",
			);
			await userEvent.click(screen.getByTestId("address-search-item"));

			const trigger = screen.getByLabelText("Venue address");
			// the hidden second line of the item holds the address too
			await expect
				.element(trigger.getByText(OAKLAND_ADDRESS).first())
				.toBeVisible();
			await expect
				.element(trigger.getByText("Oakland Convention Center"))
				.not.toBeVisible();
		});

		const OAKLAND_VALUE = {
			address: OAKLAND_ADDRESS,
			city: "Oakland",
			countryCode: "US",
			latitude: 37.8013,
			longitude: -122.2768,
		};

		const renderAddressForm = async (
			defaultValues?: Record<string, unknown>,
		) => {
			const onApply = vi.fn();
			const screen = await render(() => (
				<SendouForm
					schema={ADDRESS_SEARCH}
					defaultValues={defaultValues}
					onApply={onApply}
				>
					<FormField name="venue" />
				</SendouForm>
			));

			return { screen, onApply };
		};

		test("shows results for a query cut to the longest one searched", async () => {
			const longQuery = "oakland ".repeat(40).trim();
			venueSearchAnswer = {
				query: longQuery.slice(0, 200),
				results: [
					{
						id: 0,
						name: OAKLAND_ADDRESS,
						placeName: null,
						address: OAKLAND_ADDRESS,
						city: "Oakland",
						countryCode: "US",
						latitude: 37.8013,
						longitude: -122.2768,
						timezone: "America/Los_Angeles",
					},
				],
			};
			const screen = await renderForm(ADDRESS_SEARCH);

			await userEvent.click(screen.getByLabelText("Venue address"));
			await userEvent.fill(
				screen.getByTestId("address-search-input"),
				longQuery,
			);

			await expect
				.element(screen.getByTestId("address-search-item"))
				.toBeVisible();
		});

		test("leaves the address empty while one entered by hand is incomplete", async () => {
			const { screen, onApply } = await renderAddressForm();

			await userEvent.click(screen.getByTestId("address-entry-mode-button"));
			await userEvent.type(
				screen.getByLabelText("Venue address"),
				"1 Main Street, Oakland",
			);
			await userEvent.type(
				screen.getByLabelText("Coordinates"),
				"37.8, -122.27",
			);
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({ venue: null });
		});

		test("ties the address's error to the address input entered by hand", async () => {
			submitAnswer = { fieldErrors: { venue: "forms:errors.required" } };
			const screen = await render(() => (
				<SendouForm
					schema={ADDRESS_SEARCH}
					mutation={submitMutation as never}
					defaultValues={{ venue: OAKLAND_VALUE }}
				>
					<FormField name="venue" />
				</SendouForm>
			));

			await userEvent.click(screen.getByTestId("address-entry-mode-button"));
			await screen.getByRole("button", { name: "Submit" }).click();

			const address = screen.getByLabelText("Venue address");
			await expect
				.element(address)
				.toHaveAccessibleDescription(
					"This field is required Street, postcode and city, as you want it shown",
				);
			await expect.element(address).toHaveAttribute("aria-invalid", "true");
		});

		test("shows an address entered by hand as the search's selection", async () => {
			const { screen } = await renderAddressForm({ venue: OAKLAND_VALUE });

			await userEvent.click(screen.getByTestId("address-entry-mode-button"));
			const address = screen.getByLabelText("Venue address");
			await userEvent.clear(address);
			await userEvent.type(address, "1 Main Street, Oakland");
			await userEvent.click(screen.getByTestId("address-entry-mode-button"));

			await expect
				.element(
					screen
						.getByLabelText("Venue address")
						.getByText("1 Main Street, Oakland")
						.first(),
				)
				.toBeVisible();
		});

		test("tells when the search is unavailable", async () => {
			venueSearchAnswer = {
				query: "oakland",
				results: [],
				isUnavailable: true,
			};
			const screen = await renderForm(ADDRESS_SEARCH);

			await userEvent.click(screen.getByLabelText("Venue address"));
			await userEvent.type(
				screen.getByTestId("address-search-input"),
				"oakland",
			);

			await expect
				.element(screen.getByText(/address search isn't available/))
				.toBeVisible();
		});

		test("edits the address by hand, starting from the current one", async () => {
			const { screen, onApply } = await renderAddressForm({
				venue: OAKLAND_VALUE,
			});

			await userEvent.click(screen.getByTestId("address-entry-mode-button"));
			await expect
				.element(screen.getByLabelText("Venue address"))
				.toHaveValue(OAKLAND_ADDRESS);
			const coordinates = screen.getByLabelText("Coordinates");
			await userEvent.clear(coordinates);
			await userEvent.type(coordinates, "37.8, nope");
			await expect
				.element(screen.getByText(/Write the coordinates as latitude/))
				.toBeVisible();
			await userEvent.clear(coordinates);
			await userEvent.type(coordinates, "37.8, -122.27");
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({
				venue: {
					address: OAKLAND_ADDRESS,
					city: "Oakland",
					countryCode: "US",
					latitude: 37.8,
					longitude: -122.27,
				},
			});
		});
	});

	describe("fieldset field", () => {
		test("renders fieldset with legend", async () => {
			const screen = await renderForm(NESTED_FIELDSET);

			await expect.element(screen.getByText("Editor")).toBeVisible();
		});

		test("renders nested fields inside fieldset", async () => {
			const schema = v.object({
				member: fieldset({
					label: "labels.teamEditor",
					fields: v.object({
						name: textField({ label: "labels.name", maxLength: 100 }),
						bio: textAreaOptional({ label: "labels.bio", maxLength: 500 }),
					}),
				}),
			});

			const screen = await renderForm(schema);

			await expect.element(screen.getByLabelText("Name")).toBeVisible();
			await expect.element(screen.getByLabelText("Bio")).toBeVisible();
		});

		test("typing in nested field updates value", async () => {
			const screen = await renderForm(NESTED_FIELDSET);
			const input = screen.getByLabelText("Name");

			await userEvent.type(input.element(), "Test Name");

			await expect.element(input).toHaveValue("Test Name");
		});

		test("initializes nested fields with default values", async () => {
			const screen = await renderForm(NESTED_FIELDSET, {
				defaultValues: { member: { name: "Default Name" } },
			});

			await expect
				.element(screen.getByLabelText("Name"))
				.toHaveValue("Default Name");
		});
	});

	describe("array field with primitive items", () => {
		test("renders add button", async () => {
			const screen = await renderForm(TEXT_FIELD_ARRAY);

			await expect
				.element(screen.getByRole("button", { name: "Add" }))
				.toBeVisible();
		});

		test("renders one starter item for an empty array", async () => {
			const screen = await renderForm(TEXT_FIELD_ARRAY);

			const inputs = screen.container.querySelectorAll('input[type="text"]');
			expect(inputs.length).toBe(1);

			const removeButtons = screen.container.querySelectorAll(
				'button[aria-label="Remove item"]',
			);
			expect(removeButtons.length).toBe(0);
		});

		test("clicking add creates new item", async () => {
			const screen = await renderForm(TEXT_FIELD_ARRAY);

			// adding from the single empty starter row materializes it and appends a new one
			await screen.getByRole("button", { name: "Add" }).click();
			expect(
				screen.container.querySelectorAll('input[type="text"]').length,
			).toBe(2);

			await screen.getByRole("button", { name: "Add" }).click();
			expect(
				screen.container.querySelectorAll('input[type="text"]').length,
			).toBe(3);
		});

		test("renders remove button for each item when above minimum", async () => {
			const screen = await renderForm(TEXT_FIELD_ARRAY, {
				defaultValues: { urls: ["http://example.com"] },
			});

			const removeButtons = screen.container.querySelectorAll(
				'button[aria-label="Remove item"]',
			);
			expect(removeButtons.length).toBe(1);
		});

		test("clicking remove deletes item", async () => {
			const screen = await renderForm(TEXT_FIELD_ARRAY, {
				defaultValues: { urls: ["http://example.com", "http://test.com"] },
			});

			let inputs = screen.container.querySelectorAll('input[type="text"]');
			expect(inputs.length).toBe(2);

			const removeButtons = screen.container.querySelectorAll(
				'button[aria-label="Remove item"]',
			);
			await userEvent.click(removeButtons[0]);

			inputs = screen.container.querySelectorAll('input[type="text"]');
			expect(inputs.length).toBe(1);
		});

		test("disables add button when max items reached", async () => {
			const schema = v.object({
				urls: array({
					label: "labels.urls",
					min: 0,
					max: 2,
					field: textField({ maxLength: 100 }),
				}),
			});

			const screen = await renderForm(schema, {
				defaultValues: { urls: ["http://a.com", "http://b.com"] },
			});

			const addButton = screen.getByRole("button", { name: "Add" });
			await expect.element(addButton).toBeDisabled();
		});
	});

	describe("array field with fieldset items", () => {
		test("renders array items as fieldsets", async () => {
			const screen = await renderForm(FIELDSET_ARRAY, {
				defaultValues: { members: [{ name: "Alice" }] },
			});

			await expect.element(screen.getByText("#1")).toBeVisible();
			await expect.element(screen.getByLabelText("Name")).toHaveValue("Alice");
		});

		test("renders one starter fieldset for an empty array", async () => {
			const screen = await renderForm(FIELDSET_ARRAY);

			await expect.element(screen.getByText("#1")).toBeVisible();

			// rendered but hidden so the header keeps a stable height
			const removeButtons = screen.container.querySelectorAll(
				'button[aria-label="Remove item"]',
			);
			expect(removeButtons.length).toBe(1);
			expect(removeButtons[0].classList.contains("invisible")).toBe(true);
		});

		test("add button creates new fieldset item", async () => {
			const screen = await renderForm(FIELDSET_ARRAY);

			await screen.getByRole("button", { name: "Add" }).click();
			await screen.getByRole("button", { name: "Add" }).click();

			await expect.element(screen.getByText("#2")).toBeVisible();
		});

		test("remove button removes fieldset item", async () => {
			const screen = await renderForm(FIELDSET_ARRAY, {
				defaultValues: { members: [{ name: "Alice" }, { name: "Bob" }] },
			});

			const removeButtons = screen.container.querySelectorAll(
				'button[aria-label="Remove item"]',
			);
			expect(removeButtons.length).toBe(2);

			await userEvent.click(removeButtons[0]);

			const inputs = screen.container.querySelectorAll('input[type="text"]');
			expect(inputs.length).toBe(1);
			expect((inputs[0] as HTMLInputElement).value).toBe("Bob");
		});

		test("sortable array renders move buttons and reorders items", async () => {
			const schema = v.object({
				members: array({
					label: "labels.members",
					min: 0,
					max: 10,
					sortable: true,
					field: fieldset({
						fields: singleTextField(),
					}),
				}),
			});

			const screen = await renderForm(schema, {
				defaultValues: { members: [{ name: "Alice" }, { name: "Bob" }] },
			});

			const moveDownButtons = screen.container.querySelectorAll(
				'button[aria-label="Move down"]',
			);
			expect(moveDownButtons.length).toBe(2);

			// the first item can't move up and the last can't move down
			const moveUpButtons = screen.container.querySelectorAll(
				'button[aria-label="Move up"]',
			);
			expect((moveUpButtons[0] as HTMLButtonElement).disabled).toBe(true);
			expect((moveDownButtons[1] as HTMLButtonElement).disabled).toBe(true);

			await userEvent.click(moveDownButtons[0]);

			const inputs = screen.container.querySelectorAll('input[type="text"]');
			expect((inputs[0] as HTMLInputElement).value).toBe("Bob");
			expect((inputs[1] as HTMLInputElement).value).toBe("Alice");
		});

		test("non-sortable array renders no move buttons", async () => {
			const screen = await renderForm(FIELDSET_ARRAY, {
				defaultValues: { members: [{ name: "Alice" }, { name: "Bob" }] },
			});

			const moveButtons = screen.container.querySelectorAll(
				'button[aria-label="Move down"], button[aria-label="Move up"]',
			);
			expect(moveButtons.length).toBe(0);
		});

		test("removing an added fieldset row returns to a single non-removable row", async () => {
			// like the staff form: the select gives a fresh row a non-empty default yet it is still pristine
			const schema = v.object({
				staff: array({
					label: "labels.members",
					min: 0,
					max: 10,
					field: fieldset({
						fields: v.object({
							name: textField({ label: "labels.name", maxLength: 100 }),
							role: select({
								label: "labels.staffRole",
								items: [
									{ value: "ORGANIZER", label: "options.staffRole.ORGANIZER" },
									{ value: "STREAMER", label: "options.staffRole.STREAMER" },
								],
							}),
						}),
					}),
				}),
			});

			const screen = await renderForm(schema);

			const removeButtonEls = () =>
				screen.container.querySelectorAll('button[aria-label="Remove item"]');

			expect(removeButtonEls().length).toBe(1);
			expect(removeButtonEls()[0].classList.contains("invisible")).toBe(true);

			await screen.getByRole("button", { name: "Add" }).click();

			await expect.element(screen.getByText("#2")).toBeVisible();
			expect(removeButtonEls().length).toBe(2);
			for (const button of removeButtonEls()) {
				expect(button.classList.contains("invisible")).toBe(false);
			}

			// back to the single starter row, not a lingering blank row with a visible remove button
			await userEvent.click(removeButtonEls()[1]);

			await expect.element(screen.getByText("#1")).toBeVisible();
			expect(screen.container.querySelectorAll("fieldset").length).toBe(1);
			expect(removeButtonEls().length).toBe(1);
			expect(removeButtonEls()[0].classList.contains("invisible")).toBe(true);
		});

		test("typing in nested fieldset field updates value", async () => {
			const screen = await renderForm(FIELDSET_ARRAY, {
				defaultValues: { members: [{ name: "" }] },
			});

			const input = screen.getByLabelText("Name");
			await userEvent.type(input.element(), "New Name");

			await expect.element(input).toHaveValue("New Name");
		});

		test("editing a starter row commits its select default on submit", async () => {
			// regression: editing one field of the starter row must seed its other fieldset defaults
			const onApply = vi.fn();
			const schema = v.object({
				staff: array({
					label: "labels.members",
					min: 0,
					max: 10,
					field: fieldset({
						fields: v.object({
							name: textField({ label: "labels.name", maxLength: 100 }),
							role: select({
								label: "labels.staffRole",
								items: [
									{ value: "ORGANIZER", label: "options.staffRole.ORGANIZER" },
									{ value: "STREAMER", label: "options.staffRole.STREAMER" },
								],
							}),
						}),
					}),
				}),
			});

			const screen = await render(() => (
				<SendouForm schema={schema} onApply={onApply}>
					<FormField name="staff" />
				</SendouForm>
			));

			await userEvent.type(screen.getByLabelText("Name").element(), "Alice");
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({
				staff: [{ name: "Alice", role: "ORGANIZER" }],
			});
		});

		test("shows error on specific nested field within array item", async () => {
			const schema = v.object({
				series: array({
					label: "labels.orgSeries",
					min: 1,
					max: 10,
					field: fieldset({
						fields: v.object({
							name: textField({ label: "labels.name", maxLength: 100 }),
							description: textAreaOptional({
								label: "labels.description",
								maxLength: 500,
							}),
						}),
					}),
				}),
			});

			const screen = await renderForm(schema, {
				defaultValues: { series: [{ name: "", description: "some text" }] },
			});

			await screen.getByRole("button", { name: "Submit" }).click();

			const nameInput = screen.getByLabelText("Name");
			await expect.element(nameInput).toHaveAttribute("aria-invalid", "true");
		});

		test("shows 'This field is required' for empty required field in array fieldset", async () => {
			const schema = v.object({
				series: array({
					label: "labels.orgSeries",
					min: 1,
					max: 10,
					field: fieldset({
						fields: singleTextField(),
					}),
				}),
			});

			const screen = await renderForm(schema, {
				defaultValues: { series: [{ name: "" }] },
			});

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});

		test("setItemField batches multiple field updates correctly", async () => {
			const schema = v.object({
				members: array({
					label: "labels.members",
					min: 1,
					max: 10,
					field: fieldset({
						fields: v.object({
							name: textFieldOptional({ label: "labels.name", maxLength: 100 }),
							bio: textFieldOptional({ label: "labels.bio", maxLength: 100 }),
						}),
					}),
				}),
			});

			const screen = await renderForm(schema, {
				defaultValues: { members: [{ name: "", bio: "" }] },
			});

			const inputA = screen.getByLabelText("Name");
			const inputB = screen.getByLabelText("Bio");

			await userEvent.type(inputA.element(), "Value A");
			await userEvent.type(inputB.element(), "Value B");

			await expect.element(inputA).toHaveValue("Value A");
			await expect.element(inputB).toHaveValue("Value B");
		});
	});

	describe("array field with custom-rendered items", () => {
		const memberSchema = () =>
			v.object({
				members: array({
					label: "labels.members",
					min: 0,
					max: 10,
					field: fieldset({
						fields: v.object({
							name: textField({ label: "labels.name", maxLength: 100 }),
							role: select({
								label: "labels.staffRole",
								items: [
									{ value: "ORGANIZER", label: "options.staffRole.ORGANIZER" },
									{ value: "STREAMER", label: "options.staffRole.STREAMER" },
								],
							}),
						}),
					}),
				}),
			});

		function renderCustomArrayForm(options?: {
			defaultValues?: Record<string, unknown>;
			onApply?: (values: Record<string, unknown>) => void;
		}) {
			return render(() => (
				<SendouForm
					schema={memberSchema()}
					defaultValues={options?.defaultValues}
					onApply={options?.onApply}
				>
					<FormField name="members">
						{(ctx: ArrayItemRenderContext) => (
							<div>
								<div data-testid={`member-${ctx.index}`}>
									{ctx.values.name as string} / {ctx.values.role as string}
								</div>
								<button
									type="button"
									onClick={() =>
										ctx.setItemField(
											"name",
											`${ctx.values.name as string} edited`,
										)
									}
								>
									Edit member {ctx.index + 1}
								</button>
								{ctx.canRemove ? (
									<button type="button" onClick={() => ctx.remove()}>
										Remove member {ctx.index + 1}
									</button>
								) : null}
							</div>
						)}
					</FormField>
				</SendouForm>
			));
		}

		const memberTestIds = (screen: Awaited<ReturnType<typeof render>>) =>
			screen.container.querySelectorAll('[data-testid^="member-"]');

		test("renders each item through the render function with its values", async () => {
			const screen = await renderCustomArrayForm({
				defaultValues: {
					members: [
						{ name: "Alice", role: "ORGANIZER" },
						{ name: "Bob", role: "STREAMER" },
					],
				},
			});

			await expect
				.element(screen.getByTestId("member-0"))
				.toHaveTextContent("Alice / ORGANIZER");
			await expect
				.element(screen.getByTestId("member-1"))
				.toHaveTextContent("Bob / STREAMER");
		});

		test("add button appends a new custom-rendered item", async () => {
			const screen = await renderCustomArrayForm();

			expect(memberTestIds(screen).length).toBe(1);

			await screen.getByRole("button", { name: "Add" }).click();

			await expect
				.element(screen.getByTestId("member-1"))
				.toHaveTextContent("/ ORGANIZER");
			expect(memberTestIds(screen).length).toBe(2);
		});

		test("remove removes exactly the clicked item", async () => {
			const onApply = vi.fn();
			const screen = await renderCustomArrayForm({
				defaultValues: {
					members: [
						{ name: "Alice", role: "ORGANIZER" },
						{ name: "Bob", role: "STREAMER" },
						{ name: "Carol", role: "STREAMER" },
					],
				},
				onApply,
			});

			await screen.getByRole("button", { name: "Remove member 2" }).click();

			expect(memberTestIds(screen).length).toBe(2);
			await expect
				.element(screen.getByTestId("member-0"))
				.toHaveTextContent("Alice / ORGANIZER");
			await expect
				.element(screen.getByTestId("member-1"))
				.toHaveTextContent("Carol / STREAMER");

			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({
				members: [
					expect.objectContaining({ name: "Alice", role: "ORGANIZER" }),
					expect.objectContaining({ name: "Carol", role: "STREAMER" }),
				],
			});
		});

		test("remove after add acts on the grown array, not a stale one", async () => {
			const screen = await renderCustomArrayForm({
				defaultValues: {
					members: [
						{ name: "Alice", role: "ORGANIZER" },
						{ name: "Bob", role: "STREAMER" },
					],
				},
			});

			await screen.getByRole("button", { name: "Add" }).click();
			await screen.getByRole("button", { name: "Remove member 1" }).click();

			// a stale remove would filter the pre-add array, dropping the fresh row along with Alice
			expect(memberTestIds(screen).length).toBe(2);
			await expect
				.element(screen.getByTestId("member-0"))
				.toHaveTextContent("Bob / STREAMER");
		});

		test("remove after editing a different item keeps the edit", async () => {
			const onApply = vi.fn();
			const screen = await renderCustomArrayForm({
				defaultValues: {
					members: [
						{ name: "Alice", role: "ORGANIZER" },
						{ name: "Bob", role: "STREAMER" },
						{ name: "Carol", role: "STREAMER" },
					],
				},
				onApply,
			});

			// editing item 1 doesn't re-render memoized item 3, whose remove must not read a stale closure
			await screen.getByRole("button", { name: "Edit member 1" }).click();
			await screen.getByRole("button", { name: "Remove member 3" }).click();

			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({
				members: [
					expect.objectContaining({ name: "Alice edited", role: "ORGANIZER" }),
					expect.objectContaining({ name: "Bob", role: "STREAMER" }),
				],
			});
		});

		test("setItemField updates only the targeted item's field", async () => {
			const onApply = vi.fn();
			const screen = await renderCustomArrayForm({
				defaultValues: {
					members: [
						{ name: "Alice", role: "ORGANIZER" },
						{ name: "Bob", role: "STREAMER" },
					],
				},
				onApply,
			});

			await screen.getByRole("button", { name: "Edit member 2" }).click();

			await expect
				.element(screen.getByTestId("member-1"))
				.toHaveTextContent("Bob edited / STREAMER");
			await expect
				.element(screen.getByTestId("member-0"))
				.toHaveTextContent("Alice / ORGANIZER");

			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({
				members: [
					expect.objectContaining({ name: "Alice", role: "ORGANIZER" }),
					expect.objectContaining({ name: "Bob edited", role: "STREAMER" }),
				],
			});
		});

		test("itemName renders a nested FormField bound to the item", async () => {
			const onApply = vi.fn();
			const schema = memberSchema();

			const screen = await render(() => (
				<SendouForm
					schema={schema}
					defaultValues={{
						members: [{ name: "Alice", role: "ORGANIZER" }],
					}}
					onApply={onApply}
				>
					<FormField name="members">
						{(ctx: ArrayItemRenderContext) => (
							<FormField name={`${ctx.itemName}.name`} />
						)}
					</FormField>
				</SendouForm>
			));
			const input = screen.getByLabelText("Name");

			await expect.element(input).toHaveValue("Alice");

			await userEvent.type(input.element(), " Smith");
			await screen.getByRole("button", { name: "Submit" }).click();

			expect(onApply).toHaveBeenCalledWith({
				members: [
					expect.objectContaining({ name: "Alice Smith", role: "ORGANIZER" }),
				],
			});
		});
	});

	describe("array field item removal preserves remaining items", () => {
		test("removing a middle member preserves userSearch values of members below", async () => {
			let latestValues: Record<string, unknown> = {};

			function ValueCapture() {
				const ctx = useFormFieldContext();
				createEffect(
					() => ctx.values(),
					(values) => {
						latestValues = values;
					},
				);
				return null;
			}

			const schema = v.object({
				members: array({
					label: "labels.members",
					max: 10,
					field: fieldset({
						fields: v.object({
							userId: userSearch({ label: "labels.user" }),
							role: select({
								label: "labels.orgMemberRole",
								items: [
									{ label: "options.orgRole.ADMIN", value: "ADMIN" },
									{ label: "options.orgRole.MEMBER", value: "MEMBER" },
								],
							}),
						}),
					}),
				}),
			});

			const defaultValues = {
				members: [
					{ userId: 10, role: "ADMIN" as const },
					{ userId: 20, role: "MEMBER" as const },
					{ userId: 30, role: "MEMBER" as const },
					{ userId: 40, role: "MEMBER" as const },
					{ userId: 50, role: "MEMBER" as const },
				],
			};

			const screen = await render(() => (
				<SendouForm schema={schema} defaultValues={defaultValues}>
					<FormField name="members" />
					<ValueCapture />
				</SendouForm>
			));

			const removeButtons = screen.container.querySelectorAll(
				'button[aria-label="Remove item"]',
			);
			expect(removeButtons.length).toBe(5);

			// the 3rd member, userId 30
			await userEvent.click(removeButtons[2]);

			await new Promise((resolve) => setTimeout(resolve, 200));

			const members = latestValues.members as Array<{
				userId: number | null;
				role: string;
			}>;
			expect(members).toHaveLength(4);
			expect(members[0].userId).toBe(10);
			expect(members[1].userId).toBe(20);
			// Bug: UserSearch cleanup effect clears userId for shifted items
			expect(members[2].userId).toBe(40);
			expect(members[3].userId).toBe(50);
		});
	});

	describe("render isolation", () => {
		test("typing in one field does not re-render sibling fields", async () => {
			const schema = v.object({
				name: textField({ label: "labels.name", maxLength: 100 }),
				bio: textFieldOptional({ label: "labels.bio", maxLength: 100 }),
			});

			// Solid has no re-renders to count: count the writes to each input's value and the DOM changes around it
			const screen = await render(() => (
				<SendouForm schema={schema} defaultValues={{}}>
					{({ FormField: TypedFormField }) => (
						<>
							<div data-testid="name-field">
								<TypedFormField name="name" />
							</div>
							<div data-testid="bio-field">
								<TypedFormField name="bio" />
							</div>
						</>
					)}
				</SendouForm>
			));

			const nameInput = screen
				.getByLabelText("Name")
				.element() as HTMLInputElement;
			const bioInput = screen
				.getByLabelText("Bio")
				.element() as HTMLInputElement;
			const nameWrites = countValueWrites(nameInput);
			const bioWrites = countValueWrites(bioInput);
			const bioMutations: MutationRecord[] = [];
			const observer = new MutationObserver((records) =>
				bioMutations.push(...records),
			);
			observer.observe(screen.getByTestId("bio-field").element(), {
				subtree: true,
				childList: true,
				attributes: true,
				characterData: true,
			});

			await userEvent.type(nameInput, "hello");
			bioMutations.push(...observer.takeRecords());
			observer.disconnect();

			const nameRenders = nameWrites();
			const bioRenders = bioWrites() + bioMutations.length;

			expect(nameRenders).toBeGreaterThanOrEqual(5);
			expect(bioRenders).toBe(0);
		});
	});

	describe("search params around the form", () => {
		const PAGE_SEARCH_PARAMS = SearchParams.define({
			tab: SP.param(v.string(), { default: "" }),
		});

		async function renderFormBetweenTabs() {
			const screen = await render(
				() => (
					<>
						<UnsavedChangesGuard />
						<a href="/?id=1&tab=theme">Theme tab</a>
						<a href="/?id=2">Other item</a>
						<SendouForm
							schema={SINGLE_TEXT_FIELD}
							pageSearchParams={PAGE_SEARCH_PARAMS}
							mutation={formMutation(submitMutation)}
						>
							<FormField name="name" />
						</SendouForm>
					</>
				),
				{ path: "/?id=1" },
			);
			await userEvent.type(screen.getByLabelText("Name").element(), "Typed");

			return screen;
		}

		test("a param of the page leaves what is typed as it is", async () => {
			const screen = await renderFormBetweenTabs();
			const input = screen.getByLabelText("Name").element();

			await screen.getByRole("link", { name: "Theme tab" }).click();

			await expect
				.element(screen.getByText("Unsaved changes"))
				.not.toBeInTheDocument();
			expect(screen.getByLabelText("Name").element()).toBe(input);
			await expect.element(screen.getByLabelText("Name")).toHaveValue("Typed");
		});

		test("another param asks first, then starts the form over", async () => {
			const screen = await renderFormBetweenTabs();

			await screen.getByRole("link", { name: "Other item" }).click();
			await expect.element(screen.getByText("Unsaved changes")).toBeVisible();
			await screen.getByTestId("discard-changes-button").click();

			await expect.element(screen.getByLabelText("Name")).toHaveValue("");
		});
	});

	describe("steps", () => {
		const STEPS_SCHEMA = v.object({
			name: textField({ label: "labels.name", maxLength: 100 }),
			bio: textField({ label: "labels.bio", maxLength: 100 }),
		});
		const STEPS = [
			{ name: "first", label: "steps.tournament.basics", fields: ["name"] },
			{ name: "second", label: "steps.tournament.teams", fields: ["bio"] },
		] as const;

		// a browser router since the current step lives in the URL
		function renderStepsForm(
			defaultValues?: Record<string, unknown>,
			options?: {
				submitOnEveryStep?: boolean;
				onApply?: (values: unknown) => void;
			},
		) {
			return render(
				() => (
					<SendouForm
						schema={STEPS_SCHEMA}
						steps={STEPS}
						defaultValues={defaultValues}
						mutation={submitMutation as never}
						submitOnEveryStep={options?.submitOnEveryStep}
						onApply={options?.onApply}
					>
						<FormStep name="first">
							<FormField name="name" />
						</FormStep>
						<FormStep name="second">
							<FormField name="bio" />
						</FormStep>
					</SendouForm>
				),
				{ history: "browser" },
			);
		}

		afterEach(() => {
			window.history.replaceState(null, "", window.location.pathname);
		});

		test("shows only the current step's fields", async () => {
			const screen = await renderStepsForm();

			await expect.element(screen.getByLabelText("Name")).toBeVisible();
			await expect.element(screen.getByLabelText("Bio")).not.toBeVisible();
		});

		test("keeps the user on the step while its fields are invalid", async () => {
			const screen = await renderStepsForm();

			await userEvent.click(screen.getByTestId("form-next-step-button"));

			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
			await expect.element(screen.getByLabelText("Name")).toBeVisible();
		});

		test("moves on without showing the next step's errors yet", async () => {
			const screen = await renderStepsForm();

			await userEvent.type(screen.getByLabelText("Name").element(), "Test");
			await userEvent.click(screen.getByTestId("form-next-step-button"));

			await expect.element(screen.getByLabelText("Bio")).toBeVisible();
			await expect
				.element(screen.getByText("This field is required"))
				.not.toBeInTheDocument();
		});

		test("pressing enter in a field moves to the next step", async () => {
			const screen = await renderStepsForm();

			await userEvent.type(
				screen.getByLabelText("Name").element(),
				"Test{Enter}",
			);

			await expect.element(screen.getByLabelText("Bio")).toBeVisible();
		});

		test("shows the submit button only from the last step on", async () => {
			const screen = await renderStepsForm({ name: "Test" });

			await expect
				.element(screen.getByRole("button", { name: "Submit" }))
				.not.toBeInTheDocument();

			await userEvent.click(screen.getByTestId("form-next-step-button"));

			await expect
				.element(screen.getByRole("button", { name: "Submit" }))
				.toBeVisible();
			await userEvent.click(screen.getByRole("button", { name: "Back" }));
			await expect.element(screen.getByLabelText("Name")).toBeVisible();
			await expect
				.element(screen.getByRole("button", { name: "Submit" }))
				.toBeVisible();
		});

		test("submits from the first step with submitOnEveryStep", async () => {
			const onApply = vi.fn();
			const screen = await renderStepsForm(
				{ name: "Test", bio: "Bio" },
				{ submitOnEveryStep: true, onApply },
			);

			await userEvent.click(screen.getByRole("button", { name: "Submit" }));

			expect(onApply).toHaveBeenCalledWith(
				expect.objectContaining({ name: "Test", bio: "Bio" }),
			);
			await expect.element(screen.getByLabelText("Name")).toBeVisible();
		});

		test("pressing enter moves on even when the submit button is shown", async () => {
			const onApply = vi.fn();
			const screen = await renderStepsForm(
				{ name: "Test", bio: "Bio" },
				{ submitOnEveryStep: true, onApply },
			);

			await userEvent.type(screen.getByLabelText("Name").element(), "{Enter}");

			await expect.element(screen.getByLabelText("Bio")).toBeVisible();
			expect(onApply).not.toHaveBeenCalled();
		});

		test("browser back goes to the previous step", async () => {
			const screen = await renderStepsForm({ name: "Test" });

			await userEvent.click(screen.getByTestId("form-next-step-button"));
			await expect.element(screen.getByLabelText("Bio")).toBeVisible();
			expect(new URL(window.location.href).search).toBe("?step=second");

			window.history.back();

			await expect.element(screen.getByLabelText("Name")).toBeVisible();
			await expect.element(screen.getByLabelText("Bio")).not.toBeVisible();
		});

		test("starts on the step in the URL", async () => {
			window.history.replaceState(null, "", "?step=second");

			const screen = await renderStepsForm({ name: "Test" });

			await expect.element(screen.getByLabelText("Bio")).toBeVisible();
		});

		test("switches to the step of a field the server returned an error for", async () => {
			submitAnswer = { fieldErrors: { name: "forms:errors.required" } };

			const screen = await renderStepsForm({ name: "Test", bio: "Bio" });
			await userEvent.click(screen.getByTestId("form-next-step-button"));
			await userEvent.click(screen.getByRole("button", { name: "Submit" }));

			await expect.element(screen.getByLabelText("Name")).toBeVisible();
			await expect
				.element(screen.getByText("This field is required"))
				.toBeVisible();
		});
	});

	describe("accessibility wiring", () => {
		const everyFieldType = () =>
			v.object({
				name: textField({ label: "labels.name", maxLength: 100 }),
				text: textArea({ label: "labels.text", maxLength: 100 }),
				vc: radioGroup({
					label: "labels.voiceChat",
					items: [
						{ label: "options.voiceChat.yes", value: "YES" },
						{ label: "options.voiceChat.no", value: "NO" },
					],
				}),
				modes: checkboxGroup({
					label: "labels.buildModes",
					items: [{ label: "modes.TW", value: "TW" }],
					minLength: 1,
				}),
				noScreen: toggleField({ label: "labels.noScreen" }),
				startTime: datetime({ label: "labels.startTime" }),
				times: timeRangeOptional({
					label: "labels.weekdayTimes",
					startLabel: "labels.start",
					endLabel: "labels.end",
				}),
				weapon: weaponSelect({ label: "labels.weapon" }),
				subWeapon: subWeaponSelect({ label: "labels.subWeapon" }),
				favoriteStage: stageSelect({ label: "labels.favoriteStage" }),
				weaponPool: weaponPool({
					label: "labels.weaponPool",
					maxCount: 5,
					minCount: 1,
				}),
				user: userSearch({ label: "labels.user" }),
				member: fieldset({
					label: "labels.teamEditor",
					fields: singleTextField(),
				}),
				urls: array({
					label: "labels.urls",
					min: 0,
					max: 5,
					field: textField({ maxLength: 100 }),
				}),
			});

		const clockFormatItems = [
			{ label: "options.clockFormat.auto", value: "auto" },
			{ label: "options.clockFormat.24h", value: "24h" },
		] as const;

		/** Always failing dual select, so the form has an error to point at. */
		const dualSelectInError = () =>
			dualSelectOptional({
				fields: [
					{ label: "labels.start", items: [...clockFormatItems] },
					{ label: "labels.end", items: [...clockFormatItems] },
				],
				validate: { func: () => false, message: "errors.required" },
			});

		const moreFieldTypes = () =>
			v.object({
				format: select({
					label: "labels.clockFormat",
					items: [...clockFormatItems],
				}),
				searchableFormat: select({
					label: "labels.clockFormat",
					items: [...clockFormatItems],
					searchable: true,
				}),
				range: dualSelectInError(),
				mapPool: mapPoolOptional({ label: "labels.mapPool" }),
				logo: image({ label: "labels.logo", autoValidate: false }),
				team: teamSearchOptional({ label: "labels.regTeam" }),
				tournament: tournamentSearchOptional({
					label: "labels.regImportSourceTournament",
				}),
				venue: addressSearchOptional({ label: "labels.venueAddress" }),
			});

		test.each([
			{ why: "first set", schema: everyFieldType },
			{ why: "second set", schema: moreFieldTypes },
		])(
			"every label and aria reference points at an element on the page ($why of field types)",
			async ({ schema }) => {
				const screen = await renderForm(schema());
				await screen.getByRole("button", { name: "Submit" }).click();
				await expect
					.element(screen.getByText("This field is required").first())
					.toBeVisible();

				const missingIds: string[] = [];
				for (const label of screen.container.querySelectorAll("label[for]")) {
					const id = label.getAttribute("for")!;
					if (!document.getElementById(id)) missingIds.push(`for=${id}`);
				}
				for (const attribute of [
					"aria-labelledby",
					"aria-describedby",
					"aria-errormessage",
				]) {
					for (const element of screen.container.querySelectorAll(
						`[${attribute}]`,
					)) {
						for (const id of element.getAttribute(attribute)!.split(" ")) {
							if (!document.getElementById(id)) {
								missingIds.push(`${attribute}=${id}`);
							}
						}
					}
				}

				expect(missingIds).toEqual([]);
			},
		);

		test.each([
			{
				why: "checkbox group",
				schema: () => CHECKBOX_GROUP,
				control: "group",
				name: "Modes *",
			},
			{
				why: "weapon select",
				schema: () =>
					v.object({ weapon: weaponSelect({ label: "labels.weapon" }) }),
				control: "button",
				name: "Weapon * Select a weapon",
			},
			{
				why: "dual select",
				schema: () => v.object({ range: dualSelectInError() }),
				control: "combobox",
				name: "Start",
			},
			{
				why: "weapon pool",
				schema: () =>
					v.object({
						weaponPool: weaponPool({
							label: "labels.weaponPool",
							maxCount: 5,
							minCount: 1,
						}),
					}),
				control: "button",
				name: "Weapon pool Select a weapon",
			},
			{
				why: "user search",
				schema: () => v.object({ user: userSearch({ label: "labels.user" }) }),
				control: "button",
				name: "User * User search",
			},
		] as const)(
			"describes the $why by its error once submitted",
			async ({ schema, control, name }) => {
				const screen = await renderForm(schema());

				await screen.getByRole("button", { name: "Submit" }).click();
				await expect
					.poll(() => screen.container.querySelector('[id$="-error"]'))
					.toBeInTheDocument();
				const errorText =
					screen.container.querySelector('[id$="-error"]')!.textContent!;

				await expect
					.element(screen.getByRole(control, { name, exact: true }))
					.toHaveAccessibleDescription(errorText);
			},
		);

		test("marks each checkbox of a group in error invalid", async () => {
			const screen = await renderForm(CHECKBOX_GROUP);

			await screen.getByRole("button", { name: "Submit" }).click();

			await expect
				.element(screen.getByLabelText("Turf War"))
				.toHaveAttribute("aria-invalid", "true");
		});

		test("names the radio group by its label", async () => {
			const screen = await renderForm(
				v.object({
					vc: radioGroup({
						label: "labels.voiceChat",
						items: [{ label: "options.voiceChat.yes", value: "YES" }],
					}),
				}),
			);

			await expect
				.element(screen.getByRole("radiogroup", { name: "Can voice chat *" }))
				.toBeVisible();
		});

		test("names a select by its label and the picked option", async () => {
			const screen = await renderForm(
				v.object({ weapon: weaponSelect({ label: "labels.weapon" }) }),
				{ defaultValues: { weapon: 40 } },
			);

			await expect
				.element(
					screen.getByRole("button", {
						name: "Weapon * Splattershot",
						exact: true,
					}),
				)
				.toBeVisible();
		});
	});
});

function countValueWrites(input: HTMLInputElement) {
	const descriptor = Object.getOwnPropertyDescriptor(
		HTMLInputElement.prototype,
		"value",
	)!;
	let writes = 0;
	Object.defineProperty(input, "value", {
		configurable: true,
		get() {
			return descriptor.get!.call(this);
		},
		set(value: string) {
			writes++;
			descriptor.set!.call(this, value);
		},
	});

	return () => writes;
}

describe("updates of an edit", () => {
	/** Counts how many times what it renders was computed. */
	function ReadCounter(props: { read: () => unknown; onRead: () => void }) {
		const text = () => {
			props.onRead();
			return JSON.stringify(props.read());
		};

		return <output>{text()}</output>;
	}

	function ValueCounter(props: { path: string; onRead: () => void }) {
		const value = useFormValue(() => props.path);

		return <ReadCounter read={value} onRead={props.onRead} />;
	}

	type MembersValues = { members: Array<{ name: string }> };

	const TWO_MEMBERS: MembersValues = {
		members: [{ name: "Alpha" }, { name: "Bravo" }],
	};

	test.each([
		{ why: "before a submit", isSubmitted: false },
		{ why: "after a submit", isSubmitted: true },
	])("cost the same in a form of any size, $why", async ({ isSubmitted }) => {
		const rerunsOfEdit = async (memberCount: number) => {
			const screen = await renderForm(FIELDSET_ARRAY, {
				defaultValues: {
					members: Array.from({ length: memberCount }, () => ({ name: "A" })),
				},
			});
			const input = screen.container.querySelector("input")!;
			const type = (value: string) => {
				input.value = value;
				input.dispatchEvent(new InputEvent("input", { bubbles: true }));
				flush();
			};
			if (isSubmitted) {
				type("");
				screen.container.querySelector("form")!.requestSubmit();
				flush();
			}

			const { artifact } = await captureArtifact(() => type("B"));
			screen.unmount();

			return artifact.attribution!.reruns.length;
		};

		const small = await rerunsOfEdit(2);

		expect(small).toBeGreaterThan(0);
		expect(await rerunsOfEdit(10)).toBe(small);
	});

	test("reach only the readers of the edited path and of what contains it", async () => {
		const reads = { edited: 0, sibling: 0, siblingItem: 0, array: 0 };
		const screen = await render(() => (
			<SendouForm
				schema={FIELDSET_ARRAY}
				mutation={formMutation<MembersValues>(submitMutation)}
				defaultValues={TWO_MEMBERS}
			>
				<FormField name="members" />
				<ValueCounter path="members[0].name" onRead={() => reads.edited++} />
				<ValueCounter path="members[1].name" onRead={() => reads.sibling++} />
				<ValueCounter path="members[1]" onRead={() => reads.siblingItem++} />
				<ValueCounter path="members" onRead={() => reads.array++} />
			</SendouForm>
		));
		const readsBefore = { ...reads };

		await userEvent.type(screen.getByLabelText("Name").first(), "!");

		await expect.element(screen.getByText('"Alpha!"').first()).toBeVisible();
		expect(reads).toEqual({
			...readsBefore,
			edited: readsBefore.edited + 1,
			array: readsBefore.array + 1,
		});
	});

	test("leave the other items of a custom rendered array alone", async () => {
		const reads = [0, 0];
		const screen = await render(() => (
			<SendouForm
				schema={FIELDSET_ARRAY}
				mutation={formMutation<MembersValues>(submitMutation)}
				defaultValues={TWO_MEMBERS}
			>
				<FormField name="members">
					{(item: ArrayItemRenderContext) => (
						<>
							<FormField name={`${item.itemName}.name`} />
							<ReadCounter
								read={() => item.values}
								onRead={() => reads[item.index]++}
							/>
						</>
					)}
				</FormField>
			</SendouForm>
		));
		const [firstBefore, secondBefore] = reads;

		await userEvent.type(screen.getByLabelText("Name").nth(1), "!");

		await expect.element(screen.getByText("Bravo!")).toBeVisible();
		expect(reads).toEqual([firstBefore, secondBefore + 1]);
	});

	test("follow an item whose index changes", async () => {
		const screen = await render(() => (
			<SendouForm
				schema={FIELDSET_ARRAY}
				mutation={formMutation<MembersValues>(submitMutation)}
				defaultValues={TWO_MEMBERS}
			>
				<FormField name="members" />
				<ValueCounter path="members[0].name" onRead={() => {}} />
				<ValueCounter path="members[1].name" onRead={() => {}} />
			</SendouForm>
		));

		await screen.getByTestId("members-remove-item-button").first().click();
		await userEvent.type(screen.getByLabelText("Name"), "!");

		await expect.element(screen.getByText('"Bravo!"')).toBeVisible();
		await expect.element(screen.getByLabelText("Name")).toHaveValue("Bravo!");
		await expect.element(screen.getByText('"Alpha"')).not.toBeInTheDocument();
	});
});
