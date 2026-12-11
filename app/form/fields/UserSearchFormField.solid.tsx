// twin-of: UserSearchFormField.tsx@010be269d6d6
import { UserSearch } from "~/components/elements/UserSearch";
import type { FormFieldProps, UserSearchFieldOptions } from "../types";
import { ariaAttributes } from "../utils";
import {
	FormFieldMessages,
	SearchFormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";

type UserSearchFormFieldProps = FormFieldProps<"user-search"> &
	UserSearchFieldOptions & {
		value: number | null;
		onChange: (value: number | null) => void;
		disabled?: boolean;
	};

export function UserSearchFormField(props: UserSearchFormFieldProps) {
	const { translatedLabel } = useTranslatedTexts({
		label: () => props.label,
	});

	const aria = () =>
		ariaAttributes({
			name: props.name,
			error: props.error,
			bottomText: props.bottomText,
		});

	return (
		<SearchFormFieldWrapper>
			<UserSearch
				initialUserId={props.value ?? undefined}
				onChange={(user) => {
					props.onChange(user?.id ?? null);
					props.onUserSelected?.(user);
				}}
				onBlur={() => props.onBlur?.()}
				label={translatedLabel()}
				isRequired={props.required}
				isDisabled={props.disabled}
				aria-invalid={aria()["aria-invalid"]}
				aria-describedby={aria()["aria-describedby"]}
				aria-errormessage={aria()["aria-errormessage"]}
			/>
			<FormFieldMessages
				name={props.name}
				error={props.error}
				bottomText={props.bottomText}
			/>
		</SearchFormFieldWrapper>
	);
}
