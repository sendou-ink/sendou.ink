// twin-of: ArtTagsFormField.tsx@7fafdcd27f49
import { createSignal, createUniqueId, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { X } from "~/components/icons/lucide";
import type { CustomFieldRenderProps } from "~/form";
import {
	FormFieldGroup,
	FormFieldWrapper,
} from "~/form/fields/FormFieldWrapper";
import { ariaAttributes, labelId } from "~/form/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { ART } from "../art-constants";
import styles from "./ArtTagsFormField.module.css";
import { TagSelect } from "./TagSelect";

export type ArtTag = { name?: string; id?: number };

type ArtTagsFormFieldProps = Omit<CustomFieldRenderProps<ArtTag[]>, "name"> & {
	existingTags: Array<{ id: number; name: string }>;
};

// NOTE: a tag added by another user while this form is open will crash on submit
export function ArtTagsFormField(props: ArtTagsFormFieldProps) {
	const id = createUniqueId();
	const { t } = useTranslation(["art", "common"]);
	const [creationMode, setCreationMode] = createSignal(false);
	const [newTagValue, setNewTagValue] = createSignal("");
	const ariaInvalid = () =>
		ariaAttributes({
			name: "tags",
			error: props.error,
		})["aria-invalid"];

	const handleAddNewTag = () => {
		const normalizedNewTagValue = newTagValue()
			.trim()
			.replace(/\s\s+/g, " ")
			.toLowerCase();

		if (
			normalizedNewTagValue.length === 0 ||
			normalizedNewTagValue.length > ART.TAG_MAX_LENGTH
		) {
			return;
		}

		const alreadyCreatedTag = props.existingTags.find(
			(tag) => tag.name === normalizedNewTagValue,
		);

		if (alreadyCreatedTag) {
			props.onChange([...props.value, alreadyCreatedTag]);
		} else if (props.value.every((tag) => tag.name !== normalizedNewTagValue)) {
			props.onChange([...props.value, { name: normalizedNewTagValue }]);
		}

		setNewTagValue("");
		setCreationMode(false);
	};

	return (
		<FormFieldWrapper
			id={id}
			name="tags"
			label={t("art:forms.tags.title")}
			error={props.error}
			isGroup
		>
			<FormFieldGroup
				labelledBy={labelId(id)}
				name="tags"
				error={props.error}
				class="stack xs"
			>
				{props.value.length >= ART.TAGS_MAX_LENGTH ? (
					<div class="text-sm text-warning">
						{t("art:forms.tags.maxReached")}
					</div>
				) : creationMode() ? (
					<>
						<div class="stack horizontal sm items-center">
							<input
								placeholder={t("art:forms.tags.addNew.placeholder")}
								value={newTagValue()}
								aria-labelledby={labelId(id)}
								aria-invalid={ariaInvalid()}
								onInput={(e) => setNewTagValue(e.currentTarget.value)}
								onKeyDown={(event) => {
									if (event.code === "Enter") {
										handleAddNewTag();
									}
								}}
							/>
							<SendouButton
								size="small"
								variant="outlined"
								class={styles.addButton}
								onClick={handleAddNewTag}
							>
								{t("common:actions.add")}
							</SendouButton>
						</div>
						<div class="text-xs text-lighter">
							<SendouButton
								variant="minimal"
								class={styles.switcherButton}
								onClick={() => setCreationMode(false)}
							>
								{t("art:forms.tags.selectFromExisting")}
							</SendouButton>
						</div>
					</>
				) : (
					<>
						{/* recreated on select to empty the combobox */}
						<For each={[props.value.length]}>
							{() => (
								<TagSelect
									tags={props.existingTags}
									aria-invalid={ariaInvalid()}
									disabledKeys={props.value
										.map((tag) => tag.id)
										.filter((tagId) => tagId !== undefined)}
									onSelectionChange={(tagName) =>
										props.onChange([
											...props.value,
											props.existingTags.find((tag) => tag.name === tagName)!,
										])
									}
								/>
							)}
						</For>
						<div class="stack horizontal xs items-center text-xs text-lighter">
							{t("art:forms.tags.cantFindExisting")}
							<SendouButton
								variant="minimal"
								class={styles.switcherButton}
								onClick={() => setCreationMode(true)}
							>
								{t("art:forms.tags.addNew")}
							</SendouButton>
						</div>
					</>
				)}
				{props.value.length > 0 ? (
					<div class="text-sm stack sm flex-wrap horizontal">
						<For each={props.value} keyed={(tag) => tag.name}>
							{(tag) => (
								<div class="stack horizontal xs items-center">
									{tag().name}
									<SendouButton
										icon={<X />}
										size="miniscule"
										variant="minimal-destructive"
										onClick={() =>
											props.onChange(
												props.value.filter((it) => it.name !== tag().name),
											)
										}
									/>
								</div>
							)}
						</For>
					</div>
				) : null}
			</FormFieldGroup>
		</FormFieldWrapper>
	);
}
