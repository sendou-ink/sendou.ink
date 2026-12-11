// twin-of: FormErrors.tsx@0b2cc2dd36f8
import { For, Show } from "solid-js";
import type { Namespace } from "~/modules/i18n/resources.server";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./FormErrors.module.css";

/** `errors` are what the action returned (React read them through `useActionData`), translation keys of `namespace`. */
export function FormErrors(props: {
	namespace: Namespace;
	errors?: string[] | null;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<Show when={props.errors && props.errors.length > 0}>
			<div class={styles.container}>
				<h4>{t("common:forms.errors.title")}:</h4>
				<ol>
					<For each={props.errors ?? []}>
						{(error) => <li>{t(`${props.namespace}:${error}` as any)}</li>}
					</For>
				</ol>
			</div>
		</Show>
	);
}
