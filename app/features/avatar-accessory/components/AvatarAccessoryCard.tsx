import { Download } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import {
	AVATAR_ACCESSORY_DOWNLOAD_URL,
	AVATAR_ACCESSORY_URL,
	avatarUrl,
} from "~/utils/urls";
import { avatarAccessoryActionSchema } from "../avatar-accessory-schemas";
import * as AvatarAccessory from "../core/AvatarAccessory";
import styles from "./AvatarAccessoryCard.module.css";
import { AccessoryLayer, AvatarAccessoryEditor } from "./AvatarAccessoryEditor";

const PREVIEW_SIZE = "xsm";

interface AvatarAccessoryCardProps {
	available: AvatarAccessory.AvatarAccessoryId[];
	/** The plain avatar, without any accessory. */
	avatar: string | null;
	wearing: {
		accessory: AvatarAccessory.AvatarAccessoryId;
		placement: AvatarAccessory.Placement;
		isShown: boolean;
	} | null;
}

/** Lets the user put on, adjust and take off the avatar accessories that are in season. */
export function AvatarAccessoryCard({
	available,
	avatar,
	wearing,
}: AvatarAccessoryCardProps) {
	const { t } = useTranslation(["user"]);
	const [editing, setEditing] =
		React.useState<AvatarAccessory.AvatarAccessoryId | null>(null);
	const { submit, state } = useActionSubmit(avatarAccessoryActionSchema, {
		action: AVATAR_ACCESSORY_URL,
		encType: "application/json",
	});

	const isSubmitting = state !== "idle";

	return (
		<section className={styles.card} data-testid="avatar-accessory-card">
			{available.map((accessory) => {
				const isWearing = wearing?.accessory === accessory;
				const isShown = isWearing && wearing.isShown;

				return (
					<div key={accessory} className={styles.row}>
						<div className={styles.preview}>
							{avatar ? (
								<img
									src={avatarUrl(avatar, "sm")}
									alt=""
									className={styles.previewImage}
								/>
							) : (
								<Avatar size={PREVIEW_SIZE} />
							)}
							{isShown ? (
								<AccessoryLayer
									accessory={accessory}
									placement={wearing.placement}
								/>
							) : null}
						</div>
						<div className={styles.text}>
							<h2 className={styles.title}>
								{t(`user:avatarAccessory.names.${accessory}`)}
							</h2>
							<p className={styles.description}>
								{t(`user:avatarAccessory.descriptions.${accessory}`)}
							</p>
							{isWearing && !isShown ? (
								<p className={styles.notice}>
									{t("user:avatarAccessory.avatarChanged")}
								</p>
							) : null}
							{!avatar ? (
								<p className={styles.notice}>
									{t("user:avatarAccessory.noAvatar")}
								</p>
							) : null}
							<div className={styles.actions}>
								<SendouButton
									size="miniscule"
									isDisabled={!avatar}
									isPending={isSubmitting}
									onClick={() => setEditing(accessory)}
								>
									{isWearing
										? t("user:avatarAccessory.adjust")
										: t("user:avatarAccessory.putOn")}
								</SendouButton>
								{isWearing ? (
									<SendouButton
										size="miniscule"
										variant="outlined"
										isPending={isSubmitting}
										onClick={() => submit("TAKE_OFF", { revalidateRoot: true })}
									>
										{t("user:avatarAccessory.takeOff")}
									</SendouButton>
								) : null}
								{isShown ? (
									<LinkButton
										to={AVATAR_ACCESSORY_DOWNLOAD_URL}
										isDownload
										size="miniscule"
										variant="outlined"
										icon={<Download />}
									>
										{t("user:avatarAccessory.download")}
									</LinkButton>
								) : null}
							</div>
						</div>
					</div>
				);
			})}
			{editing && avatar ? (
				<AvatarAccessoryEditor
					accessory={editing}
					avatar={avatar}
					initialPlacement={
						wearing?.accessory === editing
							? wearing.placement
							: AvatarAccessory.defaultPlacement(editing)
					}
					onSave={(placement) => {
						submit("WEAR", {
							accessory: editing,
							placement,
							revalidateRoot: true,
						});
						setEditing(null);
					}}
					onClose={() => setEditing(null)}
				/>
			) : null}
		</section>
	);
}
