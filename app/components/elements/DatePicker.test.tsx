import { renderToString } from "@solidjs/web";
import { expect, test } from "vitest";
import { SendouDatePicker } from "./DatePicker";

test("server renders its value", () => {
	const html = renderToString(() => (
		<SendouDatePicker
			value={new Date("2027-02-15T10:30:00.000Z")}
			onChange={() => {}}
			timeZone="UTC"
		/>
	));

	expect(html).toContain('value="2027-02-15T10:30"');
});
