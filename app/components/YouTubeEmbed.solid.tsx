// twin-of: YouTubeEmbed.tsx@c8fc262f3c34
import { createEffect, createSignal, Show } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { toastQueue } from "./elements/Toast";
import styles from "./YouTubeEmbed.module.css";

export function YouTubeEmbed(props: {
	id: string;
	start?: number;
	autoplay?: boolean;
	enableApi?: boolean;
	onPlayerReady?: (player: YT.Player) => void;
}) {
	const { t } = useTranslation(["vods"]);
	const [isApiReady, setIsApiReady] = createSignal(false);
	const [hasError, setHasError] = createSignal(false);
	let container: HTMLDivElement | undefined;

	const enableApi = () => props.enableApi ?? false;

	const reportError = () => {
		toastQueue.add({
			message: t("vods:errors.youtubePreviewFailed"),
			variant: "error",
		});
		setHasError(true);
	};

	createEffect(enableApi, (isEnabled) => {
		if (!isEnabled) return;

		if (window.YT?.Player) {
			setIsApiReady(true);
			return;
		}

		const tag = document.createElement("script");
		tag.src = "https://www.youtube.com/iframe_api";
		const firstScriptTag = document.getElementsByTagName("script")[0];

		tag.onerror = reportError;

		firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);

		window.onYouTubeIframeAPIReady = () => {
			setIsApiReady(true);
		};

		const timeout = setTimeout(() => {
			if (!window.YT?.Player) reportError();
		}, 10000);

		return () => clearTimeout(timeout);
	});

	createEffect(
		() => ({
			isEnabled: enableApi() && isApiReady(),
			id: props.id,
			start: props.start,
			autoplay: props.autoplay ?? false,
		}),
		({ isEnabled, id, start, autoplay }) => {
			if (!isEnabled || !container) return;

			const playerVars = {
				autoplay: autoplay ? 1 : 0,
				controls: 1,
				rel: 0,
				modestbranding: 1,
				start: start ?? 0,
			};

			try {
				const player = new window.YT.Player(container, {
					height: "281",
					width: "500",
					videoId: id,
					playerVars,
					events: {
						onReady: () => {
							props.onPlayerReady?.(player);
						},
						onError: reportError,
					},
				});

				return () => {
					player.destroy();
				};
			} catch {
				reportError();
				return;
			}
		},
	);

	return (
		<Show
			when={enableApi()}
			fallback={
				<div class={styles.container}>
					<iframe
						class={styles.iframe}
						src={`https://www.youtube.com/embed/${props.id}?autoplay=${
							props.autoplay ? "1" : "0"
						}&controls=1&rel=0&modestbranding=1&start=${props.start ?? 0}`}
						frameborder="0"
						sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
						allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
						allowfullscreen
						title="Embedded youtube"
					/>
				</div>
			}
		>
			<Show when={!hasError()}>
				<div class={styles.containerApi}>
					<div ref={container} />
				</div>
			</Show>
		</Show>
	);
}
