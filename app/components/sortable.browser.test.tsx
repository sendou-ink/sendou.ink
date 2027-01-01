import { createOptimistic, createSignal, For, flush } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { useMutation } from "~/hooks/useMutation";
import { render } from "~/utils/test-render";
import { createSortable } from "./sortable";

const ITEM_HEIGHT = 40;
const GAP = 10;
const STEP = ITEM_HEIGHT + GAP;

afterEach(() => {
	window.scrollTo(0, 0);
});

describe("createSortable", () => {
	describe("pointer drag", () => {
		test("reorders on the drop, the DOM order staying put until then", async () => {
			const list = await renderSortable();

			const drag = startDrag("a");
			await drag.moveBy(0, STEP * 2);
			expect(shownIds()).toEqual(["a", "b", "c", "d"]);
			expect(topOf("b")).toBe(list.startTopOf("a"));

			await drag.drop();
			expect(shownIds()).toEqual(["b", "c", "a", "d"]);
			expect(list.onReorder).toHaveBeenCalledExactlyOnceWith(
				["b", "c", "a", "d"],
				"a",
				"c",
			);
		});

		test("leaves no transforms behind", async () => {
			await renderSortable();

			const drag = startDrag("a");
			await drag.moveBy(0, STEP);
			await drag.drop();

			for (const id of shownIds()) {
				expect(getComputedStyle(item(id)).transform).toBe("none");
			}
		});

		test("the drop is shown in place while a save it starts is in flight", async () => {
			const { promise: saved, resolve: finishSaving } =
				Promise.withResolvers<void>();
			const list = await renderSortable({ save: () => saved });

			const drag = startDrag("a");
			await drag.moveBy(0, STEP);
			await drag.drop();

			expect(shownIds()).toEqual(["b", "a", "c", "d"]);
			expect(item("a").dataset.dragging).toBe("false");
			expect(topOf("b")).toBe(list.startTopOf("a"));
			expect(topOf("a")).toBe(list.startTopOf("b"));
			finishSaving();
		});

		test("makes room by the dragged item's height when heights differ", async () => {
			const list = await renderSortable({ heights: { a: 100 } });

			const drag = startDrag("a");
			await drag.moveBy(0, 80);
			await transitionEnd();

			expect(topOf("b")).toBe(list.startTopOf("b") - 100 - GAP);
			await drag.drop();
		});

		test("escape restores the order", async () => {
			const list = await renderSortable();

			const drag = startDrag("a");
			await drag.moveBy(0, STEP * 2);
			await userEvent.keyboard("{Escape}");
			await drag.drop();

			expect(list.onReorder).not.toHaveBeenCalled();
		});

		test("a press without a move picks nothing up", async () => {
			await renderSortable();

			startDrag("a");
			await nextFrame();

			expect(item("a").dataset.dragging).toBe("false");
		});

		test("does nothing when disabled", async () => {
			const list = await renderSortable({ disabled: true });

			const drag = startDrag("a");
			await drag.moveBy(0, STEP);
			await drag.drop();

			expect(list.onReorder).not.toHaveBeenCalled();
		});

		test("takes any place of a grid", async () => {
			await renderSortable({ layout: "grid" });

			const drag = startDrag("a");
			await drag.moveBy(STEP, STEP);
			await drag.drop();

			expect(shownIds()).toEqual(["b", "c", "d", "a"]);
		});
	});

	describe("auto scroll", () => {
		test("scrolls the dialog the list is in and not the page behind it", async () => {
			await renderSortable({ container: "dialog" });
			const dialog = document.querySelector<HTMLElement>("[data-container]")!;
			const maxScrollTop = dialog.scrollHeight - dialog.clientHeight;

			const drag = startDrag("a");
			await drag.moveTo(dialog.getBoundingClientRect().bottom - 2);
			await expect.poll(() => dialog.scrollTop).toBe(maxScrollTop);
			await nextFrame();
			await nextFrame();
			expect(dialog.scrollTop).toBe(maxScrollTop);
			await drag.drop();

			expect(window.scrollY).toBe(0);
			expect(shownIds()).toEqual(["b", "c", "d", "a"]);
		});

		test("scrolls the page, the dragged item staying under the pointer", async () => {
			await renderSortable();

			const drag = startDrag("a");
			await drag.moveTo(window.innerHeight - 2);
			await expect.poll(() => window.scrollY).toBeGreaterThan(STEP);
			const { top, height } = item("a").getBoundingClientRect();

			expect(top + height / 2).toBeCloseTo(window.innerHeight - 2, -1);
			await drag.drop();
		});
	});

	describe("keyboard drag", () => {
		test("space picks up, the arrow keys move and space drops, focus staying on the handle", async () => {
			const list = await renderSortable();

			handle("a").focus();
			await userEvent.keyboard(" {ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}");
			expect(list.onReorder).not.toHaveBeenCalled();
			await userEvent.keyboard(" ");

			expect(shownIds()).toEqual(["b", "c", "a", "d"]);
			await expect.poll(() => document.activeElement).toBe(handle("a"));
		});

		test("escape restores the order without reaching the page", async () => {
			const list = await renderSortable();
			const onKeyDown = vi.fn();
			document.addEventListener("keydown", onKeyDown);

			handle("a").focus();
			await userEvent.keyboard(" {ArrowDown}");
			onKeyDown.mockClear();
			await userEvent.keyboard("{Escape}");
			document.removeEventListener("keydown", onKeyDown);

			expect(list.onReorder).not.toHaveBeenCalled();
			expect(onKeyDown).not.toHaveBeenCalled();
			expect(item("a").dataset.dragging).toBe("false");
		});

		test("moving focus elsewhere drops the item and keeps the focus there", async () => {
			await renderSortable();

			handle("a").focus();
			await userEvent.keyboard(" {ArrowDown}");
			handle("d").focus();
			await nextFrame();
			await nextFrame();

			expect(shownIds()).toEqual(["b", "a", "c", "d"]);
			expect(document.activeElement).toBe(handle("d"));
		});

		test("moves between the lines of a grid", async () => {
			await renderSortable({ layout: "grid" });

			handle("a").focus();
			await userEvent.keyboard(" {ArrowDown}{ArrowRight} ");

			expect(shownIds()).toEqual(["b", "c", "d", "a"]);
		});

		test("scrolls to the place the item is moved to", async () => {
			await renderSortable({ container: "dialog" });
			const dialog = document.querySelector<HTMLElement>("[data-container]")!;

			handle("a").focus();
			await userEvent.keyboard(" {ArrowDown}{ArrowDown}{ArrowDown}");

			expect(dialog.scrollTop).toBeGreaterThan(STEP);
			await userEvent.keyboard(" ");
		});
	});

	describe("overlay", () => {
		test("follows the pointer and stays until it has landed in the item's new place", async () => {
			const list = await renderSortable({ withOverlay: true });

			const drag = startDrag("a");
			await drag.moveBy(15, STEP);
			expect(overlay()?.getBoundingClientRect().top).toBe(
				list.startTopOf("a") + STEP,
			);

			await drag.drop();
			expect(overlay()).not.toBeNull();
			await expect.poll(overlay).toBeNull();
			expect(shownIds()).toEqual(["b", "a", "c", "d"]);
		});

		test("another drag can start while it lands", async () => {
			await renderSortable({ withOverlay: true });

			const first = startDrag("a");
			await first.moveBy(0, STEP);
			await first.drop();
			const second = startDrag("d");
			await second.moveBy(0, -STEP);

			expect(overlay()?.textContent).toBe("d");
			await second.drop();
			expect(shownIds()).toEqual(["b", "a", "d", "c"]);
		});
	});
});

