// twin-of: TournamentSearchFormField.tsx@d5ff7fcf603c
import {
	TournamentSearch,
	type TournamentSearchItem,
} from "~/components/elements/TournamentSearch";
import type { FormFieldProps } from "../types";
import { ariaAttributes } from "../utils";
import {
	FormFieldMessages,
	SearchFormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";

type TournamentSearchFormFieldProps = FormFieldProps<"tournament-search"> & {
	value: number | null;
	onChange: (value: number | null) => void;
	onTournamentSelected?: (tournament: TournamentSearchItem | null) => void;
	pastOnly?: boolean;
	disabled?: boolean;
};

export function TournamentSearchFormField(
	props: TournamentSearchFormFieldProps,
) {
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
			<TournamentSearch
				initialTournamentId={props.value ?? undefined}
				pastOnly={props.pastOnly}
				onChange={(tournament) => {
					props.onChange(tournament?.id ?? null);
					props.onTournamentSelected?.(tournament);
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
