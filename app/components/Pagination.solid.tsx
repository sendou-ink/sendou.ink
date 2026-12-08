// twin-of: Pagination.tsx@84b50f219d34
import { createSignal, For, onSettled, Show } from "solid-js";
import { ChevronLeft, ChevronRight } from "~/components/icons/lucide";
import styles from "./Pagination.module.css";

export function Pagination(props: {
	currentPage: number;
	pagesCount: number;
	nextPage: () => void;
	previousPage: () => void;
	setPage: (page: number) => void;
	/** Renders only the current page number with prev/next arrows */
	compact?: boolean;
}) {
	const pages = () => getPageNumbers(props.currentPage, props.pagesCount);
	const [jumpToIndex, setJumpToIndex] = createSignal<number | null>(null);

	return (
		<div class={styles.container}>
			<button
				type="button"
				class={styles.arrow}
				disabled={props.currentPage === 1}
				onClick={() => props.previousPage()}
				aria-label="Previous page"
			>
				<ChevronLeft size={18} />
			</button>
			<Show
				when={!props.compact}
				fallback={
					<span class={[styles.page, styles.pageActive]}>
						{props.currentPage}
					</span>
				}
			>
				<For each={pages()} keyed={false}>
					{(page, index) => (
						<Show
							when={page().value === "..."}
							fallback={
								<PageButton
									page={page().value as number}
									currentPage={props.currentPage}
									desktopOnly={page().desktopOnly}
									setPage={props.setPage}
								/>
							}
						>
							<JumpToEllipsis
								isOpen={jumpToIndex() === index}
								pagesCount={props.pagesCount}
								desktopOnly={page().desktopOnly}
								mobileOnly={page().mobileOnly}
								onOpen={() => setJumpToIndex(index)}
								onClose={() => setJumpToIndex(null)}
								onJump={(jumpPage) => {
									props.setPage(jumpPage);
									setJumpToIndex(null);
								}}
							/>
						</Show>
					)}
				</For>
			</Show>
			<button
				type="button"
				class={styles.arrow}
				disabled={props.currentPage === props.pagesCount}
				onClick={() => props.nextPage()}
				aria-label="Next page"
			>
				<ChevronRight size={18} />
			</button>
		</div>
	);
}

function JumpToEllipsis(props: {
	isOpen: boolean;
	pagesCount: number;
	desktopOnly?: boolean;
	mobileOnly?: boolean;
	onOpen: () => void;
	onClose: () => void;
	onJump: (page: number) => void;
}) {
	const handleSubmit = (
		e: SubmitEvent & { currentTarget: HTMLFormElement },
	) => {
		e.preventDefault();
		const formData = new FormData(e.currentTarget);
		const value = formData.get("page") as string;
		if (!value) {
			props.onClose();
			return;
		}

		const pageNumber = Number(value);
		if (
			Number.isNaN(pageNumber) ||
			pageNumber < 1 ||
			pageNumber > props.pagesCount
		) {
			props.onClose();
			return;
		}

		props.onJump(pageNumber);
	};

	const handleBlur = () => {
		props.onClose();
	};

	return (
		<Show
			when={props.isOpen}
			fallback={
				<button
					type="button"
					class={[
						styles.ellipsis,
						styles.ellipsisButton,
						{
							[styles.desktopOnly]: props.desktopOnly,
							[styles.mobileOnly]: props.mobileOnly,
						},
					]}
					onClick={() => props.onOpen()}
					aria-label="Jump to page"
				>
					...
				</button>
			}
		>
			<form
				onSubmit={handleSubmit}
				class={[
					styles.jumpToForm,
					{
						[styles.desktopOnly]: props.desktopOnly,
						[styles.mobileOnly]: props.mobileOnly,
					},
				]}
			>
				<JumpToInput pagesCount={props.pagesCount} onBlur={handleBlur} />
			</form>
		</Show>
	);
}