async function renderSortable(
	options: {
		layout?: "list" | "grid";
		withOverlay?: boolean;
		disabled?: boolean;
		heights?: Record<string, number>;
		container?: "dialog";
		/** Called by a mutation on the drop, the new order shown optimistically. */
		save?: () => Promise<void>;
	} = {},
) {
	const onReorder = vi.fn();

	function Harness() {
		const [savedIds, setIds] = createSignal(["a", "b", "c", "d"]);
		const [submittedIds, setSubmittedIds] = createOptimistic<string[] | null>(
			null,
		);
		const ids = () => submittedIds() ?? savedIds();
		const save = useMutation(async (newIds: string[]) => {
			setSubmittedIds(newIds);
			await options.save?.();
		});
		const sortable = createSortable({
			ids,
			onReorder: (newIds, activeId, overId) => {
				onReorder(newIds, activeId, overId);
				if (options.save) {
					void save(newIds);
				} else {
					setIds(newIds);
				}
			},
			layout: options.layout,
			withOverlay: options.withOverlay,
			disabled: () => options.disabled ?? false,
		});

		return (
			<div style={{ height: "4000px" }}>
				<div
					data-container
					style={
						options.container === "dialog"
							? {
									position: "fixed",
									top: "0px",
									height: "100px",
									"overflow-y": "auto",
								}
							: {}
					}
				>
					<div
						style={{
							display: "grid",
							gap: `${GAP}px`,
							"grid-template-columns":
								options.layout === "grid"
									? `${ITEM_HEIGHT}px ${ITEM_HEIGHT}px`
									: "200px",
						}}
					>
						<For each={ids()}>
							{(id) => (
								<div
									ref={(element) => sortable.itemRef(element, id)}
									data-item={id}
									data-dragging={sortable.isDragging(id) ? "true" : "false"}
									style={{
										height: `${options.heights?.[id] ?? ITEM_HEIGHT}px`,
										...sortable.itemStyle(id),
									}}
								>
									<button
										type="button"
										style={{ width: "100%", height: "100%", padding: "0px" }}
										{...sortable.attributes(id)}
										{...sortable.handleProps(id)}
									>
										{id}
									</button>
								</div>
							)}
						</For>
					</div>
				</div>
				{sortable.overlayId() ? (
					<div data-overlay style={sortable.overlayStyle()}>
						{sortable.overlayId()}
					</div>
				) : null}
				<sortable.Accessibility />
			</div>
		);
	}

	await render(() => <Harness />);
	const startTops = Object.fromEntries(shownIds().map((id) => [id, topOf(id)]));

	return { onReorder, startTopOf: (id: string) => startTops[id] };
}

