import { FlipHorizontal2 } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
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
export function AvatarAccessoryEditor({
	accessory,
	avatar,
	initialPlacement,
	onSave,
	onClose,
}: AvatarAccessoryEditorProps) {
	const { t } = useTranslation(["common", "user"]);
	const [placement, setPlacement] = React.useState(initialPlacement);
	const dragRef = React.useRef<{
		pointerId: number;
		startX: number;
		startY: number;
		from: AvatarAccessory.Placement;
	} | null>(null);

	const update = (changes: Partial<AvatarAccessory.Placement>) =>
		setPlacement((current) =>
			AvatarAccessory.clampPlacement({ ...current, ...changes }),
		);

	const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		dragRef.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			from: placement,
		};
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
		const drag = dragRef.current;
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
		dragRef.current = null;
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const step = event.shiftKey ? KEYBOARD_BIG_STEP : KEYBOARD_STEP;
		const moves: Record<string, Partial<AvatarAccessory.Placement>> = {
			ArrowLeft: { x: placement.x - step },
			ArrowRight: { x: placement.x + step },
			ArrowUp: { y: placement.y - step },
			ArrowDown: { y: placement.y + step },
		};
		const move = moves[event.key];
		if (!move) return;

		event.preventDefault();
		update(move);
	};

	return (
		<SendouDialog
			heading={t(`user:avatarAccessory.names.${accessory}`)}
			onClose={onClose}
			className={styles.dialog}
		>
			<div
				className={styles.stage}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move the accessory
				tabIndex={0}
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
					src={avatarUrl(avatar, "lg")}
					alt=""
					draggable={false}
					className={styles.image}
				/>
				<AccessoryLayer accessory={accessory} placement={placement} />
				<div className={styles.frame} />
			</div>
			<p className={styles.hint}>{t("user:avatarAccessory.dragHint")}</p>
			<div className={styles.controls}>
				<label className={styles.slider}>
					<span>{t("user:avatarAccessory.size")}</span>
					<input
						type="range"
						min={AvatarAccessory.MIN_WIDTH}
						max={AvatarAccessory.MAX_WIDTH}
						step={0.01}
						value={placement.width}
						onChange={(event) => update({ width: Number(event.target.value) })}
					/>
				</label>
				<label className={styles.slider}>
					<span>{t("user:avatarAccessory.rotation")}</span>
					<input
						type="range"
						min={-AvatarAccessory.MAX_ROTATION}
						max={AvatarAccessory.MAX_ROTATION}
						step={1}
						value={placement.rotation}
						onChange={(event) =>
							update({ rotation: Number(event.target.value) })
						}
					/>
				</label>
				<SendouButton
					variant="outlined"
					size="small"
					icon={<FlipHorizontal2 />}
					onClick={() => update({ flipped: !placement.flipped })}
				>
					{t("user:avatarAccessory.flip")}
				</SendouButton>
			</div>
			<div className={styles.footer}>
				<SendouButton
					variant="minimal"
					onClick={() =>
						setPlacement(AvatarAccessory.defaultPlacement(accessory))
					}
				>
					{t("common:actions.reset")}
				</SendouButton>
				<div className="stack horizontal sm">
					<SendouButton variant="outlined" onClick={onClose}>
						{t("common:actions.cancel")}
					</SendouButton>
					<SendouButton onClick={() => onSave(placement)}>
						{t("common:actions.save")}
					</SendouButton>
				</div>
			</div>
		</SendouDialog>
	);
}

/** The accessory's picture at `placement`, laid over an avatar filling the same positioned box. */
export function AccessoryLayer({
	accessory,
	placement,
}: {
	accessory: AvatarAccessory.AvatarAccessoryId;
	placement: AvatarAccessory.Placement;
}) {
	const box = AvatarAccessory.layerBox(accessory, placement);

	return (
		<img
			src={avatarAccessoryImageUrl(accessory)}
			alt=""
			draggable={false}
			className={styles.accessory}
			style={{
				left: `${box.left * 100}%`,
				top: `${box.top * 100}%`,
				width: `${box.width * 100}%`,
				height: `${box.height * 100}%`,
				transform: `rotate(${box.rotation}deg) scaleX(${box.flipped ? -1 : 1})`,
			}}
		/>
	);
}
