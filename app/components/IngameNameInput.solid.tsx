// twin-of: IngameNameInput.tsx@d2a7d3b98d34
import { createSignal, flush } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Languages } from "~/components/icons/lucide";
import {
	IN_GAME_NAME_CHARACTER_CATEGORIES,
	IN_GAME_NAME_MAX_LENGTH,
	inGameNameLength,
	sanitizeInGameName,
} from "~/features/user-page/in-game-name";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./IngameNameInput.module.css";

interface IngameNameInputProps {
	value: string;
	onChange: (value: string) => void;
	onBlur?: () => void;
	id?: string;
	name?: string;
	disabled?: boolean;
	placeholder?: string;
	"aria-invalid"?: "true" | "false";
	"aria-describedby"?: string;
	"aria-errormessage"?: string;
	"aria-required"?: "true" | "false";
}

export function IngameNameInput(props: IngameNameInputProps) {
	const { t } = useTranslation(["forms"]);
	const [isPickerOpen, setIsPickerOpen] = createSignal(false);

	let input: HTMLInputElement | undefined;
	// where a picked character goes, the end of the value until the user moves the caret
	let selection: { start: number; end: number } | undefined;

	const rememberSelection = () => {
		if (!input) return;

		selection = {
			start: input.selectionStart ?? props.value.length,
			end: input.selectionEnd ?? props.value.length,
		};
	};

	const placeCaret = (caret: number) => {
		input?.focus();
		input?.setSelectionRange(caret, caret);
	};

	const handleInput = (
		event: InputEvent & { currentTarget: HTMLInputElement },
	) => {
		const target = event.currentTarget;
		const raw = target.value;
		const cleaned = sanitizeInGameName(raw);

		if (cleaned !== raw) {
			const caret = target.selectionStart ?? cleaned.length;
			target.value = cleaned;
			placeCaret(
				Math.max(
					0,
					Math.min(cleaned.length, caret - (raw.length - cleaned.length)),
				),
			);
		}

		props.onChange(cleaned);
		rememberSelection();
	};

	const insertCharacter = (character: string) => {
		const { start, end } = selection ?? {
			start: props.value.length,
			end: props.value.length,
		};
		const before = props.value.slice(0, start);
		const after = props.value.slice(end);

		if (
			inGameNameLength(before + after) + inGameNameLength(character) >
			IN_GAME_NAME_MAX_LENGTH
		) {
			return;
		}

		const caret = before.length + character.length;
		selection = { start: caret, end: caret };
		props.onChange(before + character + after);
		flush();
		placeCaret(caret);
	};

	return (
		<div class={styles.root}>
			<div class={styles.inputRow}>
				<input
					ref={input}
					id={props.id}
					name={props.name}
					type="text"
					value={props.value}
					disabled={props.disabled}
					placeholder={props.placeholder}
					maxlength={IN_GAME_NAME_MAX_LENGTH}
					autocomplete="off"
					spellcheck="false"
					onInput={handleInput}
					onBlur={() => props.onBlur?.()}
					onSelect={rememberSelection}
					onKeyUp={rememberSelection}
					onMouseUp={rememberSelection}
					aria-invalid={props["aria-invalid"]}
					aria-describedby={props["aria-describedby"]}
					aria-errormessage={props["aria-errormessage"]}
					aria-required={props["aria-required"]}
				/>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Languages />}
					isDisabled={props.disabled}
					aria-label={t("forms:inGameName.addCharacter")}
					aria-expanded={isPickerOpen() ? "true" : "false"}
					onClick={() => setIsPickerOpen((open) => !open)}
				/>
			</div>
			{isPickerOpen() ? (
				<SendouTabs class={styles.picker}>
					<SendouTabList>
						{IN_GAME_NAME_CHARACTER_CATEGORIES.map((category) => (
							<SendouTab id={category.id}>{t(category.label)}</SendouTab>
						))}
					</SendouTabList>
					{IN_GAME_NAME_CHARACTER_CATEGORIES.map((category) => (
						<SendouTabPanel id={category.id}>
							<div class={styles.grid}>
								{category.characters.map((character) => (
									<button
										type="button"
										class={styles.glyph}
										onMouseDown={(event) => event.preventDefault()}
										onClick={() => insertCharacter(character)}
									>
										{character}
									</button>
								))}
							</div>
						</SendouTabPanel>
					))}
				</SendouTabs>
			) : null}
		</div>
	);
}
