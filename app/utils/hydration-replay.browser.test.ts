import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { adoptInputBeforeHydration } from "./hydration-replay";

type RecordedEvent = [element: Element, event: Event, origin: EventTarget];

const page = globalThis as { _$HY?: { events: RecordedEvent[] } };
const originalHydration = page._$HY;

let container: HTMLDivElement;
let changes: string[];

beforeEach(() => {
	changes = [];
	page._$HY = { events: [] };
	container = document.body.appendChild(document.createElement("div"));
	container.innerHTML = `
		<select name="subject">
			<option value="he" selected>He</option>
			<option value="they">They</option>
		</select>
		<select name="object">
			<option value="him" selected>Him</option>
			<option value="them">Them</option>
		</select>
		<label><input type="checkbox" name="open" value="open">Open</label>
		<label><input type="checkbox" name="kept" value="kept" checked>Kept</label>
		<label><input type="radio" name="mode" value="sz" checked>SZ</label>
		<label><input type="radio" name="mode" value="tc">TC</label>
		<label><input type="radio" name="mode" value="rm">RM</label>
	`;
	for (const type of ["click", "input"]) {
		container.addEventListener(type, (event) => {
			const target = event.target as Element;
			page._$HY?.events.push([target, event, target]);
		});
	}
	container.addEventListener("change", (event) => {
		if (event.isTrusted) return;

		const { name, value } = event.target as HTMLInputElement;
		changes.push(`${name}=${value}`);
	});
});

afterEach(() => {
	container.remove();
	page._$HY = originalHydration;
});

describe("adoptInputBeforeHydration", () => {
	test.each<{ why: string; act: () => void; expected: string[] }>([
		{
			why: "a picked option",
			act: () => pick("subject", "they"),
			expected: ["subject=they"],
		},
		{
			why: "an option put back",
			act: () => {
				pick("subject", "they");
				pick("subject", "he");
			},
			expected: [],
		},
		{
			why: "a ticked and an unticked checkbox",
			act: () => {
				press("open");
				press("kept");
			},
			expected: ["open=open", "kept=kept"],
		},
		{
			why: "a checkbox ticked and unticked again",
			act: () => {
				press("open");
				press("open");
			},
			expected: [],
		},
		{
			why: "the last radio picked",
			act: () => {
				press("tc");
				press("rm");
			},
			expected: ["mode=rm"],
		},
		{
			why: "the rendered radio picked back",
			act: () => {
				press("tc");
				press("sz");
			},
			expected: [],
		},
		{
			why: "controls the browser restored",
			act: () => {
				select("object").value = "them";
				input("open").checked = true;
				input("rm").checked = true;
			},
			expected: [],
		},
	])(
		"announces only what the user changed: $why",
		async ({ act, expected }) => {
			act();
			await hydrate();

			expect(changes).toEqual(expected);
		},
	);

	test("a handler moving the other controls of its field back does not lose what was picked in them", async () => {
		const seen: string[] = [];
		select("subject").addEventListener("change", () => {
			select("object").value = "him";
		});
		select("object").addEventListener("change", () => {
			seen.push(select("object").value);
		});
		pick("subject", "they");
		pick("object", "them");

		await hydrate();

		expect(changes).toEqual(["subject=they", "object=them"]);
		expect(seen).toEqual(["them"]);
	});
});

/** Outside of a hydration its end is the next microtask. */
async function hydrate() {
	adoptInputBeforeHydration();
	await Promise.resolve();
}

function pick(name: string, value: string) {
	select(name).value = value;
	select(name).dispatchEvent(new Event("input", { bubbles: true }));
}

function press(value: string) {
	input(value).click();
}

function select(name: string) {
	return container.querySelector<HTMLSelectElement>(`select[name=${name}]`)!;
}

function input(value: string) {
	return container.querySelector<HTMLInputElement>(`input[value=${value}]`)!;
}
