// twin-of: TeamSearchFormField.tsx@160f9be32f89
import { TeamSearch } from "~/components/elements/TeamSearch";
import type { FormFieldProps, TeamSearchFieldOptions } from "../types";
import { ariaAttributes } from "../utils";
import {
	FormFieldMessages,
	SearchFormFieldWrapper,
	useTranslatedTexts,
} from "./FormFieldWrapper";

type TeamSearchFormFieldProps = FormFieldProps<"team-search"> &
	TeamSearchFieldOptions & {
		onChange: (value: number | null) => void;
		disabled?: boolean;
	};

export function TeamSearchFormField(props: TeamSearchFormFieldProps) {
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
			<TeamSearch
				initialTeam={props.initialTeam}
				onChange={(team) => {
					props.onChange(team?.id ?? null);
					props.onTeamSelected?.(team);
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
