// twin-of: StickerImage.tsx@66747061bd72
import { onSettled } from "solid-js";
import { usePrefersReducedMotion } from "~/hooks/usePrefersReducedMotion";
import { chatStickerUrl } from "~/utils/urls";
import { useIsAttending } from "../chat-hooks";
import type * as Stickers from "../core/Stickers";
import styles from "./StickerImage.module.css";

export function StickerImage(props: {
	sticker: Stickers.ChatSticker;
	size: number;
	alt?: string;
	class?: string;
	"data-testid"?: string;
}) {
	const attending = useIsAttending();
	const prefersReducedMotion = usePrefersReducedMotion();
	let canvas: HTMLCanvasElement | undefined;
	let image: HTMLImageElement | undefined;

	const paused = () => !attending() || prefersReducedMotion();
	const alt = () => props.alt ?? "";

	const drawFirstFrame = (loaded: HTMLImageElement) => {
		if (!canvas || !loaded.naturalWidth) return;

		canvas.width = loaded.naturalWidth;
		canvas.height = loaded.naturalHeight;
		canvas.getContext("2d")?.drawImage(loaded, 0, 0);
	};

	onSettled(() => {
		if (image?.complete) drawFirstFrame(image);
	});

	return (
		<span
			class={[styles.sticker, props.class]}
			style={{ width: `${props.size}px`, height: `${props.size}px` }}
			data-paused={paused() ? "true" : undefined}
			data-testid={props["data-testid"]}
		>
			<img
				ref={image}
				src={chatStickerUrl(props.sticker.id)}
				alt={alt()}
				title={alt() || undefined}
				width={props.size}
				height={props.size}
				class={styles.animated}
				onLoad={(event) => drawFirstFrame(event.currentTarget)}
			/>
			{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable, the rule misreads Solid's attribute */}
			<canvas ref={canvas} class={styles.still} aria-hidden="true" />
		</span>
	);
}
