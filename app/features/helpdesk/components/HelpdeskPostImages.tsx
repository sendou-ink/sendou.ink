import type { JSX } from "@solidjs/web";
import { children, createSignal, For, Show } from "solid-js";
import { SendouModal } from "~/components/elements/Dialog";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./HelpdeskPostImages.module.css";

/** A post's images as thumbnails, each opening in full size over the page. */
export function HelpdeskPostImages(props: {
	images: Array<{ id: number; url: string }>;
	/** Shown after the thumbnails as one more tile, e.g. a button to add images. */
	children?: JSX.Element;
}) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const extraTile = children(() => props.children);
	const [openedUrl, setOpenedUrl] = createSignal<string | null>(null);

	return (
		<>
			<ul class={styles.thumbnails}>
				<For each={props.images} keyed={(image) => image.id}>
					{(image, index) => (
						<li>
							<button
								type="button"
								class={styles.thumbnail}
								onClick={() => setOpenedUrl(image().url)}
								aria-label={t("helpdesk:post.openImage", {
									number: index() + 1,
								})}
								data-testid="helpdesk-post-image"
							>
								<img src={image().url} alt="" loading="lazy" />
							</button>
						</li>
					)}
				</For>
				{extraTile() ? <li>{extraTile()}</li> : null}
			</ul>
			<Show when={openedUrl()}>
				{(url) => (
					<SendouModal
						class={styles.lightbox}
						blurredBackdrop
						isDismissable
						onClose={() => setOpenedUrl(null)}
						aria-label={t("helpdesk:post.images")}
					>
						<button
							type="button"
							class={styles.lightboxBody}
							onClick={() => setOpenedUrl(null)}
							aria-label={t("common:actions.close")}
						>
							<img src={url()} alt="" class={styles.lightboxImage} />
						</button>
					</SendouModal>
				)}
			</Show>
		</>
	);
}
