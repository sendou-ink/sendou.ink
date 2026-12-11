import { createRoot, createSignal, flush, type Signal } from "solid-js";
import { describe, expect, test } from "vitest";
import { createSeededSignal } from "./seeded-signal.solid";

describe("createSeededSignal", () => {
	test("keeps a written value when the seed source changes", () => {
		const [source, setSource] = createSignal(1);
		const { signal, dispose } = inRoot(() =>
			createSeededSignal(() => source()),
		);
		const [value, setValue] = signal;

		expect(value()).toBe(1);

		setValue(5);
		flush();
		setSource(2);
		flush();

		expect(value()).toBe(5);
		dispose();
	});

	test("seeds nullable values once", () => {
		const [source, setSource] = createSignal<number | null>(null);
		const { signal, dispose } = inRoot(() =>
			createSeededSignal(() => source()),
		);

		setSource(3);
		flush();

		expect(signal[0]()).toBeNull();
		dispose();
	});

	test("a plain derived signal drops the written value", () => {
		const [source, setSource] = createSignal(1);
		const { signal, dispose } = inRoot(() => createSignal(() => source()));
		const [value, setValue] = signal;

		setValue(5);
		flush();
		setSource(2);
		flush();

		expect(value()).toBe(2);
		dispose();
	});
});

function inRoot<T>(make: () => Signal<T>) {
	return createRoot((dispose) => ({ signal: make(), dispose }));
}
