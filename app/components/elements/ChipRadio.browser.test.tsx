import { createSignal, For } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import { SendouChipRadio, SendouChipRadioGroup } from "./ChipRadio";
import { SendouRadio, SendouRadioGroup } from "./Radio";

const VALUES = ["a", "b", "c"];

interface ChoiceProps {
	value: string;
	onChange: (value: string) => void;
}

function ChipChoice(props: ChoiceProps) {
	return (
		<SendouChipRadioGroup aria-label="Choice">
			<For each={VALUES}>
				{(value) => (
					<SendouChipRadio
						name="choice"
						value={value}
						checked={props.value === value}
						onChange={props.onChange}
					>
						{value}
					</SendouChipRadio>
				)}
			</For>
		</SendouChipRadioGroup>
	);
}

function RadioChoice(props: ChoiceProps) {
	return (
		<SendouRadioGroup
			aria-label="Choice"
			value={props.value}
			onChange={props.onChange}
		>
			<For each={VALUES}>
				{(value) => <SendouRadio value={value}>{value}</SendouRadio>}
			</For>
		</SendouRadioGroup>
	);
}

describe.each([
	{ component: "SendouChipRadio", Choice: ChipChoice },
	{ component: "SendouRadio", Choice: RadioChoice },
])("$component", ({ Choice }) => {
	test("goes back to the previous choice when the parent refuses the new one", async () => {
		const onChange = vi.fn();
		const screen = await render(() => <Choice value="a" onChange={onChange} />);

		await screen.getByText("b").click();

		await expect
			.element(screen.getByRole("radio", { name: "a" }))
			.toBeChecked();
		await expect
			.element(screen.getByRole("radio", { name: "b" }))
			.not.toBeChecked();

		await screen.getByText("b").click();

		expect(onChange.mock.calls).toEqual([["b"], ["b"]]);
	});

	test("shows the choice the parent takes", async () => {
		const [value, setValue] = createSignal("a");
		const screen = await render(() => (
			<Choice value={value()} onChange={setValue} />
		));

		await screen.getByText("b").click();
		await screen.getByText("c").click();

		await expect
			.element(screen.getByRole("radio", { name: "c" }))
			.toBeChecked();
		await expect
			.element(screen.getByRole("radio", { name: "a" }))
			.not.toBeChecked();
		expect(value()).toBe("c");
	});
});
