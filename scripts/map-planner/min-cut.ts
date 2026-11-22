// Minimum s-t cut of a graph by maximum flow (Dinic's algorithm), for
// splitting the pixels near the map's border into map and backdrop at the
// cheapest boundary.

const EPSILON = 1e-9;

/** A graph of `nodeCount` nodes plus a source and a sink, see {@link FlowGraph.minCut}. */
export class FlowGraph {
	private readonly nodeCount: number;
	private readonly source: number;
	private readonly sink: number;
	private edgeCount = 0;
	private to = new Int32Array(1024);
	private capacity = new Float64Array(1024);
	private next = new Int32Array(1024);
	private readonly head: Int32Array;

	constructor(nodeCount: number) {
		this.nodeCount = nodeCount;
		this.source = nodeCount;
		this.sink = nodeCount + 1;
		this.head = new Int32Array(nodeCount + 2).fill(-1);
	}

	/** An edge carrying up to `forward` from `a` to `b` and `backward` from `b` to `a`. */
	addEdge(a: number, b: number, forward: number, backward: number) {
		this.push(a, b, forward);
		this.push(b, a, backward);
	}

	/** What cutting the node off the source (putting it on the sink's side) and off the sink costs. */
	addTerminals(node: number, sourceCapacity: number, sinkCapacity: number) {
		if (sourceCapacity > 0) this.addEdge(this.source, node, sourceCapacity, 0);
		if (sinkCapacity > 0) this.addEdge(node, this.sink, sinkCapacity, 0);
	}

	/** For every node, 1 when it stays on the source's side of the cheapest cut. */
	minCut(): Uint8Array {
		const level = new Int32Array(this.nodeCount + 2);
		const current = new Int32Array(this.nodeCount + 2);
		while (this.buildLevels(level)) {
			current.set(this.head);
			while (this.augment(level, current) > EPSILON) {
				// keep pushing flow along the level graph until it is blocked
			}
		}

		this.buildLevels(level);
		const side = new Uint8Array(this.nodeCount);
		for (let node = 0; node < this.nodeCount; node++) {
			side[node] = level[node] >= 0 ? 1 : 0;
		}
		return side;
	}

	private push(from: number, to: number, capacity: number) {
		if (this.edgeCount === this.to.length) this.grow();
		const edge = this.edgeCount++;
		this.to[edge] = to;
		this.capacity[edge] = capacity;
		this.next[edge] = this.head[from];
		this.head[from] = edge;
	}

	private grow() {
		const size = this.to.length * 2;
		const grown = <T extends Int32Array | Float64Array>(
			array: T,
			make: (length: number) => T,
		) => {
			const result = make(size);
			result.set(array);
			return result;
		};
		this.to = grown(this.to, (length) => new Int32Array(length));
		this.capacity = grown(this.capacity, (length) => new Float64Array(length));
		this.next = grown(this.next, (length) => new Int32Array(length));
	}

	/** Breadth-first distances from the source over edges with capacity left, `-1` unreachable. */
	private buildLevels(level: Int32Array) {
		level.fill(-1);
		level[this.source] = 0;
		const queue = new Int32Array(this.nodeCount + 2);
		let start = 0;
		let end = 0;
		queue[end++] = this.source;
		while (start < end) {
			const node = queue[start++];
			for (let edge = this.head[node]; edge !== -1; edge = this.next[edge]) {
				const target = this.to[edge];
				if (this.capacity[edge] > EPSILON && level[target] < 0) {
					level[target] = level[node] + 1;
					queue[end++] = target;
				}
			}
		}
		return level[this.sink] >= 0;
	}

	/** Pushes flow along one source to sink path of the level graph, returning how much. */
	private augment(level: Int32Array, current: Int32Array) {
		const path: number[] = [];
		let node = this.source;
		while (node !== this.sink) {
			let edge = current[node];
			while (
				edge !== -1 &&
				!(
					this.capacity[edge] > EPSILON &&
					level[this.to[edge]] === level[node] + 1
				)
			) {
				edge = this.next[edge];
			}
			current[node] = edge;

			if (edge === -1) {
				if (node === this.source) return 0;
				level[node] = -2;
				const back = path.pop()!;
				node = this.to[back ^ 1];
				current[node] = this.next[current[node]];
				continue;
			}
			path.push(edge);
			node = this.to[edge];
		}

		let flow = Number.POSITIVE_INFINITY;
		for (const edge of path) flow = Math.min(flow, this.capacity[edge]);
		for (const edge of path) {
			this.capacity[edge] -= flow;
			this.capacity[edge ^ 1] += flow;
		}
		return flow;
	}
}
