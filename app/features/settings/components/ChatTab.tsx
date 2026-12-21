import {
	type Accessor,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	Show,
} from "solid-js";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Pencil, Trash } from "~/components/icons/lucide";
import type { ChatCustomImageKind } from "~/db/tables";
import { CUSTOM_IMAGE_LIMITS } from "~/features/chat/chat-constants";
import { CustomImageTile } from "~/features/chat/components/CustomImageTile";
import {
	CUSTOM_IMAGE_ACCEPT,
	customImageFileError,
} from "~/features/chat/custom-chat-image";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { FormFieldWrapper } from "~/form/fields/FormFieldWrapper";
import { SendouForm } from "~/form/SendouForm";
import { ariaAttributes } from "~/form/utils";
import { useMutation } from "~/hooks/useMutation";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { logger } from "~/utils/logger";
import { SUPPORT_PAGE } from "~/utils/urls";
import * as mutations from "../api/settings-mutations";
import type { OwnChatImagesData } from "../api/settings-queries";
import * as queries from "../api/settings-queries";
import {
	addChatEmoteSchema,
	addChatStickerSchema,
	renameChatEmoteSchema,
	renameChatStickerSchema,
} from "../settings-schemas";
import styles from "./ChatTab.module.css";

type OwnCustomImage = OwnChatImagesData["stickers"][number];

export function ChatTab() {
	return (
		<div class="stack lg">
			<CustomImages kind="STICKER" />
			<CustomImages kind="EMOTE" />
		</div>
	);
}

function CustomImages(props: { kind: ChatCustomImageKind }) {
	const { t } = useTranslation(["common", "settings"]);
	const data = createMemo(() => queries.ownChatImages());
	const isSupporter = useHasRole("SUPPORTER");
	const texts = useCustomImageTexts(() => props.kind);
	// here, as an item goes once its deletion lands
	const deleteImage = useMutation((imageId: number) =>
		props.kind === "EMOTE"
			? mutations.deleteChatEmote(imageId)
			: mutations.deleteChatSticker(imageId),
	);

	const images = () =>
		props.kind === "EMOTE" ? data().emotes : data().stickers;
	const limits = () => CUSTOM_IMAGE_LIMITS[props.kind];
	const isFull = () => images().length >= limits().maxCount;
	const headingId = () => `custom-${props.kind.toLowerCase()}s-heading`;

	return (
		<section class="stack md" aria-labelledby={headingId()}>
			<div class="stack xs">
				<div class="stack horizontal justify-between items-center">
					<h3 id={headingId()} class="text-md">
						{texts.title()}
					</h3>
					{isSupporter() || images().length > 0 ? (
						<span class="text-sm text-lighter">
							{t("settings:chat.count", {
								count: images().length,
								max: limits().maxCount,
							})}
						</span>
					) : null}
				</div>
				<p class="text-sm text-lighter">
					{texts.explanation(limits().maxBytes / 1024)}
				</p>
			</div>
			{isSupporter() ? null : (
				<FormMessage type="info">
					<div class="stack sm items-start">
						{images().length > 0
							? texts.supporterLapsed()
							: texts.supporterOnly()}
						<LinkButton to={SUPPORT_PAGE} size="small">
							{t("common:pages.support")}
						</LinkButton>
					</div>
				</FormMessage>
			)}
			{images().length > 0 ? (
				<ul class={styles.customImages}>
					<For each={images()} keyed={(image) => image.id}>
						{(image) => (
							<CustomImageItem
								kind={props.kind}
								image={image()}
								onDelete={() => void deleteImage(image().id)}
							/>
						)}
					</For>
				</ul>
			) : null}
			{!isSupporter() ? null : isFull() ? (
				<FormMessage type="info">{texts.full(limits().maxCount)}</FormMessage>
			) : (
				<AddCustomImageForm kind={props.kind} />
			)}
		</section>
	);
}

function CustomImageItem(props: {
	kind: ChatCustomImageKind;
	image: OwnCustomImage;
	onDelete: () => void;
}) {
	const { t } = useTranslation(["common", "settings"]);
	const texts = useCustomImageTexts(() => props.kind);
	const [isRenaming, setIsRenaming] = createSignal(false);

	return (
		<li>
			<CustomImageTile
				kind={props.kind}
				name={props.image.name}
				fileName={props.image.fileName}
				data-testid={props.kind === "EMOTE" ? "custom-emote" : "custom-sticker"}
			>
				<SendouButton
					icon={<Pencil />}
					variant="minimal"
					size="small"
					shape="square"
					aria-label={t("settings:chat.rename", { name: props.image.name })}
					onClick={() => setIsRenaming(true)}
				/>
				<FormWithConfirm
					dialogHeading={texts.deleteConfirm(props.image.name)}
					description={texts.deleteExplanation()}
					submitButtonText={t("common:actions.delete")}
					onConfirm={props.onDelete}
				>
					<SendouButton
						icon={<Trash />}
						variant="minimal-destructive"
						size="small"
						shape="square"
						aria-label={t("settings:chat.delete", { name: props.image.name })}
					/>
				</FormWithConfirm>
			</CustomImageTile>
			{isRenaming() ? (
				<SendouDialog
					heading={t("settings:chat.rename", { name: props.image.name })}
					onClose={() => setIsRenaming(false)}
				>
					{props.kind === "EMOTE" ? (
						<SendouForm
							schema={renameChatEmoteSchema}
							mutation={mutations.renameChatEmote}
							defaultValues={{
								emoteId: props.image.id,
								name: props.image.name,
							}}
							submitButtonText={t("common:actions.save")}
							onSuccess={() => setIsRenaming(false)}
						>
							{({ FormField }) => <FormField name="name" />}
						</SendouForm>
					) : (
						<SendouForm
							schema={renameChatStickerSchema}
							mutation={mutations.renameChatSticker}
							defaultValues={{
								stickerId: props.image.id,
								name: props.image.name,
							}}
							submitButtonText={t("common:actions.save")}
							onSuccess={() => setIsRenaming(false)}
						>
							{({ FormField }) => <FormField name="name" />}
						</SendouForm>
					)}
				</SendouDialog>
			) : null}
		</li>
	);
}

