import { describe, expect, it, vi } from "vitest";
import {
  ArkiNamingLedger,
  ArkiNamingTransactionManager,
  decideNamingEvent,
  replayNamingLedger,
  serializeNamingLedger,
  type NamingLedgerRecord,
} from "../shared/arkiPersistentNaming";

function record(id: string, sequence: number): NamingLedgerRecord {
  return {
    recordId: id,
    sequence,
    recordedAt: "2026-12-05T00:00:00Z",
    decision: decideNamingEvent({
      predecessorIds: [],
      successorIds: [`SEM:${id}`],
    }),
    evidence: [
      {
        semanticId: `SEM:${id}`,
        featureId: `FEATURE:${id}`,
        context: ["ORIGINAL_CONTEXT"],
        operationHistory: ["ORIGINAL_OPERATION"],
      },
    ],
  };
}

describe("DELTA-005-H H4 adversarial tests", () => {
  it("H4-01: append must isolate nested evidence from external mutation", () => {
    const ledger = new ArkiNamingLedger();
    const input = record("R1", 1);

    ledger.append(input);

    (input.evidence[0].context as string[]).push("INJECTED");
    (input.evidence[0].operationHistory as string[]).push("INJECTED");

    const stored = ledger.snapshot()[0];

    expect(stored.evidence[0].context).toEqual(["ORIGINAL_CONTEXT"]);
    expect(stored.evidence[0].operationHistory).toEqual(["ORIGINAL_OPERATION"]);
  });

  it("H4-02: stage must isolate records from later external mutation", () => {
    const ledger = new ArkiNamingLedger();
    const manager = new ArkiNamingTransactionManager(ledger);
    const input = record("R1", 1);

    manager.begin("TX-H4-02");
    manager.stage(input);

    (input.evidence[0].context as string[]).push("INJECTED");

    manager.commit();

    expect(ledger.snapshot()[0].evidence[0].context)
      .toEqual(["ORIGINAL_CONTEXT"]);
  });

  it("H4-03: begin must not expose mutable internal staging state", () => {
    const ledger = new ArkiNamingLedger();
    const manager = new ArkiNamingTransactionManager(ledger);

    const opened = manager.begin("TX-H4-03");
    (opened.staged as NamingLedgerRecord[]).push(record("INJECTED", 1));

    expect(manager.current()?.staged).toHaveLength(0);
  });

  it("H4-04: commit must be atomic when an intermediate append fails", () => {
    const ledger = new ArkiNamingLedger();
    const manager = new ArkiNamingTransactionManager(ledger);

    vi.spyOn(ledger, "appendBatch").mockImplementation(() => {
      throw new Error("INJECTED_BATCH_FAILURE");
    });

    manager.begin("TX-H4-04");
    manager.stage(record("R1", 1));
    manager.stage(record("R2", 2));

    try {
      expect(() => manager.commit()).toThrow("INJECTED_BATCH_FAILURE");
      expect(ledger.snapshot()).toHaveLength(0);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("H5-E: appendBatch must publish nothing when a later record is invalid", () => {
    const ledger = new ArkiNamingLedger();

    const valid = record("R1", 1);
    const invalid = record("R2", 3);

    expect(() => ledger.appendBatch([valid, invalid]))
      .toThrow("ARKI_NAMING_SEQUENCE_VIOLATION");

    expect(ledger.snapshot()).toHaveLength(0);

    const published = ledger.append(record("R3", 1));

    expect(published.recordId).toBe("R3");
    expect(published.sequence).toBe(1);
    expect(ledger.snapshot()).toHaveLength(1);
    expect(ledger.snapshot()[0].recordId).toBe("R3");
  });

  it("H4-05: replay must reject unknown naming event types", () => {
    const ledger = new ArkiNamingLedger();
    ledger.append(record("R1", 1));

    const parsed = JSON.parse(serializeNamingLedger(ledger));
    parsed.records[0].decision.event = "ALIEN_EVENT";

    expect(() => replayNamingLedger(JSON.stringify(parsed))).toThrow();
  });
});
