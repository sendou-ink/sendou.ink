import type { JSX } from "@solidjs/web";
import {
	createEffect,
	createSignal,
	For,
	Match,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouModal } from "~/components/elements/Dialog";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	ChevronLeft,
	ChevronRight,
	ImageOff,
	SquarePen,
	Trash,
	Unlink,
} from "~/components/icons/lucide";
import { Pagination } from "~/components/Pagination";
import { artPage, newArtPage, userArtPage } from "~/features/art/art-urls";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useHydrated } from "~/hooks/useHydrated";
import { useMutation } from "~/hooks/useMutation";
import { usePagination } from "~/hooks/usePagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useSearchParam } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { smallImageFileName, userPage } from "~/utils/urls";
import { ResponsiveMasonry } from "../../../modules/responsive-masonry/components/ResponsiveMasonry";
import * as mutations from "../api/art-mutations";
import { ART_PER_PAGE } from "../art-constants";
import { artGridSearchParams } from "../art-search-params";
import type { ListedArt } from "../art-types";
import * as ArtListing from "../core/ArtListing";
import styles from "./ArtGrid.module.css";

const preloadedImageUrls = new Set<string>();

const SWIPE_MIN_DISTANCE_PX = 50;

type PaginationProps = Parameters<typeof Pagination>[0];

/** The art grid of a whole list, paginated on the client. A shared `?big=` link opens the page holding that art. */
export function ArtGrid(props: {
	arts: ListedArt[];
	enablePreview?: boolean;
	showUploadDate?: boolean;
}) {
	const [bigArtId, setBigArtId] = useSearchParam(artGridSearchParams, "big");
	const pagination = usePagination({
		items: () => props.arts,
		pageSize: () => ART_PER_PAGE,
		// read once, when the pagination starts
		get initialPage() {
			return ArtListing.pageOf(props.arts, bigArtId());
		},
	});
	const isHydrated = useHydrated();

	const enablePreview = () => props.enablePreview ?? false;
	const bigArt = () => props.arts.find((art) => art.id === bigArtId());

	return (
		<Show when={isHydrated()}>
			<Show when={bigArt()}>
				{(art) => (
					<BigImageDialog close={() => setBigArtId(null)} art={art()} />
				)}
			</Show>
			<ArtGridPage
				arts={pagination.itemsToDisplay()}
				enablePreview={enablePreview()}
				showUploadDate={props.showUploadDate}
				onArtClick={enablePreview() ? setBigArtId : undefined}
				pagination={
					pagination.everythingVisible()
						? null
						: {
								currentPage: pagination.currentPage(),
								pagesCount: pagination.pagesCount(),
								nextPage: pagination.nextPage,
								previousPage: pagination.previousPage,
								setPage: pagination.setPage,
							}
				}
			/>
		</Show>
	);
}

/** One page of art, already sliced (by the loader, say), with `pagination` leading to the other pages. */
export function ArtGridPage(props: {
	arts: ListedArt[];
	/** `null` when there are no other pages */
	pagination: PaginationProps | null;
	enablePreview?: boolean;
	showUploadDate?: boolean;
	onArtClick?: (artId: number) => void;
}) {
	const isHydrated = useHydrated();
	// here as the previews of deleted or unlinked art unmount once the call lands
	const deleteArt = useMutation(mutations.deleteArt);
	const unlinkArt = useMutation(mutations.unlinkArt);

	return (
		<Show when={isHydrated()}>
			<ResponsiveMasonry>
				<For each={props.arts} keyed={(art) => art.id}>
					{(art) => (
						<ImagePreview
							art={art()}
							enablePreview={props.enablePreview}
							showUploadDate={props.showUploadDate}
							onDelete={() => void deleteArt(art().id)}
							onUnlink={() => void unlinkArt(art().id)}
							onClick={
								props.onArtClick
									? () => props.onArtClick?.(art().id)
									: undefined
							}
						/>
					)}
				</For>
			</ResponsiveMasonry>
			<Show when={props.pagination}>
				{(pagination) => (
					<div class="mt-6">
						<Pagination {...pagination()} />
					</div>
				)}
			</Show>
		</Show>
	);
}

