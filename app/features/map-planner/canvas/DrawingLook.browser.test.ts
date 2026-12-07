import { describe, expect, test } from "vitest";
import * as PlanDocument from "../core/PlanDocument";
import * as DrawingLook from "./DrawingLook";

describe("DrawingLook.createNode", () => {
	test.each(["stroke", "arrow", "line", "rectangle", "ellipse"] as const)(
		"gives a %s round caps, which dotted lines are drawn with",
		(type) => {
			const drawing = {
				id: "drawing",
				type,
				color: "#ffffff",
				size: "M",
				lineStyle: "dotted",
				points: [
					[0, 0],
					[100, 100],
				],
				from: [0, 0],
				to: [100, 100],
			} as PlanDocument.LinedDrawing;
			const node = DrawingLook.createNode(drawing);
			DrawingLook.update(
				node,
				drawing,
				PlanDocument.empty({ stageId: 0, mode: "SZ" }),
			);

			expect(node.lineCap()).toBe("round");
			expect(node.dashEnabled()).toBe(true);
		},
	);
});
