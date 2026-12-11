// twin-of: SearchSelect.tsx@ae31be0d75ae
import type { JSX } from "@solidjs/web";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { smallImageUrl } from "~/utils/urls";
import styles from "./SearchSelect.module.css";
import {
	type SelectFieldAriaProps,
	SendouSelect,
	SendouSelectItem,
} from "./Select";
import type { EntitySearch } from "./useEntitySearch";

const PLACEHOLDER_TEXTS = {
	addressSearch: {
		placeholder: "common:forms.addressSearch.placeholder",
		noResults: "common:forms.addressSearch.noResults",
		unavailable: "common:forms.addressSearch.unavailable",
	},
	organizationSearch: {
		placeholder: "common:forms.organizationSearch.placeholder",
		noResults: "common:forms.organizationSearch.noResults",
	},
	teamSearch: {
		placeholder: "common:forms.teamSearch.placeholder",
		noResults: "common:forms.teamSearch.noResults",
	},
	tournamentSearch: {
		placeholder: "common:forms.tournamentSearch.placeholder",
		noResults: "common:forms.tournamentSearch.noResults",
	},
	userSearch: {
		placeholder: "common:forms.userSearch.placeholder",
		noResults: "common:forms.userSearch.noResults",
	},
} as const;

type PlaceholderId = "PLACEHOLDER" | "NO_RESULTS" | "UNAVAILABLE";

/** Field props the entity search components (`UserSearch`, `TeamSearch`, ...) pass straight through. */
export interface SearchSelectFieldProps extends SelectFieldAriaProps {
	name?: string;
	label?: string;
	isRequired?: boolean;
	isDisabled?: boolean;
	class?: string;
	onBlur?: () => void;
	"data-testid"?: string;
}

interface SearchSelectProps<TItem extends { id: number; name: string }>
	extends SearchSelectFieldProps {
	ariaLabel: string;
	inputTestId: string;
	inputClassName?: string;
	i18nKey: keyof typeof PLACEHOLDER_TEXTS;
	search: EntitySearch<TItem>;
	buttonRef?: (element: HTMLButtonElement) => void;
	renderItem: (item: TItem) => JSX.Element;
}

/** Presentational autocomplete select for the entity searches (`UserSearch` etc.); `search` comes from `useEntitySearch`. */
export function SearchSelect<TItem extends { id: number; name: string }>(
	props: SearchSelectProps<TItem>,
) {
	return (
		<SendouSelect
			name={props.name}
			label={props.label}
			labelRequired={props.isRequired}
			isRequired={props.isRequired}
			isDisabled={props.isDisabled}
			class={props.class}
			onBlur={props.onBlur}
			data-testid={props["data-testid"]}
			selectedKey={props.search.selectedKey()}
			onSelectionChange={(key) => {
				if (key !== null) {
					props.search.onSelectionChange(Number(key));
				}
			}}
			onOpenChange={props.search.onOpenChange}
			aria-label={props.ariaLabel}
			aria-labelledby={props["aria-labelledby"]}
			aria-describedby={props["aria-describedby"]}
			aria-invalid={props["aria-invalid"]}
			aria-errormessage={props["aria-errormessage"]}
			searchInputValue={props.search.filterText()}
			onSearchInputChange={props.search.setFilterText}
			search={{
				testId: props.inputTestId,
				inputClassName: props.inputClassName ?? "",
			}}
			triggerRef={props.buttonRef}
			popoverClassName={styles.popover}
			items={props.search.items()}
		>
			{(item: ReturnType<EntitySearch<TItem>["items"]>[number]) =>
				typeof item.id === "string" ? (
					<PlaceholderItem id={item.id} i18nKey={props.i18nKey} />
				) : (
					props.renderItem(item as TItem)
				)
			}
		</SendouSelect>
	);
}

function PlaceholderItem(props: {
	id: PlaceholderId;
	i18nKey: keyof typeof PLACEHOLDER_TEXTS;
}) {
	const { t } = useTranslation(["common"]);

	const text = () => {
		const texts = PLACEHOLDER_TEXTS[props.i18nKey];
		if (props.id === "PLACEHOLDER") return t(texts.placeholder);
		if (props.id === "UNAVAILABLE" && "unavailable" in texts) {
			return t(texts.unavailable);
		}
		return t(texts.noResults);
	};

	return (
		<SendouSelectItem
			id={props.id}
			textValue="PLACEHOLDER"
			isDisabled
			class={styles.placeholder}
		>
			{text()}
		</SendouSelectItem>
	);
}

/** One `SearchSelect` result; `SearchSelectItemAdditionalText` is the muted second line, hidden in the trigger. */
export function SearchSelectItem(props: {
	id: number;
	textValue: string;
	testId: string;
	leading?: JSX.Element;
	/** The text takes the item's full width instead of a name's, e.g. for an address. */
	isWide?: boolean;
	/** Shown instead of the item's texts once it is the selection, e.g. an address over the place's name. */
	triggerText?: string;
	children: JSX.Element;
}) {
	return (
		<SendouSelectItem
			id={props.id}
			textValue={props.textValue}
			class={`${styles.item} truncate`}
			data-testid={props.testId}
		>
			{props.leading}
			<div
				class={[
					styles.itemTextsContainer,
					{ [styles.itemTextsContainerWide]: !!props.isWide },
				]}
			>
				{props.triggerText ? (
					<>
						<span class={styles.triggerText}>{props.triggerText}</span>
						<div class={styles.listTexts}>{props.children}</div>
					</>
				) : (
					props.children
				)}
			</div>
		</SendouSelectItem>
	);
}

export function SearchSelectItemLogo(props: { src: string }) {
	return <img src={smallImageUrl(props.src)} alt="" class={styles.logo} />;
}

export function SearchSelectItemAdditionalText(props: {
	children: JSX.Element;
}) {
	return <div class={styles.itemAdditionalText}>{props.children}</div>;
}