export function BigImageDialog(props: {
	close: () => void;
	art: Pick<
		ListedArt,
		"url" | "createdAt" | "description" | "tags" | "linkedUsers"
	>;
	/** Moving between the images of a set, with the arrow keys, buttons or by swiping */
	navigation?: {
		index: number;
		count: number;
		onChange: (index: number) => void;
	};
}) {
	let dialog: HTMLDialogElement | undefined;
	let swipeStart: { x: number; y: number } | null = null;
	let wasSwipe = false;
	const [infoVisible, setInfoVisible] = createSignal(true);
	const { formatter } = useDateTimeFormat({
		year: "numeric",
		month: "numeric",
		day: "numeric",
	});

	const dateText = () =>
		formatter().format(databaseTimestampToDate(props.art.createdAt));

	const goTo = (offset: -1 | 1) => {
		const navigation = props.navigation;
		if (!navigation) return;

		const index = navigation.index + offset;
		if (index < 0 || index >= navigation.count) return;

		navigation.onChange(index);
	};
	const hasNavigation = () => Boolean(props.navigation);

	createEffect(hasNavigation, (isNavigable) => {
		if (!isNavigable) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "ArrowLeft") goTo(-1);
			if (event.key === "ArrowRight") goTo(1);
		};
		window.addEventListener("keydown", onKeyDown);

		return () => window.removeEventListener("keydown", onKeyDown);
	});

	const handleClick = (event: MouseEvent) => {
		if (wasSwipe) {
			wasSwipe = false;
			return;
		}

		const target = event.target as HTMLElement;
		if (target.closest("a, button")) return;
		if (target.closest("figure") && !deviceCanHover()) {
			setInfoVisible((visible) => !visible);
			return;
		}
		dialog?.close();
	};

	const handlePointerDown = (event: PointerEvent) => {
		if (!props.navigation) return;

		wasSwipe = false;
		swipeStart = { x: event.clientX, y: event.clientY };
	};

	const handlePointerUp = (event: PointerEvent) => {
		if (!props.navigation) return;

		const start = swipeStart;
		swipeStart = null;
		if (!start) return;

		const deltaX = event.clientX - start.x;
		const deltaY = event.clientY - start.y;
		if (
			Math.abs(deltaX) < SWIPE_MIN_DISTANCE_PX ||
			Math.abs(deltaX) < Math.abs(deltaY)
		) {
			return;
		}

		wasSwipe = true;
		goTo(deltaX < 0 ? 1 : -1);
	};

	return (
		<SendouModal
			ref={(element) => {
				dialog = element;
			}}
			class={styles.lightbox}
			blurredBackdrop
			onClose={() => props.close()}
			aria-label={props.art.description || dateText()}
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: click-anywhere to close, Escape is handled by the dialog */}
			<div
				class={[
					styles.lightboxBody,
					{ [styles.lightboxBodySwipeable]: hasNavigation() },
				]}
				onClick={handleClick}
				onPointerDown={handlePointerDown}
				onPointerUp={handlePointerUp}
			>
				<For each={[props.art]} keyed={(art) => art.url}>
					{(art) => (
						<LightboxFigure
							art={art()}
							dateText={dateText()}
							infoVisible={infoVisible()}
						/>
					)}
				</For>
				<Show
					when={
						props.navigation && props.navigation.count > 1
							? props.navigation
							: undefined
					}
				>
					{(navigation) => (
						<>
							<span class={styles.lightboxCounter}>
								{navigation().index + 1} / {navigation().count}
							</span>
							{navigation().index > 0 ? (
								<button
									type="button"
									class={[styles.lightboxNav, styles.lightboxNavPrevious]}
									onClick={() => goTo(-1)}
									aria-label="Previous image"
								>
									<ChevronLeft />
								</button>
							) : null}
							{navigation().index < navigation().count - 1 ? (
								<button
									type="button"
									class={[styles.lightboxNav, styles.lightboxNavNext]}
									onClick={() => goTo(1)}
									aria-label="Next image"
								>
									<ChevronRight />
								</button>
							) : null}
						</>
					)}
				</Show>
			</div>
		</SendouModal>
	);
}

