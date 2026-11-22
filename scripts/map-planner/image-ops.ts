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
export function neighboursOf(i: number, width: number, height: number) {
	const x = i % width;
	const neighbours: number[] = [];
	if (x > 0) neighbours.push(i - 1);
	if (x < width - 1) neighbours.push(i + 1);
	if (i >= width) neighbours.push(i - width);
	if (i < width * (height - 1)) neighbours.push(i + width);
	return neighbours;
}
