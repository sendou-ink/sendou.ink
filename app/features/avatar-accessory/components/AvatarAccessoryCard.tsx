import { createSignal, For, onFlush, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { Download } from "~/components/icons/lucide";
import { useRefreshOwnUserCard } from "~/features/user-card/user-card-hooks";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { AVATAR_ACCESSORY_DOWNLOAD_URL, avatarUrl } from "~/utils/urls";
import * as mutations from "../api/avatar-accessory-mutations";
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

export function AvatarAccessoryCard(props: AvatarAccessoryCardProps) {
	const { t } = useTranslation(["user"]);
	const [editing, setEditing] =
		createSignal<AvatarAccessory.AvatarAccessoryId | null>(null);
	const wear = useMutation(mutations.wearAvatarAccessory);
	const takeOff = useMutation(mutations.takeOffAvatarAccessory);

	const refreshOwnCard = useRefreshOwnUserCard();

	const isSubmitting = () => wear.pending() || takeOff.pending();

	return (
		<section class={styles.card} data-testid="avatar-accessory-card">
			<For each={props.available}>
				{(accessory) => {
					const wearingThis = () =>
						props.wearing?.accessory === accessory ? props.wearing : null;
					const shownPlacement = () => {
						const wearing = wearingThis();
						return wearing?.isShown ? wearing.placement : null;
					};

					return (
						<div class={styles.row}>
							<div class={styles.preview}>
								{props.avatar ? (
									<img
										src={avatarUrl(props.avatar, "sm")}
										alt=""
										class={styles.previewImage}
									/>
								) : (
									<Avatar size={PREVIEW_SIZE} />
								)}
								<Show when={shownPlacement()}>
									{(placement) => (
										<AccessoryLayer
											accessory={accessory}
											placement={placement()}
										/>
									)}
								</Show>
							</div>
							<div class={styles.text}>
								<h2 class={styles.title}>
									{t(`user:avatarAccessory.names.${accessory}`)}
								</h2>
								<p class={styles.description}>
									{t(`user:avatarAccessory.descriptions.${accessory}`)}
								</p>
								{wearingThis() && !shownPlacement() ? (
									<p class={styles.notice}>
										{t("user:avatarAccessory.avatarChanged")}
									</p>
								) : null}
								{!props.avatar ? (
									<p class={styles.notice}>
										{t("user:avatarAccessory.noAvatar")}
									</p>
								) : null}
								<div class={styles.actions}>
									<SendouButton
										size="miniscule"
										isDisabled={!props.avatar}
										isPending={isSubmitting()}
										onClick={() => setEditing(accessory)}
									>
										{wearingThis()
											? t("user:avatarAccessory.adjust")
											: t("user:avatarAccessory.putOn")}
									</SendouButton>
									{wearingThis() ? (
										<SendouButton
											size="miniscule"
											variant="outlined"
											isPending={isSubmitting()}
											onClick={() => void takeOff().then(refreshOwnCard)}
										>
											{t("user:avatarAccessory.takeOff")}
										</SendouButton>
									) : null}
									{shownPlacement() ? (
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
				}}
			</For>
			<Show when={props.avatar ? editing() : null}>
				{(accessory) => (
					<AvatarAccessoryEditor
						accessory={accessory()}
						avatar={props.avatar ?? ""}
						initialPlacement={
							props.wearing?.accessory === accessory()
								? props.wearing.placement
								: AvatarAccessory.defaultPlacement(accessory())
						}
						onSave={(placement) => {
							void wear({ accessory: accessory(), placement }).then(
								refreshOwnCard,
							);
							// closes now, not once the mutation has landed
							onFlush(() => setEditing(null));
						}}
						onClose={() => setEditing(null)}
					/>
				)}
			</Show>
		</section>
	);
}
