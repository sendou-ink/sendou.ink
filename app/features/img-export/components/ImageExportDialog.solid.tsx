// twin-of: ImageExportDialog.tsx@5dd81123422a
import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createSignal, For, onSettled, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	Check,
	Copy,
	HardDriveDownload,
	Share2,
} from "~/components/icons/lucide";
import { useTheme } from "~/features/theme/core/provider";
import { useMatches } from "~/glue/matches";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useCopyPngToClipboard } from "~/hooks/useCopyToClipboard";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { downloadBlob } from "~/utils/download";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import { SNAPDOM_CAPTURE_OPTIONS } from "../img-export-constants";
import { GraphicQrCodeContext } from "./Graphic";
import styles from "./ImageExportDialog.module.css";

const EXPORT_CAPTURE_OPTIONS = {
	...SNAPDOM_CAPTURE_OPTIONS,
	quality: 1,
	scale: 1.75,
};

const COARSE_POINTER_QUERY = "(pointer: coarse)";

type ThemeSelection = "light" | "dark" | "light-custom" | "dark-custom";

const THEME_SELECTIONS = [
	{
		value: "light",
		translationKey: "common:imageExport.theme.light",
		needsCustomTheme: false,
	},
	{
		value: "dark",
		translationKey: "common:imageExport.theme.dark",
		needsCustomTheme: false,
	},
	{
		value: "light-custom",
		translationKey: "common:imageExport.theme.lightCustom",
		needsCustomTheme: true,
	},
	{
		value: "dark-custom",
		translationKey: "common:imageExport.theme.darkCustom",
		needsCustomTheme: true,
	},
] as const;

interface ImageExportDialogProps {
	/** Button that opens the dialog, e.g. a `SendouButton` (its own `onClick` also runs, useful for lazy loading the graphic's data) */
	trigger: JSX.Element;
	heading: string;
	/** Name of the downloaded file without the extension */
	filename: string;
	/** Path the QR code links to, defaults to the current page */
	qrCodePath?: string;
	settings?: JSX.Element;
	children: JSX.Element;
}

/**
 * Previews a graphic with generic settings (color scheme, custom theme, QR code) and downloads a
 * snapdom screenshot of it as .png. Graphics render their QR code via {@link GraphicQrCodeContext}.
 */
export function ImageExportDialog(props: ImageExportDialogProps) {
	return (
		<SendouDialog
			trigger={props.trigger}
			heading={props.heading}
			showCloseButton
			class={styles.dialog}
			lazy
		>
			<ImageExportDialogContent
				filename={props.filename}
				qrCodePath={props.qrCodePath}
				settings={props.settings}
			>
				{props.children}
			</ImageExportDialogContent>
		</SendouDialog>
	);
}