function startDrag(id: string) {
	const target = handle(id);
	const box = target.getBoundingClientRect();
	const position = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const dispatch = (type: string) => {
		target.dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				cancelable: true,
				clientX: position.x,
				clientY: position.y,
				button: 0,
				isPrimary: true,
				pointerId: 1,
			}),
		);
		flush();
	};
	dispatch("pointerdown");

	const moveBy = async (dx: number, dy: number) => {
		const steps = 5;
		for (let step = 0; step < steps; step++) {
			position.x += dx / steps;
			position.y += dy / steps;
			dispatch("pointermove");
		}
		await transitionEnd();
	};

	return {
		moveBy,
		moveTo: (y: number) => moveBy(0, y - position.y),
		drop: async () => {
			dispatch("pointerup");
			await nextFrame();
		},
	};
}

function handle(id: string) {
	return item(id).querySelector("button")!;
}

function item(id: string) {
	return document.querySelector<HTMLElement>(`[data-item="${id}"]`)!;
}

function overlay() {
	return document.querySelector("[data-overlay]");
}

function topOf(id: string) {
	return item(id).getBoundingClientRect().top;
}

function shownIds() {
	return [...document.querySelectorAll<HTMLElement>("[data-item]")].map(
		(element) => element.dataset.item!,
	);
}

async function transitionEnd() {
	await nextFrame();
	await Promise.all(
		document
			.getAnimations()
			.map((animation) => animation.finished.catch(() => {})),
	);
}

function nextFrame() {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}
