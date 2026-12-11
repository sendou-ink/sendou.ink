// twin-of: Dropzone.tsx@c404409e9ef6
import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import styles from "./Dropzone.module.css";

type DropzoneProps = {
	"aria-describedby"?: string;
	"aria-invalid"?: "true" | "false";
	"aria-errormessage"?: string;
	/** Id of the file input, for an outside `<label for>`. */
	id?: string;
	accept: string;
	disabled?: boolean;
	/** The prompt, typically wrapping its "choose a file" part in {@link DropzoneAction}. */
	children: JSX.Element;
} & (
	| { multiple?: false; onFile: (file: File) => void }
	| { multiple: true; onFiles: (files: File[]) => void }
);

/** Drop target for one file (or several) that also opens the file picker when clicked; the file input inside is the accessible path. */
export function Dropzone(props: DropzoneProps) {
	const [isDraggingOver, setIsDraggingOver] = createSignal(false);

	const pick = (fileList: FileList | null | undefined) => {
		const files = Array.from(fileList ?? []);
		if (props.multiple) {
			if (files.length > 0) props.onFiles(files);
		} else if (files[0]) {
			props.onFile(files[0]);
		}
	};

	return (
		<label
			class={[
				styles.dropzone,
				{
					[styles.over]: isDraggingOver(),
					[styles.disabled]: props.disabled,
				},
			]}
			onDragOver={(event) => {
				if (props.disabled) return;
				event.preventDefault();
				setIsDraggingOver(true);
			}}
			onDragLeave={(event) => {
				if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
					return;
				}
				setIsDraggingOver(false);
			}}
			onDrop={(event) => {
				if (props.disabled) return;
				event.preventDefault();
				setIsDraggingOver(false);
				pick(event.dataTransfer?.files);
			}}
		>
			{props.children}
			<input
				id={props.id}
				type="file"
				accept={props.accept}
				multiple={props.multiple}
				class={styles.input}
				disabled={props.disabled}
				aria-describedby={props["aria-describedby"]}
				aria-invalid={props["aria-invalid"]}
				aria-errormessage={props["aria-errormessage"]}
				onChange={(event) => {
					pick(event.currentTarget.files);
					event.currentTarget.value = "";
				}}
			/>
		</label>
	);
}

/** The "choose a file" part of a {@link Dropzone} prompt. */
export function DropzoneAction(props: { children?: JSX.Element }) {
	return <span class={styles.action}>{props.children}</span>;
}
