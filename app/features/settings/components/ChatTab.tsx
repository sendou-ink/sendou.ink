import { Pencil, Trash } from "lucide-react";
import * as React from "react";
import { Trans, useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import type { ChatCustomImageKind } from "~/db/tables";
import { CUSTOM_IMAGE_LIMITS } from "~/features/chat/chat-constants";
import { CustomImageTile } from "~/features/chat/components/CustomImageTile";
import {
	CUSTOM_IMAGE_ACCEPT,
	customImageFileError,
} from "~/features/chat/custom-chat-image";
import { FormFieldWrapper } from "~/form/fields/FormFieldWrapper";
import { SendouForm } from "~/form/SendouForm";
import type { CustomFieldRenderProps } from "~/form/types";
import { ariaAttributes } from "~/form/utils";
import { useHasRole } from "~/modules/permissions/hooks";
import { logger } from "~/utils/logger";
import { SUPPORT_PAGE } from "~/utils/urls";
import type { loader } from "../loaders/settings.server";
import {
	addChatEmoteSchema,
	addChatStickerSchema,
	renameChatEmoteSchema,
	renameChatStickerSchema,
} from "../settings-schemas";
import styles from "./ChatTab.module.css";

type OwnCustomImage = Awaited<
	ReturnType<typeof loader>
>["chatStickers"][number];

export function ChatTab() {
	return (
		<div className="stack lg">
			<CustomImages kind="STICKER" />
			<CustomImages kind="EMOTE" />
		</div>
	);
}

function CustomImages({ kind }: { kind: ChatCustomImageKind }) {
	const { t } = useTranslation(["common", "settings"]);
	const { chatStickers, chatEmotes } = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");
	const texts = useCustomImageTexts(kind);

	const images = kind === "EMOTE" ? chatEmotes : chatStickers;
	const { maxCount, maxBytes } = CUSTOM_IMAGE_LIMITS[kind];
	const isFull = images.length >= maxCount;
	const headingId = `custom-${kind.toLowerCase()}s-heading`;

	return (
		<section className="stack md" aria-labelledby={headingId}>
			<div className="stack xs">
				<div className="stack horizontal justify-between items-center">
					<h3 id={headingId} className="text-md">
						{texts.title}
					</h3>
					{isSupporter || images.length > 0 ? (
						<span className="text-sm text-lighter">
							{t("settings:chat.count", {
								count: images.length,
								max: maxCount,
							})}
						</span>
					) : null}
				</div>
				<p className="text-sm text-lighter">
					{texts.explanation(maxBytes / 1024)}
				</p>
			</div>
			{isSupporter ? null : (
				<FormMessage type="info">
					<div className="stack sm items-start">
						{images.length > 0 ? texts.supporterLapsed : texts.supporterOnly}
						<LinkButton to={SUPPORT_PAGE} size="small">
							{t("common:pages.support")}
						</LinkButton>
					</div>
				</FormMessage>
			)}
			{images.length > 0 ? (
				<ul className={styles.customImages}>
					{images.map((image) => (
						<CustomImageItem key={image.id} kind={kind} image={image} />
					))}
				</ul>
			) : null}
			{!isSupporter ? null : isFull ? (
				<FormMessage type="info">{texts.full(maxCount)}</FormMessage>
			) : (
				<AddCustomImageForm kind={kind} />
			)}
		</section>
	);
}

function CustomImageItem({
	kind,
	image,
}: {
	kind: ChatCustomImageKind;
	image: OwnCustomImage;
}) {
	const { t } = useTranslation(["common", "settings"]);
	const texts = useCustomImageTexts(kind);
	const [isRenaming, setIsRenaming] = React.useState(false);

	return (
		<li>
			<CustomImageTile
				kind={kind}
				name={image.name}
				fileName={image.fileName}
				data-testid={kind === "EMOTE" ? "custom-emote" : "custom-sticker"}
			>
				<SendouButton
					icon={<Pencil />}
					variant="minimal"
					size="small"
					shape="square"
					aria-label={t("settings:chat.rename", { name: image.name })}
					onClick={() => setIsRenaming(true)}
				/>
				<FormWithConfirm
					dialogHeading={texts.deleteConfirm(image.name)}
					description={texts.deleteExplanation}
					submitButtonText={t("common:actions.delete")}
					fields={
						kind === "EMOTE"
							? [
									["_action", "DELETE_CHAT_EMOTE"],
									["emoteId", image.id],
								]
							: [
									["_action", "DELETE_CHAT_STICKER"],
									["stickerId", image.id],
								]
					}
				>
					<SendouButton
						icon={<Trash />}
						variant="minimal-destructive"
						size="small"
						shape="square"
						aria-label={t("settings:chat.delete", { name: image.name })}
					/>
				</FormWithConfirm>
			</CustomImageTile>
			{isRenaming ? (
				<SendouDialog
					heading={t("settings:chat.rename", { name: image.name })}
					onClose={() => setIsRenaming(false)}
				>
					{kind === "EMOTE" ? (
						<SendouForm
							schema={renameChatEmoteSchema}
							defaultValues={{ emoteId: image.id, name: image.name }}
							submitButtonText={t("common:actions.save")}
							onSuccess={() => setIsRenaming(false)}
						>
							{({ FormField }) => <FormField name="name" />}
						</SendouForm>
					) : (
						<SendouForm
							schema={renameChatStickerSchema}
							defaultValues={{ stickerId: image.id, name: image.name }}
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

function AddCustomImageForm({ kind }: { kind: ChatCustomImageKind }) {
	const { t } = useTranslation(["common", "settings"]);
	// a fresh form after each upload, the picked image and name cleared
	const [formKey, setFormKey] = React.useState(0);

	const formProps = {
		submitButtonText: t("settings:chat.upload"),
		onSuccess: () => setFormKey((key) => key + 1),
		fullWidth: true,
	};
	const renderImageField = ({
		value,
		onChange,
		error,
		disabled,
	}: CustomFieldRenderProps) => (
		<CustomImageFormField
			kind={kind}
			value={value as string | null}
			onChange={onChange as (value: string | null) => void}
			error={error}
			disabled={disabled}
		/>
	);

	return kind === "EMOTE" ? (
		<SendouForm key={formKey} {...formProps} schema={addChatEmoteSchema}>
			{({ FormField }) => (
				<>
					<FormField name="image">{renderImageField}</FormField>
					<FormField name="name" />
				</>
			)}
		</SendouForm>
	) : (
		<SendouForm key={formKey} {...formProps} schema={addChatStickerSchema}>
			{({ FormField }) => (
				<>
					<FormField name="image">{renderImageField}</FormField>
					<FormField name="name" />
				</>
			)}
		</SendouForm>
	);
}

/** Picks the file as is (no cropping or re-encoding) so an animated sticker or emote stays animated. */
function CustomImageFormField({
	kind,
	value,
	onChange,
	error,
	disabled,
}: Omit<CustomFieldRenderProps<string | null>, "name"> & {
	kind: ChatCustomImageKind;
}) {
	const id = React.useId();
	const { t } = useTranslation(["common", "forms"]);
	const [pickError, setPickError] = React.useState<string>();

	const handleFile = async (file: File) => {
		setPickError(undefined);

		const fileError = await customImageFileError(file, kind);
		if (fileError) {
			setPickError(fileError);
			return;
		}

		try {
			onChange(await readAsDataUrl(file));
		} catch (err) {
			logger.error(err);
			setPickError("forms:errors.imageProcessingFailed");
		}
	};

	const displayedError = pickError ?? error;
	const fieldAria = ariaAttributes({ name: "image", error: displayedError });
	const previewSize = kind === "EMOTE" ? 64 : 96;

	return (
		<FormFieldWrapper
			id={id}
			name="image"
			label={
				kind === "EMOTE"
					? "forms:labels.emoteImage"
					: "forms:labels.stickerImage"
			}
			error={displayedError}
			required
			isGroup={Boolean(value)}
		>
			{value ? (
				<div className="stack sm items-start">
					<img
						src={value}
						alt=""
						width={previewSize}
						height={previewSize}
						className={styles.preview}
					/>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						onClick={() => onChange(null)}
						isDisabled={disabled}
					>
						{t("common:actions.remove")}
					</SendouButton>
				</div>
			) : (
				<Dropzone
					id={id}
					accept={CUSTOM_IMAGE_ACCEPT}
					onFile={handleFile}
					disabled={disabled}
					aria-describedby={fieldAria["aria-describedby"]}
					aria-invalid={fieldAria["aria-invalid"]}
					aria-errormessage={fieldAria["aria-errormessage"]}
				>
					<Trans
						t={t}
						i18nKey="forms:imageDropzone"
						components={{ action: <DropzoneAction /> }}
					/>
				</Dropzone>
			)}
		</FormFieldWrapper>
	);
}

function useCustomImageTexts(kind: ChatCustomImageKind) {
	const { t } = useTranslation(["settings"]);

	if (kind === "EMOTE") {
		return {
			title: t("settings:chat.emotes.title"),
			explanation: (maxKb: number) =>
				t("settings:chat.emotes.explanation", { maxKb }),
			supporterOnly: t("settings:chat.emotes.supporterOnly"),
			supporterLapsed: t("settings:chat.emotes.supporterLapsed"),
			full: (max: number) => t("settings:chat.emotes.full", { max }),
			deleteConfirm: (name: string) =>
				t("settings:chat.emotes.deleteConfirm", { name }),
			deleteExplanation: t("settings:chat.emotes.deleteExplanation"),
		};
	}

	return {
		title: t("settings:chat.stickers.title"),
		explanation: (maxKb: number) =>
			t("settings:chat.stickers.explanation", { maxKb }),
		supporterOnly: t("settings:chat.stickers.supporterOnly"),
		supporterLapsed: t("settings:chat.stickers.supporterLapsed"),
		full: (max: number) => t("settings:chat.stickers.full", { max }),
		deleteConfirm: (name: string) =>
			t("settings:chat.stickers.deleteConfirm", { name }),
		deleteExplanation: t("settings:chat.stickers.deleteExplanation"),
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
