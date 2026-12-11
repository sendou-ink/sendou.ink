import { createRoot, createSignal, flush } from "solid-js";
import { describe, expect, test } from "vitest";
import { createSeededSignal } from "./seeded-signal.solid";

describe("createSeededSignal", () => {
	test("keeps a written value when the seed source changes", () => {
		const [source, setSource] = createSignal(1);
		const { value, setValue, dispose } = createRoot((dispose) => {
			const [value, setValue] = createSeededSignal(() => source());
			return { value, setValue, dispose };
		});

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
		const { value, dispose } = createRoot((dispose) => {
			const [value] = createSeededSignal(() => source());
			return { value, dispose };
		});

		setSource(3);
		flush();

		expect(value()).toBeNull();
		dispose();
	});

	test("a plain derived signal drops the written value", () => {
		const [source, setSource] = createSignal(1);
		const { value, setValue, dispose } = createRoot((dispose) => {
			const [value, setValue] = createSignal(() => source());
			return { value, setValue, dispose };
		});

		setValue(5);
		flush();
		setSource(2);
		flush();

		expect(value()).toBe(2);
		dispose();
	});
});
