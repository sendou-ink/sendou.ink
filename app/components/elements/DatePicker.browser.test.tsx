import { createSignal, flush } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render";
import { SendouDatePicker, SendouDateTimePicker } from "./DatePicker";

const FEBRUARY_15 = Temporal.PlainDate.from("2024-02-15");

describe("SendouDatePicker", () => {
	test.each(["2024-02-15", "0099-01-15"])("parses %s", async (input) => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDatePicker aria-label="When" value={null} onChange={onChange} />
		));

		await screen.getByLabelText("When").fill(input);

		expect(onChange).toHaveBeenLastCalledWith(Temporal.PlainDate.from(input), {
			isBadInput: false,
		});
	});

	test("a year of five digits is a bad input", async () => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDatePicker aria-label="When" value={null} onChange={onChange} />
		));

		await screen.getByLabelText("When").fill("20240-02-15");

		expect(onChange).toHaveBeenLastCalledWith(null, { isBadInput: true });
	});

	test("clearing the input reports null", async () => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDatePicker
				aria-label="When"
				value={FEBRUARY_15}
				onChange={onChange}
			/>
		));

		await screen.getByLabelText("When").fill("");

		expect(onChange).toHaveBeenLastCalledWith(null, { isBadInput: false });
	});

	test.each(["invalid", "disabled"] as const)(
		"keeps its value when it becomes %s and back",
		async (attribute) => {
			const { input, setAttribute } = await renderWithAttributes();

			setAttribute(attribute);
			expect(input.value).toBe("2024-02-15");

			setAttribute(null);
			await userEvent.fill(input, "2024-03-01");
			setAttribute(attribute);
			expect(input.value).toBe("2024-03-01");
		},
	);

	test("keeps a partially cleared date when an attribute changes", async () => {
		const { input, setAttribute, onChange } = await renderWithAttributes();

		await userEvent.click(input);
		await userEvent.keyboard("{Backspace}");
		expect(onChange).toHaveBeenLastCalledWith(null, { isBadInput: true });

		setAttribute("invalid");

		expect(input.validity.badInput).toBe(true);
	});

	test("follows a value set by the parent", async () => {
		const { input, setValue } = await renderWithAttributes();
		await userEvent.fill(input, "2024-03-01");

		setValue(Temporal.PlainDate.from("2025-06-01"));
		expect(input.value).toBe("2025-06-01");

		setValue(null);
		expect(input.value).toBe("");
	});
});

describe("SendouDateTimePicker", () => {
	test("shows and reports the date and time to the minute", async () => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDateTimePicker
				aria-label="When"
				value={Temporal.PlainDateTime.from("2026-03-29T03:30:45.123")}
				onChange={onChange}
			/>
		));

		await expect
			.element(screen.getByLabelText("When"))
			.toHaveValue("2026-03-29T03:30");

		await screen.getByLabelText("When").fill("2026-03-29T02:15");

		expect(onChange).toHaveBeenLastCalledWith(
			Temporal.PlainDateTime.from("2026-03-29T02:15"),
			{ isBadInput: false },
		);
	});
});

async function renderWithAttributes() {
	const onChange = vi.fn();
	const [value, setValue] = createSignal<Temporal.PlainDate | null>(
		FEBRUARY_15,
	);
	const [attribute, setAttribute] = createSignal<"invalid" | "disabled" | null>(
		null,
	);
	const screen = await render(() => (
		<SendouDatePicker
			aria-label="When"
			value={value()}
			onChange={(newValue, meta) => {
				setValue(newValue);
				onChange(newValue, meta);
			}}
			aria-invalid={attribute() === "invalid" ? "true" : undefined}
			disabled={attribute() === "disabled"}
		/>
	));

	return {
		input: screen.getByLabelText("When").element() as HTMLInputElement,
		onChange,
		setValue: (newValue: Temporal.PlainDate | null) => {
			setValue(newValue);
			flush();
		},
		setAttribute: (newAttribute: "invalid" | "disabled" | null) => {
			setAttribute(newAttribute);
			flush();
		},
	};
}