function LightboxFigure(props: {
	art: Pick<ListedArt, "url" | "description" | "tags" | "linkedUsers">;
	dateText: string;
	infoVisible: boolean;
}) {
	const [imageSettled, imageRef] = useImageSettled();
	const [aspectRatio, placeholderRef] = useImageAspectRatio();
	const { t } = useTranslation(["art"]);

	const imageFailed = () => aspectRatio() === "FAILED";
	const figureStyle = (): JSX.CSSProperties | undefined => {
		const ratio = aspectRatio();
		return typeof ratio === "number" ? { "--aspect-ratio": ratio } : undefined;
	};

	return (
		<figure
			class={[
				styles.lightboxFigure,
				{
					[styles.lightboxFigureSized]: typeof aspectRatio() === "number",
					[styles.lightboxFigureFailed]: imageFailed(),
				},
			]}
			style={figureStyle()}
		>
			<img
				alt=""
				src={smallImageFileName(props.art.url)}
				class={styles.lightboxPlaceholder}
				ref={placeholderRef}
				draggable={false}
			/>
			{imageFailed() ? (
				<div class={styles.lightboxFailed}>
					<ImageOff />
					{t("art:imageFailed")}
				</div>
			) : (
				<img
					alt=""
					src={props.art.url}
					class={[
						styles.lightboxImg,
						{ [styles.lightboxImgSettled]: imageSettled() },
					]}
					ref={imageRef}
					draggable={false}
				/>
			)}
			<figcaption
				class={[
					styles.lightboxInfo,
					{ [styles.lightboxInfoHidden]: !props.infoVisible },
				]}
			>
				<time class={styles.lightboxDate}>{props.dateText}</time>
				{props.art.description ? (
					<div class={styles.lightboxDescription}>{props.art.description}</div>
				) : null}
				{props.art.tags || props.art.linkedUsers ? (
					<div class={styles.tagsContainer}>
						<For each={props.art.linkedUsers ?? []} keyed={(user) => user.id}>
							{(user) => (
								<a
									href={userPage(user())}
									class={[styles.dialogTag, styles.dialogTagUser]}
								>
									{user().username}
								</a>
							)}
						</For>
						<For each={props.art.tags ?? []} keyed={(tag) => tag.id}>
							{(tag) => (
								<a href={artPage(tag().name)} class={styles.dialogTag}>
									#{tag().name}
								</a>
							)}
						</For>
					</div>
				) : null}
			</figcaption>
		</figure>
	);
}

