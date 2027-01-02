import { renderToString } from "@solidjs/web";
import { expect, test } from "vitest";
import { SendouDateTimePicker } from "./DatePicker";

test("server renders its value", () => {
	const html = renderToString(() => (
		<SendouDateTimePicker
			value={Temporal.PlainDateTime.from("2027-02-15T10:30:45")}
			onChange={() => {}}
		/>
	));

	expect(html).toContain('value="2027-02-15T10:30"');
});
