// twin-of: SoundsTab.tsx@ddd29f719d4c
import { For } from "solid-js";
import { Volume2 } from "~/components/icons/lucide";
import {
	soundEnabledPersisted,
	soundVolumePersisted,
} from "~/features/chat/chat-persisted";
import * as Sounds from "~/features/chat/core/Sounds";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	usePersistedMapState,
	usePersistedState,
} from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import styles from "./SoundsTab.module.css";

export function SoundsTab() {
	const isHydrated = useHydrated();

	return (
		<div class="stack md">
			{isHydrated() ? <SoundSlider /> : null}
			{isHydrated() ? <SoundCheckboxes /> : null}
		</div>
	);
}

function SoundCheckboxes() {
	const { t } = useTranslation(["settings"]);

	const sounds = () => [
		{ code: "sq_like", name: t("settings:sounds.likeReceived") },
		{ code: "sq_ready-check", name: t("settings:sounds.readyCheckStarted") },
		{ code: "sq_match", name: t("settings:sounds.matchStarted") },
		{
			code: "tournament_match",
			name: t("settings:sounds.tournamentMatchStarted"),
		},
	];

	const soundEnabled = usePersistedMapState(soundEnabledPersisted);
	const isEnabled = (code: string) =>
		soundEnabled()[code] ?? soundEnabledPersisted.default;

	const toggleSound = (code: string) =>
		PersistedState.writeMapEntry(soundEnabledPersisted, code, !isEnabled(code));

	return (
		<div class="stack sm">
			<For each={sounds()} keyed={(sound) => sound.code}>
				{(sound) => (
					<div>
						<label class="stack horizontal xs items-center">
							<input
								type="checkbox"
								checked={isEnabled(sound().code)}
								onChange={() => toggleSound(sound().code)}
							/>
							{sound().name}
						</label>
					</div>
				)}
			</For>
		</div>
	);
}

function SoundSlider() {
	const [volume, setVolume] = usePersistedState(soundVolumePersisted);

	const changeVolume = (event: Event & { currentTarget: HTMLInputElement }) =>
		setVolume(Math.floor(Number.parseFloat(event.currentTarget.value)));

	const previewVolume = () => Sounds.playIgnoringSetting("sq_like");

	return (
		<div class="stack horizontal xs items-center">
			<Volume2 class={styles.volumeSliderIcon} />
			<input
				class={styles.volumeSliderInput}
				type="range"
				value={volume()}
				onInput={changeVolume}
				onTouchEnd={previewVolume}
				onMouseUp={previewVolume}
			/>
		</div>
	);
}