function ImagePreview(props: {
	art: ListedArt;
	onClick?: () => void;
	onDelete: () => void;
	onUnlink: () => void;
	enablePreview?: boolean;
	showUploadDate?: boolean;
}) {
	const canEdit = useHasPermission(() => props.art, "EDIT");
	const canUnlink = useHasPermission(() => props.art, "UNLINK");
	const [imageSettled, imageRef] = useImageSettled();
	const { t } = useTranslation(["common", "art"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	const uploadDateText = () =>
		props.showUploadDate
			? formatDistanceToNow(databaseTimestampToDate(props.art.createdAt), {
					addSuffix: true,
				})
			: null;

	const thumbnail = () => (
		<Thumbnail
			art={props.art}
			enablePreview={props.enablePreview}
			onClick={props.onClick}
			imageRef={imageRef}
		/>
	);

	return (
		<Switch>
			<Match when={!props.art.author && canEdit()}>
				<div>
					{thumbnail()}
					<div
						class={[
							"stack horizontal justify-between mt-2",
							{ invisible: !imageSettled() },
						]}
					>
						<LinkButton
							to={newArtPage(props.art.id)}
							size="small"
							variant="outlined"
							icon={<SquarePen />}
						>
							{t("common:actions.edit")}
						</LinkButton>
						<FormWithConfirm
							dialogHeading={t("art:delete.title")}
							onConfirm={props.onDelete}
						>
							<SendouButton
								icon={<Trash />}
								variant="destructive"
								size="small"
								testId="delete-art-button"
							/>
						</FormWithConfirm>
					</div>
				</div>
			</Match>
			<Match when={!props.art.author}>{thumbnail()}</Match>
			<Match when={props.enablePreview ? props.art.author : undefined}>
				{(author) => (
					// whole thing is not a link so we can preview the image
					<div class="min-w-0">
						{thumbnail()}
						<div
							class={[
								"stack horizontal justify-between items-center",
								canUnlink() ? "mt-2" : "mt-1",
							]}
						>
							<a
								href={userArtPage(author(), "MADE-BY")}
								class={[
									"stack sm horizontal text-xs items-center min-w-0",
									{ invisible: !imageSettled() },
								]}
							>
								<Avatar user={author()} size="xxs" />
								<span class="truncate">
									{t("art:madeBy")} {author().username}
								</span>
							</a>
							{uploadDateText() ? (
								<div
									class={[
										"text-xs text-lighter whitespace-nowrap",
										{ invisible: !imageSettled() },
									]}
								>
									{uploadDateText()}
								</div>
							) : null}
							{canUnlink() ? (
								<FormWithConfirm
									dialogHeading={t("art:unlink.title", {
										username: author().username,
									})}
									onConfirm={props.onUnlink}
									submitButtonText={t("common:actions.remove")}
								>
									<SendouButton
										icon={<Unlink />}
										variant="destructive"
										size="small"
										testId="unlink-art-button"
									/>
								</FormWithConfirm>
							) : null}
						</div>
					</div>
				)}
			</Match>
			<Match when={props.art.author}>
				{(author) => (
					<a href={userArtPage(author(), "MADE-BY")} class="min-w-0">
						{thumbnail()}
						<div class="stack horizontal sm justify-between items-center mt-1">
							<div
								class={[
									"stack sm horizontal text-xs items-center min-w-0",
									{ invisible: !imageSettled() },
								]}
							>
								<Avatar user={author()} size="xxs" />
								<span class="truncate">{author().username}</span>
							</div>
							{uploadDateText() ? (
								<div
									class={[
										"text-xxs text-lighter whitespace-nowrap",
										{ invisible: !imageSettled() },
									]}
								>
									{uploadDateText()}
								</div>
							) : null}
						</div>
					</a>
				)}
			</Match>
		</Switch>
	);
}

function Thumbnail(props: {
	art: ListedArt;
	enablePreview?: boolean;
	onClick?: () => void;
	imageRef: (image: HTMLImageElement) => void;
}) {
	const { t } = useTranslation(["art"]);

	const image = () => (
		<img
			alt=""
			src={smallImageFileName(props.art.url)}
			loading="lazy"
			ref={props.imageRef}
			class={props.enablePreview ? styles.thumbnail : undefined}
			data-testid="art-image"
		/>
	);

	return (
		<Show when={props.onClick} fallback={image()}>
			<button
				type="button"
				onClick={() => props.onClick?.()}
				onPointerEnter={() => preloadImage(props.art.url)}
				class={styles.thumbnailButton}
				aria-label={props.art.description || t("art:openImage")}
			>
				{image()}
			</button>
		</Show>
	);
}

/**
 * Whether the image has finished loading (or failed to), and the ref to give it.
 *
 * Listeners from the ref on, plus a look at `complete` once mounted, as an image from the
 * browser cache can settle before anything is listening.
 */
function useImageSettled() {
	const [imageSettled, setImageSettled] = createSignal(false);
	let image: HTMLImageElement | undefined;

	const imageRef = (element: HTMLImageElement) => {
		image = element;
		const settle = () => setImageSettled(true);
		element.addEventListener("load", settle);
		element.addEventListener("error", settle);
	};

	onSettled(() => {
		if (image?.complete) setImageSettled(true);
	});

	return [imageSettled, imageRef] as const;
}

/**
 * Aspect ratio of the image once it has loaded, "FAILED" if it never will,
 * and the ref to give it.
 */
function useImageAspectRatio() {
	const [aspectRatio, setAspectRatio] = createSignal<number | "FAILED" | null>(
		null,
	);
	let image: HTMLImageElement | undefined;

	const measure = () => {
		if (!image) return;

		setAspectRatio(
			image.naturalWidth > 0 && image.naturalHeight > 0
				? image.naturalWidth / image.naturalHeight
				: "FAILED",
		);
	};

	const imageRef = (element: HTMLImageElement) => {
		image = element;
		element.addEventListener("load", measure);
		element.addEventListener("error", measure);
	};

	onSettled(() => {
		if (image?.complete) measure();
	});

	return [aspectRatio, imageRef] as const;
}

/** Touch devices have no hover to reveal the lightbox info with, so a tap on the image toggles it instead. */
function deviceCanHover() {
	return window.matchMedia("(hover: hover)").matches;
}

/** Warms the browser cache so the full-size image is ready by the time the lightbox opens. */
function preloadImage(url: string) {
	if (preloadedImageUrls.has(url)) return;
	preloadedImageUrls.add(url);
	new Image().src = url;
}