function ImageExportDialogContent(
	props: Omit<ImageExportDialogProps, "trigger" | "heading">,
) {
	const { t } = useTranslation(["common"]);
	const { htmlThemeClass } = useTheme();
	const location = useLocation();
	const pageHasCustomTheme = usePageHasCustomTheme();
	const isMobile = useIsMobile();
	const [themeSelection, setThemeSelection] =
		createSeededSignal<ThemeSelection>((): ThemeSelection => {
			const mode = htmlThemeClass() === "light" ? "light" : "dark";

			return pageHasCustomTheme() ? `${mode}-custom` : mode;
		});
	const [withQrCode, setWithQrCode] = createSignal(true);
	const [exportAction, setExportAction] = createSignal<
		"download" | "copy" | null
	>(null);
	const { copyPngToClipboard, copySuccess } = useCopyPngToClipboard();
	let frame: HTMLDivElement | undefined;

	const theme = () => (themeSelection().startsWith("light") ? "light" : "dark");
	const useCustomTheme = () => themeSelection().endsWith("-custom");

	const qrCodeUrl = () =>
		`${SENDOU_INK_BASE_URL}${props.qrCodePath ?? `${location.pathname}${location.search}`}`;

	// snapdom re-downloads every image at export and silently drops failures, so they are warmed
	// while the preview idles. Reruns whenever the preview changes since settings can mount new images
	// (e.g. ability chunks); snapdom memoizes the capture so unchanged re-runs are cheap.
	onSettled(() => {
		if (!frame) return;

		let cancelled = false;
		const warmImages = () => {
			if (exportAction()) return;

			loadSnapdom()
				.then(({ snapdom }) => {
					if (cancelled || !frame) return;

					return snapdom(frame, {
						...EXPORT_CAPTURE_OPTIONS,
						// yields to the page so the preview stays responsive
						fast: false,
					});
				})
				.catch(() => {});
		};

		warmImages();
		const observer = new MutationObserver(warmImages);
		observer.observe(frame, {
			subtree: true,
			childList: true,
			attributes: true,
		});

		return () => {
			cancelled = true;
			observer.disconnect();
		};
	});

	const handleDownload = async () => {
		if (!frame) return;

		setExportAction("download");
		await capturePng(frame)
			.then((blob) =>
				saveImage(blob, `${props.filename}.png`, { canShare: isMobile() }),
			)
			.finally(() => setExportAction(null));
	};

	const handleCopy = async () => {
		if (!frame) return;

		setExportAction("copy");
		await copyPngToClipboard(capturePng(frame)).finally(() =>
			setExportAction(null),
		);
	};

	return (
		<div class="stack md">
			<div class={styles.settings}>
				<SendouChipRadioGroup wrap>
					<For
						each={THEME_SELECTIONS.filter(
							(selection) =>
								pageHasCustomTheme() || !selection.needsCustomTheme,
						)}
					>
						{(selection) => (
							<SendouChipRadio
								name="image-export-theme"
								value={selection.value}
								checked={themeSelection() === selection.value}
								onChange={() => setThemeSelection(selection.value)}
							>
								{t(selection.translationKey)}
							</SendouChipRadio>
						)}
					</For>
				</SendouChipRadioGroup>
				<SendouSwitch isSelected={withQrCode()} onChange={setWithQrCode}>
					{t("common:imageExport.qrCode")}
				</SendouSwitch>
				{props.settings}
			</div>
			<div class={styles.actions}>
				<SendouButton
					icon={isMobile() ? <Share2 /> : <HardDriveDownload />}
					onClick={handleDownload}
					isDisabled={exportAction() !== null}
				>
					{exportAction() === "download"
						? t("common:actions.loading")
						: isMobile()
							? t("common:actions.share")
							: t("common:imageExport.download")}
				</SendouButton>
				<Show when={!isMobile() && canCopyPngToClipboard()}>
					<SendouButton
						variant={copySuccess() ? "outlined-success" : "outlined"}
						icon={copySuccess() ? <Check /> : <Copy />}
						onClick={handleCopy}
						isDisabled={exportAction() !== null}
					>
						{t("common:actions.copyToClipboard")}
					</SendouButton>
				</Show>
			</div>
			<div class={styles.scroller}>
				<div
					ref={frame}
					class={styles.frame}
					data-theme={theme()}
					data-default-theme={
						pageHasCustomTheme() && !useCustomTheme() ? "true" : undefined
					}
					data-testid="image-export-frame"
				>
					<GraphicQrCodeContext
						value={() => (withQrCode() ? qrCodeUrl() : null)}
					>
						{props.children}
					</GraphicQrCodeContext>
				</div>
			</div>
		</div>
	);
}

function loadSnapdom() {
	return import("@zumer/snapdom");
}

async function capturePng(frame: HTMLDivElement) {
	const { snapdom } = await loadSnapdom();

	// defensive/speculative fix
	await document.fonts.ready;

	return snapdom.toBlob(frame, EXPORT_CAPTURE_OPTIONS);
}

function canCopyPngToClipboard() {
	return typeof ClipboardItem !== "undefined";
}

/** Share sheet when allowed (mobile) and supported, otherwise a download. */
async function saveImage(
	blob: Blob,
	filename: string,
	{ canShare }: { canShare: boolean },
) {
	const file = new File([blob], filename, { type: blob.type });

	if (canShare && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file], title: filename });
			return;
		} catch (e) {
			if (e instanceof Error && e.name === "AbortError") return;
		}
	}

	// a blob url is used over a data url because iOS Safari fails to save big data urls
	downloadBlob(filename, blob);
}

function useIsMobile() {
	return useMediaQuery(COARSE_POINTER_QUERY);
}

function usePageHasCustomTheme() {
	const matches = useMatches();

	return () =>
		matches().some((match) =>
			Boolean(
				(match.loaderData as { customTheme?: unknown } | undefined)
					?.customTheme,
			),
		);
}
