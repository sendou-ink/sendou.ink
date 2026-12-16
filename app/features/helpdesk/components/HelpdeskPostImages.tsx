import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouModal } from "~/components/elements/Dialog";
import styles from "./HelpdeskPostImages.module.css";

/** A post's images as thumbnails, each opening in full size over the page. */
export function HelpdeskPostImages({
	images,
	children,
}: {
	images: Array<{ id: number; url: string }>;
	/** Shown after the thumbnails as one more tile, e.g. a button to add images. */
	children?: React.ReactNode;
}) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const [openedUrl, setOpenedUrl] = React.useState<string | null>(null);

	return (
		<>
			<ul className={styles.thumbnails}>
				{images.map((image, index) => (
					<li key={image.id}>
						<button
							type="button"
							className={styles.thumbnail}
							onClick={() => setOpenedUrl(image.url)}
							aria-label={t("helpdesk:post.openImage", { number: index + 1 })}
							data-testid="helpdesk-post-image"
						>
							<img src={image.url} alt="" loading="lazy" />
						</button>
					</li>
				))}
				{children ? <li>{children}</li> : null}
			</ul>
			{openedUrl ? (
				<SendouModal
					className={styles.lightbox}
					blurredBackdrop
					isDismissable
					onClose={() => setOpenedUrl(null)}
					aria-label={t("helpdesk:post.images")}
				>
					<button
						type="button"
						className={styles.lightboxBody}
						onClick={() => setOpenedUrl(null)}
						aria-label={t("common:actions.close")}
					>
						<img src={openedUrl} alt="" className={styles.lightboxImage} />
					</button>
				</SendouModal>
			) : null}
		</>
	);
}
