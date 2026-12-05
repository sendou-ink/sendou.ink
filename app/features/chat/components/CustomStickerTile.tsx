import { customChatStickerUrl } from "~/utils/urls";
import styles from "./CustomStickerTile.module.css";

/** A custom sticker as a card: its name over its image, with what can be done to it (`children`) below. */
export function CustomStickerTile({
	name,
	fileName,
	children,
	"data-testid": testId,
}: {
	name: string;
	fileName: string;
	children?: React.ReactNode;
	"data-testid"?: string;
}) {
	return (
		<div className={styles.tile} data-testid={testId}>
			<span className={styles.name} title={name}>
				{name}
			</span>
			<img
				src={customChatStickerUrl(fileName)}
				alt=""
				width={96}
				height={96}
				className={styles.image}
			/>
			{children ? <div className={styles.actions}>{children}</div> : null}
		</div>
	);
}
