import { describe, expect, test } from "vitest";
import { FlowGraph } from "./min-cut";

describe("FlowGraph.minCut", () => {
	test("cuts the cheapest edge of a chain", () => {
		// source → 0 → 1 → 2 → sink, the link between 1 and 2 being the weakest
		const graph = new FlowGraph(3);
		graph.addTerminals(0, 10, 0);
		graph.addEdge(0, 1, 5, 5);
		graph.addEdge(1, 2, 1, 1);
		graph.addTerminals(2, 0, 10);

		expect([...graph.minCut()]).toEqual([1, 1, 0]);
	});

	test("puts a node with a stronger pull to the sink on its side", () => {
		const graph = new FlowGraph(2);
		graph.addTerminals(0, 3, 1);
		graph.addTerminals(1, 1, 3);
		graph.addEdge(0, 1, 0.5, 0.5);

		expect([...graph.minCut()]).toEqual([1, 0]);
	});
});
