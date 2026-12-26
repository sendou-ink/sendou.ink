import { createSignal, flush } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "~/utils/test-render";
import { SendouDatePicker } from "./DatePicker";

describe("SendouDatePicker", () => {
	test.each([
		{
			why: "date only, read as local time",
			granularity: "day",
			input: "2024-02-15",
			expected: new Date(2024, 1, 15),
		},
		{
			why: "date and time",
			granularity: "minute",
			input: "2024-02-15T10:30",
			expected: new Date(2024, 1, 15, 10, 30),
		},
		{
			why: "a year below 100 is not read as 19xx",
			granularity: "day",
			input: "0099-01-15",
			expected: new Date("0099-01-15T00:00:00"),
		},
	] as const)("parses $why", async ({ granularity, input, expected }) => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDatePicker
				aria-label="When"
				granularity={granularity}
				value={null}
				onChange={onChange}
			/>
		));

		await screen.getByLabelText("When").fill(input);

		expect(onChange).toHaveBeenLastCalledWith(expected, { isBadInput: false });
	});

	test("clearing the input reports null", async () => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDatePicker
				aria-label="When"
				granularity="day"
				value={new Date(2024, 1, 15)}
				onChange={onChange}
			/>
		));

		await screen.getByLabelText("When").fill("");

		expect(onChange).toHaveBeenLastCalledWith(null, { isBadInput: false });
	});

	test("reads and writes the value in the given zone", async () => {
		const onChange = vi.fn();
		const screen = await render(() => (
			<SendouDatePicker
				aria-label="When"
				value={new Date("2026-03-29T03:30:00.000Z")}
				onChange={onChange}
				timeZone="UTC"
			/>
		));

		await expect
			.element(screen.getByLabelText("When"))
			.toHaveValue("2026-03-29T03:30");

		await screen.getByLabelText("When").fill("2026-03-29T02:15");

		expect(onChange).toHaveBeenLastCalledWith(
			new Date("2026-03-29T02:15:00.000Z"),
			{ isBadInput: false },
		);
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

		setValue(new Date(2025, 5, 1));
		expect(input.value).toBe("2025-06-01");

		setValue(null);
		expect(input.value).toBe("");
	});
});

async function renderWithAttributes() {
	const onChange = vi.fn();
	const [value, setValue] = createSignal<Date | null>(new Date(2024, 1, 15));
	const [attribute, setAttribute] = createSignal<"invalid" | "disabled" | null>(
		null,
	);
	const screen = await render(() => (
		<SendouDatePicker
			aria-label="When"
			granularity="day"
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
		setValue: (newValue: Date | null) => {
			setValue(newValue);
			flush();
		},
		setAttribute: (newAttribute: "invalid" | "disabled" | null) => {
			setAttribute(newAttribute);
			flush();
		},
	};
}
