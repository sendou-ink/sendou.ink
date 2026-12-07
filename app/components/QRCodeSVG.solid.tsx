import { createMemo } from "solid-js";
import { qrcodegen } from "./qrcodegen.solid";

/** The Solid side of `qrcode.react`'s `QRCodeSVG` (default level, colors and no margin), rendering the same SVG. */
export function QRCodeSVG(props: {
	value: string;
	size: number;
	class?: string;
}) {
	const cells = createMemo((): boolean[][] => {
		const segments = qrcodegen.QrSegment.makeSegments(props.value);
		return qrcodegen.QrCode.encodeSegments(
			segments,
			qrcodegen.QrCode.Ecc.LOW,
			1,
			undefined,
			undefined,
			undefined,
		).getModules();
	});
	const numCells = () => cells().length;

	return (
		<svg
			height={props.size}
			width={props.size}
			viewBox={`0 0 ${numCells()} ${numCells()}`}
			role="img"
			class={props.class}
		>
			<path
				fill="#FFFFFF"
				d={`M0,0 h${numCells()}v${numCells()}H0z`}
				shape-rendering="crispEdges"
			/>
			<path
				fill="#000000"
				d={generatePath(cells())}
				shape-rendering="crispEdges"
			/>
		</svg>
	);
}

function generatePath(modules: boolean[][]) {
	const ops: string[] = [];
	for (const [y, row] of modules.entries()) {
		let start: number | null = null;
		for (const [x, cell] of row.entries()) {
			if (!cell && start !== null) {
				ops.push(`M${start} ${y}h${x - start}v1H${start}z`);
				start = null;
				continue;
			}
			if (x === row.length - 1) {
				if (!cell) continue;
				if (start === null) {
					ops.push(`M${x},${y} h1v1H${x}z`);
				} else {
					ops.push(`M${start},${y} h${x + 1 - start}v1H${start}z`);
				}
				continue;
			}
			if (cell && start === null) {
				start = x;
			}
		}
	}
	return ops.join("");
}