function JumpToInput(props: { pagesCount: number; onBlur: () => void }) {
	let input!: HTMLInputElement;

	// React's autoFocus, the attribute isn't rendered for an element mounted on the client
	onSettled(() => {
		input.focus();
	});

	return (
		<input
			ref={input}
			name="page"
			type="text"
			inputmode="numeric"
			pattern="[0-9]*"
			class={styles.jumpToInput}
			onBlur={() => props.onBlur()}
			aria-label={`Jump to page (1-${props.pagesCount})`}
		/>
	);
}

function PageButton(props: {
	page: number;
	currentPage: number;
	desktopOnly?: boolean;
	setPage: (page: number) => void;
}) {
	return (
		<button
			type="button"
			class={[
				styles.page,
				{
					[styles.pageActive]: props.page === props.currentPage,
					[styles.desktopOnly]: props.desktopOnly,
				},
			]}
			onClick={() => props.setPage(props.page)}
			aria-current={props.page === props.currentPage ? "page" : undefined}
		>
			{props.page}
		</button>
	);
}

type PageItem = {
	value: number | "...";
	desktopOnly?: boolean;
	mobileOnly?: boolean;
};

/** @internal */
export function getPageNumbers(
	currentPage: number,
	pagesCount: number,
): PageItem[] {
	if (pagesCount <= 5) {
		return Array.from({ length: pagesCount }, (_, i) => ({ value: i + 1 }));
	}

	const showAllOnDesktop = pagesCount <= 9;

	const { start: mobileStart, end: mobileEnd } = innerPageWindow(
		currentPage,
		pagesCount,
		1,
	);
	const { start: desktopStart, end: desktopEnd } = showAllOnDesktop
		? { start: 2, end: pagesCount - 1 }
		: innerPageWindow(currentPage, pagesCount, 2);

	const isMobileVisible = (page: number) =>
		page >= mobileStart && page <= mobileEnd;
	const isDesktopVisible = (page: number) =>
		page >= desktopStart && page <= desktopEnd;

	const pages: PageItem[] = [];

	pages.push({ value: 1 });

	const needsDesktopEllipsisStart = desktopStart > 2;
	const needsMobileEllipsisStart = mobileStart > 2;

	if (needsDesktopEllipsisStart && needsMobileEllipsisStart) {
		pages.push({ value: "..." });
	} else if (needsMobileEllipsisStart) {
		pages.push({ value: "...", mobileOnly: true });
	} else if (needsDesktopEllipsisStart) {
		pages.push({ value: "...", desktopOnly: true });
	}

	for (let i = 2; i <= pagesCount - 1; i++) {
		if (isDesktopVisible(i)) {
			pages.push({ value: i, desktopOnly: !isMobileVisible(i) });
		}
	}

	const needsDesktopEllipsisEnd = desktopEnd < pagesCount - 1;
	const needsMobileEllipsisEnd = mobileEnd < pagesCount - 1;

	if (needsDesktopEllipsisEnd && needsMobileEllipsisEnd) {
		pages.push({ value: "..." });
	} else if (needsMobileEllipsisEnd) {
		pages.push({ value: "...", mobileOnly: true });
	} else if (needsDesktopEllipsisEnd) {
		pages.push({ value: "...", desktopOnly: true });
	}

	pages.push({ value: pagesCount });

	return pages;
}

/**
 * Inclusive range of inner page numbers (first and last are always shown) around the current
 * page. Nudged inward by one at the very first/last page so the edge shows a bridging number
 * instead of "1 2 … 8", and widened when exactly one page would be hidden: an ellipsis takes the
 * same space, so "1 … 3" is never better than "1 2 3".
 */
function innerPageWindow(
	currentPage: number,
	pagesCount: number,
	radius: number,
): { start: number; end: number } {
	const startNudge = currentPage === pagesCount ? 1 : 0;
	const endNudge = currentPage === 1 ? 1 : 0;

	let start = Math.max(2, currentPage - radius - startNudge);
	let end = Math.min(pagesCount - 1, currentPage + radius + endNudge);

	if (start === 3) start = 2;
	if (end === pagesCount - 2) end = pagesCount - 1;

	return { start, end };
}