function AddCustomImageForm(props: { kind: ChatCustomImageKind }) {
	const { t } = useTranslation(["common", "settings"]);
	// a fresh form after each upload, the picked image and name cleared
	const [formKey, setFormKey] = createSignal(0);

	const renderImageField = (fieldProps: CustomFieldRenderProps) => (
		<CustomImageFormField
			kind={props.kind}
			value={fieldProps.value as string | null}
			onChange={fieldProps.onChange as (value: string | null) => void}
			error={fieldProps.error}
			disabled={fieldProps.disabled}
		/>
	);

	return (
		<Show when={String(formKey())} keyed>
			{(_formKey) =>
				props.kind === "EMOTE" ? (
					<SendouForm
						submitButtonText={t("settings:chat.upload")}
						onSuccess={() => setFormKey((key) => key + 1)}
						fullWidth
						schema={addChatEmoteSchema}
						mutation={mutations.addChatEmote}
					>
						{({ FormField }) => (
							<>
								<FormField name="image">{renderImageField}</FormField>
								<FormField name="name" />
							</>
						)}
					</SendouForm>
				) : (
					<SendouForm
						submitButtonText={t("settings:chat.upload")}
						onSuccess={() => setFormKey((key) => key + 1)}
						fullWidth
						schema={addChatStickerSchema}
						mutation={mutations.addChatSticker}
					>
						{({ FormField }) => (
							<>
								<FormField name="image">{renderImageField}</FormField>
								<FormField name="name" />
							</>
						)}
					</SendouForm>
				)
			}
		</Show>
	);
}

/** Picks the file as is (no cropping or re-encoding) so an animated sticker or emote stays animated. */
function CustomImageFormField(
	props: Omit<CustomFieldRenderProps<string | null>, "name"> & {
		kind: ChatCustomImageKind;
	},
) {
	const id = createUniqueId();
	const { t } = useTranslation(["common", "forms"]);
	const [pickError, setPickError] = createSignal<string>();

	const handleFile = async (file: File) => {
		setPickError(undefined);

		const fileError = await customImageFileError(file, props.kind);
		if (fileError) {
			setPickError(fileError);
			return;
		}

		try {
			props.onChange(await readAsDataUrl(file));
		} catch (err) {
			logger.error(err);
			setPickError("forms:errors.imageProcessingFailed");
		}
	};

	const displayedError = () => pickError() ?? props.error;
	const fieldAria = () =>
		ariaAttributes({ name: "image", error: displayedError() });
	const previewSize = () => (props.kind === "EMOTE" ? 64 : 96);

	return (
		<FormFieldWrapper
			id={id}
			name="image"
			label={
				props.kind === "EMOTE"
					? "forms:labels.emoteImage"
					: "forms:labels.stickerImage"
			}
			error={displayedError()}
			required
			isGroup={Boolean(props.value)}
		>
			<Show
				when={props.value}
				fallback={
					<Dropzone
						id={id}
						accept={CUSTOM_IMAGE_ACCEPT}
						onFile={handleFile}
						disabled={props.disabled}
						aria-describedby={fieldAria()["aria-describedby"]}
						aria-invalid={fieldAria()["aria-invalid"]}
						aria-errormessage={fieldAria()["aria-errormessage"]}
					>
						<Trans
							t={t as (key: string) => string}
							i18nKey="forms:imageDropzone"
							components={{
								action: (text) => <DropzoneAction>{text}</DropzoneAction>,
							}}
						/>
					</Dropzone>
				}
			>
				{(value) => (
					<div class="stack sm items-start">
						<img
							src={value()}
							alt=""
							width={previewSize()}
							height={previewSize()}
							class={styles.preview}
						/>
						<SendouButton
							variant="minimal-destructive"
							size="small"
							onClick={() => props.onChange(null)}
							isDisabled={props.disabled}
						>
							{t("common:actions.remove")}
						</SendouButton>
					</div>
				)}
			</Show>
		</FormFieldWrapper>
	);
}

function useCustomImageTexts(kind: Accessor<ChatCustomImageKind>) {
	const { t } = useTranslation(["settings"]);

	return {
		title: () =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.title")
				: t("settings:chat.stickers.title"),
		explanation: (maxKb: number) =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.explanation", { maxKb })
				: t("settings:chat.stickers.explanation", { maxKb }),
		supporterOnly: () =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.supporterOnly")
				: t("settings:chat.stickers.supporterOnly"),
		supporterLapsed: () =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.supporterLapsed")
				: t("settings:chat.stickers.supporterLapsed"),
		full: (max: number) =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.full", { max })
				: t("settings:chat.stickers.full", { max }),
		deleteConfirm: (name: string) =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.deleteConfirm", { name })
				: t("settings:chat.stickers.deleteConfirm", { name }),
		deleteExplanation: () =>
			kind() === "EMOTE"
				? t("settings:chat.emotes.deleteExplanation")
				: t("settings:chat.stickers.deleteExplanation"),
	};
}

function readAsDataUrl(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(new Error("Failed to read the image"));
		reader.readAsDataURL(file);
	});
}
