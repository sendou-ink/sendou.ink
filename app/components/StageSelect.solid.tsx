// twin-of: StageSelect.tsx@1740b281b856
import { createMemo, createSignal, omit } from "solid-js";
import {
	type SelectFieldAriaProps,
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";
import { StageImage } from "~/components/Image";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type { StageId } from "~/modules/in-game-lists/types";
import styles from "./StageSelect.module.css";

interface StageSelectProps<Clearable extends boolean | undefined = undefined>
	extends SelectFieldAriaProps {
	label?: string;
	value?: StageId | null;
	initialValue?: StageId;
	onChange?: (
		stageId: StageId | (Clearable extends true ? null : never),
	) => void;
	clearable?: Clearable;
	testId?: string;
	isRequired?: boolean;
	isDisabled?: boolean;
}

/**
 * A searchable select of the stages. The options are created when the select first opens: until then
 * only the selected one is, which is all a closed select shows.
 */
export function StageSelect<Clearable extends boolean | undefined = undefined>(
	props: StageSelectProps<Clearable>,
) {
	const { t } = useTranslation(["common", "game-misc"]);
	const triggerProps = omit(
		props as StageSelectProps<Clearable>,
		"label",
		"value",
		"initialValue",
		"onChange",
		"clearable",
		"testId",
		"isRequired",
		"isDisabled",
	);
	const isControlled = () => props.value !== undefined;
	const [uncontrolledKey, setUncontrolledKey] =
		createSeededSignal<StageId | null>(() => props.initialValue ?? null);
	const selectedKey = () =>
		isControlled() ? (props.value ?? null) : uncontrolledKey();
	const [hasOpened, setHasOpened] = createSignal(false);

	const stageItem = (id: StageId) => ({
		id,
		name: t(`game-misc:STAGE_${id}`),
	});
	const items = createMemo(() => {
		if (hasOpened()) return stageIds.map(stageItem);

		const selected = selectedKey();
		return selected === null ? [] : [stageItem(selected)];
	});

	const handleOnChange = (key: SelectKey | null) => {
		const stageId = key === null ? null : (Number(key) as StageId);
		if (!isControlled()) setUncontrolledKey(stageId);
		props.onChange?.(stageId as never);
	};

	return (
		<SendouSelect
			aria-label={
				!props.label && !props["aria-labelledby"]
					? t("common:forms.stageSearch.placeholder")
					: undefined
			}
			{...triggerProps}
			items={items()}
			label={props.label}
			placeholder={t("common:forms.stageSearch.placeholder")}
			search={{
				placeholder: t("common:forms.stageSearch.search.placeholder"),
			}}
			selectedKey={isControlled() ? props.value : undefined}
			defaultSelectedKey={
				isControlled() ? undefined : (props.initialValue as SelectKey)
			}
			onSelectionChange={handleOnChange}
			onOpenChange={(isOpen) => {
				if (isOpen) setHasOpened(true);
			}}
			clearable={props.clearable}
			data-testid={props.testId ?? "stage-select"}
			isRequired={props.isRequired}
			isDisabled={props.isDisabled}
		>
			{(item: { id: StageId; name: string }) => (
				<SendouSelectItem id={item.id} textValue={item.name}>
					<div class={styles.item}>
						<StageImage
							stageId={item.id}
							width={42}
							class={styles.stageImg}
							alt=""
						/>
						<span
							class={[styles.stageLabel, "truncate"]}
							data-testid={`stage-select-option-${item.name}`}
						>
							{item.name}
						</span>
					</div>
				</SendouSelectItem>
			)}
		</SendouSelect>
	);
}
