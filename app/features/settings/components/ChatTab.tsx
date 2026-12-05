import { Pencil, Trash } from "lucide-react";
import * as React from "react";
import { Trans, useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	CUSTOM_STICKER_MAX_BYTES,
	CUSTOM_STICKER_MAX_COUNT,
} from "~/features/chat/chat-constants";
import {
	CUSTOM_STICKER_ACCEPT,
	customStickerFileError,
} from "~/features/chat/custom-sticker-image";
import { FormFieldWrapper } from "~/form/fields/FormFieldWrapper";
import { SendouForm } from "~/form/SendouForm";
import type { CustomFieldRenderProps } from "~/form/types";
import { ariaAttributes } from "~/form/utils";
import { useHasRole } from "~/modules/permissions/hooks";
import { logger } from "~/utils/logger";
import { customChatStickerUrl, SUPPORT_PAGE } from "~/utils/urls";
import type { loader } from "../loaders/settings.server";
import {
	addChatStickerSchema,
	renameChatStickerSchema,
} from "../settings-schemas";
import styles from "./ChatTab.module.css";

type OwnSticker = Awaited<ReturnType<typeof loader>>["chatStickers"][number];

export function ChatTab() {
	return (
		<div className="stack md">
			<CustomStickers />
		</div>
	);
}

function CustomStickers() {
	const { t } = useTranslation(["common", "settings"]);
	const { chatStickers } = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");

	const isFull = chatStickers.length >= CUSTOM_STICKER_MAX_COUNT;

	return (
		<section className="stack md" aria-labelledby="custom-stickers-heading">
			<div className="stack xs">
				<div className="stack horizontal justify-between items-center">
					<h3 id="custom-stickers-heading" className="text-md">
						{t("settings:chat.stickers.title")}
					</h3>
					{isSupporter || chatStickers.length > 0 ? (
						<span className="text-sm text-lighter">
							{t("settings:chat.stickers.count", {
								count: chatStickers.length,
								max: CUSTOM_STICKER_MAX_COUNT,
							})}
						</span>
					) : null}
				</div>
				<p className="text-sm text-lighter">
					{t("settings:chat.stickers.explanation", {
						maxKb: CUSTOM_STICKER_MAX_BYTES / 1024,
					})}
				</p>
			</div>
			{isSupporter ? null : (
				<FormMessage type="info">
					<div className="stack sm items-start">
						{chatStickers.length > 0
							? t("settings:chat.stickers.supporterLapsed")
							: t("settings:chat.stickers.supporterOnly")}
						<LinkButton to={SUPPORT_PAGE} size="small">
							{t("common:pages.support")}
						</LinkButton>
					</div>
				</FormMessage>
			)}
			{chatStickers.length > 0 ? (
				<ul className={styles.stickers}>
					{chatStickers.map((sticker) => (
						<StickerTile key={sticker.id} sticker={sticker} />
					))}
				</ul>
			) : null}
			{!isSupporter ? null : isFull ? (
				<FormMessage type="info">
					{t("settings:chat.stickers.full", { max: CUSTOM_STICKER_MAX_COUNT })}
				</FormMessage>
			) : (
				<AddStickerForm />
			)}
		</section>
	);
}

function StickerTile({ sticker }: { sticker: OwnSticker }) {
	const { t } = useTranslation(["common", "settings"]);
	const [isRenaming, setIsRenaming] = React.useState(false);

	return (
		<li className={styles.sticker} data-testid="custom-sticker">
			<span className={styles.stickerName} title={sticker.name}>
				{sticker.name}
			</span>
			<img
				src={customChatStickerUrl(sticker.fileName)}
				alt=""
				width={96}
				height={96}
				className={styles.stickerImage}
			/>
			<div className={styles.stickerActions}>
				<SendouButton
					icon={<Pencil />}
					variant="minimal"
					size="small"
					shape="square"
					aria-label={t("settings:chat.stickers.rename", {
						name: sticker.name,
					})}
					onClick={() => setIsRenaming(true)}
				/>
				<FormWithConfirm
					dialogHeading={t("settings:chat.stickers.deleteConfirm", {
						name: sticker.name,
					})}
					description={t("settings:chat.stickers.deleteExplanation")}
					submitButtonText={t("common:actions.delete")}
					fields={[
						["_action", "DELETE_CHAT_STICKER"],
						["stickerId", sticker.id],
					]}
				>
					<SendouButton
						icon={<Trash />}
						variant="minimal-destructive"
						size="small"
						shape="square"
						aria-label={t("settings:chat.stickers.delete", {
							name: sticker.name,
						})}
					/>
				</FormWithConfirm>
			</div>
			{isRenaming ? (
				<SendouDialog
					heading={t("settings:chat.stickers.rename", { name: sticker.name })}
					onClose={() => setIsRenaming(false)}
				>
					<SendouForm
						schema={renameChatStickerSchema}
						defaultValues={{ stickerId: sticker.id, name: sticker.name }}
						submitButtonText={t("common:actions.save")}
						onSuccess={() => setIsRenaming(false)}
					>
						{({ FormField }) => <FormField name="name" />}
					</SendouForm>
				</SendouDialog>
			) : null}
		</li>
	);
}

function AddStickerForm() {
	const { t } = useTranslation(["common", "settings"]);
	// a fresh form after each upload, the picked image and name cleared
	const [formKey, setFormKey] = React.useState(0);

	return (
		<SendouForm
			key={formKey}
			schema={addChatStickerSchema}
			submitButtonText={t("settings:chat.stickers.upload")}
			onSuccess={() => setFormKey((key) => key + 1)}
			fullWidth
		>
			{({ FormField }) => (
				<>
					<FormField name="image">
						{({ value, onChange, error, disabled }: CustomFieldRenderProps) => (
							<StickerImageFormField
								value={value as string | null}
								onChange={onChange as (value: string | null) => void}
								error={error}
								disabled={disabled}
							/>
						)}
					</FormField>
					<FormField name="name" />
				</>
			)}
		</SendouForm>
	);
}

/** Picks the file as is (no cropping or re-encoding) so an animated sticker stays animated. */
function StickerImageFormField({
	value,
	onChange,
	error,
	disabled,
}: Omit<CustomFieldRenderProps<string | null>, "name">) {
	const id = React.useId();
	const { t } = useTranslation(["common", "forms"]);
	const [pickError, setPickError] = React.useState<string>();

	const handleFile = async (file: File) => {
		setPickError(undefined);

		const fileError = await customStickerFileError(file);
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

	return (
		<FormFieldWrapper
			id={id}
			name="image"
			label="forms:labels.stickerImage"
			error={displayedError}
			required
			isGroup={Boolean(value)}
		>
			{value ? (
				<div className="stack sm items-start">
					<img
						src={value}
						alt=""
						width={96}
						height={96}
						className={styles.stickerImage}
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
					accept={CUSTOM_STICKER_ACCEPT}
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

function readAsDataUrl(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(new Error("Failed to read sticker image"));
		reader.readAsDataURL(file);
	});
}
