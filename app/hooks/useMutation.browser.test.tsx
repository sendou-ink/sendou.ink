import { createSignal, flush } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { SendouToastRegion } from "~/components/elements/Toast";
import { JUST_UPDATED_TOAST, takeFlashToast } from "~/utils/server-toast";
import { render } from "~/utils/test-render";
import { pendingMutations, useKeyedMutation, useMutation } from "./useMutation";

function deferred<T = void>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});

	return { promise, resolve };
}

describe("useMutation", () => {
	test("finishes while another mutation is still in flight", async () => {
		const quick = deferred<string>();
		const slow = deferred<string>();

		const screen = await render(() => {
			const [result, setResult] = createSignal("none");
			const runQuick = useMutation(() => quick.promise, {
				onResult: setResult,
			});
			const runSlow = useMutation(() => slow.promise);

			return (
				<>
					<button type="button" onClick={() => runQuick()}>
						Quick
					</button>
					<button type="button" onClick={() => runSlow()}>
						Slow
					</button>
					<div data-testid="quick">{String(runQuick.pending())}</div>
					<div data-testid="slow">{String(runSlow.pending())}</div>
					<div data-testid="result">{result()}</div>
				</>
			);
		});

		await screen.getByRole("button", { name: "Slow" }).click();
		await screen.getByRole("button", { name: "Quick" }).click();
		flush();
		await expect.element(screen.getByTestId("quick")).toHaveTextContent("true");
		await vi.waitFor(() => expect(pendingMutations()).toBe(2));

		quick.resolve("done");

		await expect
			.element(screen.getByTestId("quick"))
			.toHaveTextContent("false");
		await expect
			.element(screen.getByTestId("result"))
			.toHaveTextContent("done");
		await expect.element(screen.getByTestId("slow")).toHaveTextContent("true");

		slow.resolve("done");

		await expect.element(screen.getByTestId("slow")).toHaveTextContent("false");
		await vi.waitFor(() => expect(pendingMutations()).toBe(0));
	});

	test("resolves a failed call to undefined, leaving no mutation pending", async () => {
		const onResult = vi.fn();
		let answer: Promise<unknown> | undefined;

		const screen = await render(() => {
			const fail = useMutation(() => Promise.reject(new Error("offline")), {
				onResult,
			});

			return (
				<button
					type="button"
					onClick={() => {
						answer = fail();
					}}
				>
					Fail
				</button>
			);
		});

		await screen.getByRole("button", { name: "Fail" }).click();

		expect(await answer).toBeUndefined();
		expect(onResult).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(pendingMutations()).toBe(0));
	});

	test("tells of an update when the server's build doesn't have the mutation, also after the reload", async () => {
		const unknownFunction = Object.assign(new Error("Unknown function"), {
			status: 404,
			unknownFunction: true,
		});

		const screen = await render(() => {
			const save = useMutation(() => Promise.reject(unknownFunction));

			return (
				<>
					<SendouToastRegion />
					<button type="button" onClick={() => save()}>
						Save
					</button>
				</>
			);
		});

		await screen.getByRole("button", { name: "Save" }).click();

		await expect
			.element(screen.getByText(JUST_UPDATED_TOAST.message))
			.toBeVisible();
		expect(takeFlashToast()).toEqual(JUST_UPDATED_TOAST);
	});
});

describe("useKeyedMutation", () => {
	test("shows only the rows still in flight as pending", async () => {
		const calls = { 1: deferred(), 2: deferred() };

		const screen = await render(() => {
			const remove = useKeyedMutation((id: 1 | 2) => calls[id].promise);

			return (
				<>
					<button type="button" onClick={() => remove(1, 1)}>
						Remove 1
					</button>
					<button type="button" onClick={() => remove(2, 2)}>
						Remove 2
					</button>
					<div data-testid="row-1">{String(remove.isPendingFor(1))}</div>
					<div data-testid="row-2">{String(remove.isPendingFor(2))}</div>
				</>
			);
		});

		await screen.getByRole("button", { name: "Remove 1" }).click();
		await expect.element(screen.getByTestId("row-1")).toHaveTextContent("true");
		await expect
			.element(screen.getByTestId("row-2"))
			.toHaveTextContent("false");

		await screen.getByRole("button", { name: "Remove 2" }).click();
		await expect.element(screen.getByTestId("row-2")).toHaveTextContent("true");

		calls[1].resolve();

		await expect
			.element(screen.getByTestId("row-1"))
			.toHaveTextContent("false");
		await expect.element(screen.getByTestId("row-2")).toHaveTextContent("true");

		calls[2].resolve();

		await expect
			.element(screen.getByTestId("row-2"))
			.toHaveTextContent("false");
	});
});
