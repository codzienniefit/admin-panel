import { describe, expect, it } from "vitest";
import { sendingMeta } from "./messageMeta";

const at = "2026-11-10T10:00:00.000Z";

// A message the backend has started to send stays a draft until it is done.
// The list and the editor say which of those drafts are not ordinary ones.
describe("sendingMeta", () => {
	it("says nothing for an ordinary draft, nor for a sent or archived message", () => {
		expect(sendingMeta({ status: "draft" })).toBeNull();
		expect(
			sendingMeta({ status: "draft", sendingStartedAtUtc: null }),
		).toBeNull();
		expect(
			sendingMeta({
				status: "sent",
				sendingStartedAtUtc: at,
				deliveryStartedAtUtc: at,
			}),
		).toBeNull();
		expect(
			sendingMeta({ status: "archived", sendingStartedAtUtc: at }),
		).toBeNull();
	});

	it("marks a draft being sent", () => {
		expect(sendingMeta({ status: "draft", sendingStartedAtUtc: at })).toEqual({
			label: "Wysyłanie…",
			tone: "amber",
		});
	});

	it("marks a draft whose delivery started and stopped: some people may have it", () => {
		expect(
			sendingMeta({
				status: "draft",
				sendingStartedAtUtc: at,
				deliveryStartedAtUtc: at,
			}),
		).toEqual({ label: "Wysyłka przerwana", tone: "red" });
		expect(sendingMeta({ status: "draft", deliveryStartedAtUtc: at })).toEqual({
			label: "Wysyłka przerwana",
			tone: "red",
		});
	});
});
