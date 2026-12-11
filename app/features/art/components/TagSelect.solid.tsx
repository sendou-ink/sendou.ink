// twin-of: TagSelect.tsx@84c4d465c9a4
import { omit } from "solid-js";
import {
	SendouSelect,
	SendouSelectItem,
	type SendouSelectProps,
} from "~/components/elements/Select";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./TagSelect.module.css";

type Tag = { id: number; name: string };

interface TagSelectProps
	extends Omit<SendouSelectProps<Tag>, "items" | "children"> {
	tags: Array<Tag>;
}

export function TagSelect(props: TagSelectProps) {
	const { t } = useTranslation(["art"]);
	const rest = omit(props, "tags", "popoverClassName");

	return (
		<SendouSelect
			items={props.tags}
			placeholder={t("art:forms.tags.placeholder")}
			search={{ placeholder: t("art:forms.tags.search.placeholder") }}
			aria-label={t("art:forms.tags.placeholder")}
			popoverClassName={[styles.popover, props.popoverClassName]
				.filter(Boolean)
				.join(" ")}
			{...rest}
		>
			{(tag: Tag) => (
				<SendouSelectItem id={tag.name}>{tag.name}</SendouSelectItem>
			)}
		</SendouSelect>
	);
}
