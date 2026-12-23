import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FlipHorizontal2 } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { avatarAccessoryImageUrl, avatarUrl } from "~/utils/urls";
import * as AvatarAccessory from "../core/AvatarAccessory";
import styles from "./AvatarAccessoryEditor.module.css";

const KEYBOARD_STEP = 0.01;
const KEYBOARD_BIG_STEP = 0.05;

interface AvatarAccessoryEditorProps {
	accessory: AvatarAccessory.AvatarAccessoryId;
	avatar: string;
	initialPlacement: AvatarAccessory.Placement;
	onSave: (placement: AvatarAccessory.Placement) => void;
	onClose: () => void;
}

/** Dialog for placing an accessory on the avatar: drag it around, resize, rotate and flip it. */
export function AvatarAccessoryEditor(props: AvatarAccessoryEditorProps) {
	const { t } = useTranslation(["common", "user"]);
	const [placement, setPlacement] = createSeededSignal(
		() => props.initialPlacement,
	);
	let drag: {
		pointerId: number;
		startX: number;
		startY: number;
		from: AvatarAccessory.Placement;
	} | null = null;

	const update = (changes: Partial<AvatarAccessory.Placement>) =>
		setPlacement((current) =>
			AvatarAccessory.clampPlacement({ ...current, ...changes }),
		);

	const handlePointerDown = (
		event: PointerEvent & { currentTarget: HTMLDivElement },
	) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		drag = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			from: placement(),
		};
	};

	const handlePointerMove = (
		event: PointerEvent & { currentTarget: HTMLDivElement },
	) => {
		if (!drag || drag.pointerId !== event.pointerId) return;

		const stage = event.currentTarget.getBoundingClientRect();
		setPlacement(
			AvatarAccessory.clampPlacement({
				...drag.from,
				x: drag.from.x + (event.clientX - drag.startX) / stage.width,
				y: drag.from.y + (event.clientY - drag.startY) / stage.height,
			}),
		);
	};

	const handlePointerEnd = () => {
		drag = null;
	};

	const handleKeyDown = (event: KeyboardEvent) => {
		const step = event.shiftKey ? KEYBOARD_BIG_STEP : KEYBOARD_STEP;
		const current = placement();
		const moves: Record<string, Partial<AvatarAccessory.Placement>> = {
			ArrowLeft: { x: current.x - step },
			ArrowRight: { x: current.x + step },
			ArrowUp: { y: current.y - step },
			ArrowDown: { y: current.y + step },
		};
		const move = moves[event.key];
		if (!move) return;

		event.preventDefault();
		update(move);
	};

	return (
		<SendouDialog
			heading={t(`user:avatarAccessory.names.${props.accessory}`)}
			onClose={props.onClose}
			class={styles.dialog}
		>
			<div
				class={styles.stage}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the stage is moved with the arrow keys, an application region
				tabindex={0}
				role="application"
				aria-label={t("user:avatarAccessory.stageLabel")}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerEnd}
				onPointerCancel={handlePointerEnd}
				onKeyDown={handleKeyDown}
				data-testid="avatar-accessory-stage"
			>
				<img
					src={avatarUrl(props.avatar, "lg")}
					alt=""
					draggable={false}
					class={styles.image}
				/>
				<AccessoryLayer accessory={props.accessory} placement={placement()} />
				<div class={styles.frame} />
			</div>
			<p class={styles.hint}>{t("user:avatarAccessory.dragHint")}</p>
			<div class={styles.controls}>
				<label class={styles.slider}>
					<span>{t("user:avatarAccessory.size")}</span>
					<input
						type="range"
						min={AvatarAccessory.MIN_WIDTH}
						max={AvatarAccessory.MAX_WIDTH}
						step={0.01}
						value={placement().width}
						onInput={(event) =>
							update({ width: Number(event.currentTarget.value) })
						}
					/>
				</label>
				<label class={styles.slider}>
					<span>{t("user:avatarAccessory.rotation")}</span>
					<input
						type="range"
						min={-AvatarAccessory.MAX_ROTATION}
						max={AvatarAccessory.MAX_ROTATION}
						step={1}
						value={placement().rotation}
						onInput={(event) =>
							update({ rotation: Number(event.currentTarget.value) })
						}
					/>
				</label>
				<SendouButton
					variant="outlined"
					size="small"
					icon={<FlipHorizontal2 />}
					onClick={() => update({ flipped: !placement().flipped })}
				>
					{t("user:avatarAccessory.flip")}
				</SendouButton>
			</div>
			<div class={styles.footer}>
				<SendouButton
					variant="minimal"
					onClick={() =>
						setPlacement(AvatarAccessory.defaultPlacement(props.accessory))
					}
				>
					{t("common:actions.reset")}
				</SendouButton>
				<div class="stack horizontal sm">
					<SendouButton variant="outlined" onClick={props.onClose}>
						{t("common:actions.cancel")}
					</SendouButton>
					<SendouButton onClick={() => props.onSave(placement())}>
						{t("common:actions.save")}
					</SendouButton>
				</div>
			</div>
		</SendouDialog>
	);
}

/** The accessory's picture at `placement`, laid over an avatar filling the same positioned box. */
export function AccessoryLayer(props: {
	accessory: AvatarAccessory.AvatarAccessoryId;
	placement: AvatarAccessory.Placement;
}) {
	const box = () => AvatarAccessory.layerBox(props.accessory, props.placement);

	return (
		<img
			src={avatarAccessoryImageUrl(props.accessory)}
			alt=""
			draggable={false}
			class={styles.accessory}
			style={{
				left: `${box().left * 100}%`,
				top: `${box().top * 100}%`,
				width: `${box().width * 100}%`,
				height: `${box().height * 100}%`,
				transform: `rotate(${box().rotation}deg) scaleX(${box().flipped ? -1 : 1})`,
			}}
		/>
	);
}
