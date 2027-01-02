import { describe, expect, test, vi } from "vitest";
import * as DailyCounterRepository from "../DailyCounterRepository.server";
import * as DailyCounters from "./DailyCounters.server";

const DAY = Temporal.PlainDate.from("2026-12-16");
const PREVIOUS_DAY = Temporal.PlainDate.from("2026-12-15");
const NEXT_DAY = Temporal.PlainDate.from("2026-12-17");

describe("DailyCounters.flush", () => {
	test("adds the counts to the ones already stored", async () => {
		DailyCounters.increment("views:/a", DAY);
		DailyCounters.increment("views:/a", DAY);
		DailyCounters.increment("views:/b", DAY);
		await DailyCounters.flush();

		DailyCounters.increment("views:/a", DAY);
		await DailyCounters.flush();

		expect(await DailyCounterRepository.findCountsByDay("2026-12-16")).toEqual({
			"views:/a": 3,
			"views:/b": 1,
		});
	});

	test("stores each count under the day it happened on", async () => {
		DailyCounters.increment("views:/a", DAY);
		DailyCounters.increment("views:/a", NEXT_DAY);
		await DailyCounters.flush();

		expect(await DailyCounterRepository.findCountsByDay("2026-12-16")).toEqual({
			"views:/a": 1,
		});
		expect(await DailyCounterRepository.findCountsByDay("2026-12-17")).toEqual({
			"views:/a": 1,
		});
	});

	test("counts a user once a day, also across flushes", async () => {
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		DailyCounters.incrementUnique("users:/a", 2, DAY);
		await DailyCounters.flush();

		DailyCounters.incrementUnique("users:/a", 1, DAY);
		DailyCounters.incrementUnique("users:/a", 3, DAY);
		await DailyCounters.flush();

		expect(await DailyCounterRepository.findCountsByDay("2026-12-16")).toEqual({
			"users:/a": 3,
		});
	});

	test("counts a user again on another day and towards another key", async () => {
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		DailyCounters.incrementUnique("users:/b", 1, DAY);
		DailyCounters.incrementUnique("users:/a", 1, NEXT_DAY);
		await DailyCounters.flush();

		expect(await DailyCounterRepository.findCountsByDay("2026-12-16")).toEqual({
			"users:/a": 1,
			"users:/b": 1,
		});
		expect(await DailyCounterRepository.findCountsByDay("2026-12-17")).toEqual({
			"users:/a": 1,
		});
	});

	test("deleting the visitors before a day lets earlier days count them again but keeps the day's own", async () => {
		DailyCounters.incrementUnique("users:/a", 1, PREVIOUS_DAY);
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		await DailyCounters.flush();

		await DailyCounterRepository.deleteVisitorsBefore("2026-12-16");
		DailyCounters.incrementUnique("users:/a", 1, PREVIOUS_DAY);
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		await DailyCounters.flush();

		expect(await DailyCounterRepository.findCountsByDay("2026-12-15")).toEqual({
			"users:/a": 2,
		});
		expect(await DailyCounterRepository.findCountsByDay("2026-12-16")).toEqual({
			"users:/a": 1,
		});
	});

	test("keeps the counts of a failed flush for the next one", async () => {
		DailyCounters.increment("views:/a", DAY);
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		vi.spyOn(DailyCounterRepository, "add").mockRejectedValueOnce(
			new Error("database is locked"),
		);
		await expect(DailyCounters.flush()).rejects.toThrow("database is locked");

		DailyCounters.increment("views:/a", DAY);
		DailyCounters.incrementUnique("users:/a", 1, DAY);
		await DailyCounters.flush();

		expect(await DailyCounterRepository.findCountsByDay("2026-12-16")).toEqual({
			"views:/a": 2,
			"users:/a": 1,
		});
	});
});
