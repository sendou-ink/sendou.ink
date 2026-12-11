import clsx from "clsx";
import type { ChatCustomImageKind } from "~/db/tables";
import { customChatImageUrl } from "~/utils/urls";
import styles from "./CustomImageTile.module.css";

/**
 * A custom sticker or emote as a card: its name (an emote's as `:shortcode:`) over its image, with what
 * can be done to it (`children`) below.
 */
export function CustomImageTile({
	kind,
	name,
	fileName,
	children,
	"data-testid": testId,
}: {
	kind: ChatCustomImageKind;
	name: string;
	fileName: string;
	children?: React.ReactNode;
	"data-testid"?: string;
}) {
	const shownName = kind === "EMOTE" ? `:${name}:` : name;

	return (
		<div className={styles.tile} data-testid={testId}>
			<span className={styles.name} title={shownName}>
				{shownName}
			</span>
			<div className={styles.imageBox}>
				<img
					src={customChatImageUrl(fileName)}
					alt=""
					className={clsx(styles.image, {
						[styles.emoteImage]: kind === "EMOTE",
					})}
				/>
			</div>
			{children ? <div className={styles.actions}>{children}</div> : null}
		</div>
	);
}
