// Small operations on images as flat arrays of width × height values, shared
// by the map scripts.

/** Box blur in place, rows then columns, edges clamped. */
export function boxBlur(
	values: Float32Array | Float64Array,
	width: number,
	height: number,
	radius: number,
) {
	const line = new Float64Array(Math.max(width, height));
	const pass = (
		length: number,
		lines: number,
		lineStride: number,
		alongStride: number,
	) => {
		for (let lineIndex = 0; lineIndex < lines; lineIndex++) {
			for (let along = 0; along < length; along++) {
				line[along] = values[lineIndex * lineStride + along * alongStride];
			}
			let sum = 0;
			for (let offset = -radius; offset <= radius; offset++) {
				sum += line[Math.min(Math.max(offset, 0), length - 1)];
			}
			for (let along = 0; along < length; along++) {
				values[lineIndex * lineStride + along * alongStride] =
					sum / (2 * radius + 1);
				sum +=
					line[Math.min(along + radius + 1, length - 1)] -
					line[Math.max(along - radius, 0)];
			}
		}
	};
	pass(width, height, width, 1);
	pass(height, width, 1, width);
}

/** Indices of the pixels left, right, above and below pixel `i` that are inside the image. */
function neighboursOf(i: number, width: number, height: number) {
	const x = i % width;
	const neighbours: number[] = [];
	if (x > 0) neighbours.push(i - 1);
	if (x < width - 1) neighbours.push(i + 1);
	if (i >= width) neighbours.push(i - width);
	if (i < width * (height - 1)) neighbours.push(i + width);
	return neighbours;
}

/** An image as raw pixels, `channels` bytes each, row by row. */
export interface RawImage {
	width: number;
	height: number;
	channels: number;
	data: Uint8Array;
}

/** The pixels of every 4-connected part of the mask. */
export function patches(mask: Uint8Array, width: number, height: number) {
	const seen = new Uint8Array(mask.length);
	const result: number[][] = [];
	for (let first = 0; first < mask.length; first++) {
		if (!mask[first] || seen[first]) continue;

		const patch: number[] = [];
		const stack = [first];
		seen[first] = 1;
		while (stack.length > 0) {
			const i = stack.pop()!;
			patch.push(i);
			for (const next of neighboursOf(i, width, height)) {
				if (mask[next] && !seen[next]) {
					seen[next] = 1;
					stack.push(next);
				}
			}
		}
		result.push(patch);
	}
	return result;
}

/** Square dilation (`value` 1) or erosion (`value` 0) by `radius`, rows then columns. */
export function morph(
	mask: Uint8Array,
	width: number,
	height: number,
	value: 0 | 1,
	radius: number,
) {
	/** Counts the pixels of `value` in a sliding window, outside the image counting as 0. */
	const pass = (
		source: Uint8Array,
		length: number,
		lines: number,
		lineStride: number,
		alongStride: number,
	) => {
		const result = new Uint8Array(source.length);
		const isValue = (line: number, along: number) =>
			along >= 0 &&
			along < length &&
			source[line * lineStride + along * alongStride] === value
				? 1
				: 0;
		for (let line = 0; line < lines; line++) {
			let count = 0;
			for (let along = -radius; along <= radius; along++) {
				count += isValue(line, along);
			}
			for (let along = 0; along < length; along++) {
				result[line * lineStride + along * alongStride] =
					count > 0 ? value : 1 - value;
				count +=
					isValue(line, along + radius + 1) - isValue(line, along - radius);
			}
		}
		return result;
	};

	const rows = pass(mask, width, height, width, 1);
	return pass(rows, height, width, 1, width);
}

/** Everything the backdrop around the image's border can't reach without crossing the barrier. */
export function fillEnclosed(
	barrier: Uint8Array,
	{ width, height }: Pick<RawImage, "width" | "height">,
) {
	const outside = new Uint8Array(width * height);
	const stack: number[] = [];
	const visit = (i: number) => {
		if (barrier[i] || outside[i]) return;
		outside[i] = 1;
		stack.push(i);
	};
	for (let x = 0; x < width; x++) {
		visit(x);
		visit((height - 1) * width + x);
	}
	for (let y = 0; y < height; y++) {
		visit(y * width);
		visit(y * width + width - 1);
	}
	while (stack.length > 0) {
		const i = stack.pop()!;
		const x = i % width;
		if (x > 0) visit(i - 1);
		if (x < width - 1) visit(i + 1);
		if (i >= width) visit(i - width);
		if (i < width * (height - 1)) visit(i + width);
	}

	const shape = new Uint8Array(width * height);
	for (let i = 0; i < shape.length; i++) shape[i] = outside[i] ? 0 : 1;
	return shape;
}
