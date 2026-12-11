// twin-of: Choice.tsx@4cfeaec29cea
import {
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";

/** A select of the designer's controls, its options given as values with their labels. */
export function Choice<Value extends SelectKey>(props: {
	label: string;
	value: Value;
	options: Array<{ value: Value; label: string }>;
	onChange: (value: Value) => void;
}) {
	return (
		<SendouSelect
			label={props.label}
			items={props.options.map((option) => ({ id: option.value, ...option }))}
			selectedKey={props.value}
			onSelectionChange={(key) => {
				const option = props.options.find(
					(candidate) => candidate.value === key,
				);
				if (option) props.onChange(option.value);
			}}
		>
			{(item) => <SendouSelectItem id={item.id}>{item.label}</SendouSelectItem>}
		</SendouSelect>
	);
}
