export const ARKI_NAMING_EVENTS = [
  "PRESERVE", "REMAP", "SPLIT", "MERGE", "NEW", "DELETED", "AMBIGUOUS",
] as const;

export type ArkiNamingEvent = typeof ARKI_NAMING_EVENTS[number];
export type ArkiSemanticId = string;
export type ArkiFeatureId = string;

export interface NamingEvidence {
  semanticId?: ArkiSemanticId;
  featureId?: ArkiFeatureId;
  role?: string;
  context?: readonly string[];
  operationHistory?: readonly string[];
  geometrySignature?: string;
  topologySignature?: string;
  tolerance?: number;
}

export interface NamingCandidate {
  successorId: string;
  evidence: NamingEvidence;
  score: number;
}

export interface NamingDecision {
  event: ArkiNamingEvent;
  predecessorIds: readonly string[];
  successorIds: readonly string[];
  confidence: number;
  committed: boolean;
  reason: string;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function cloneStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every(validString)) {
    throw new Error(`ARKI_NAMING_INVALID_${field}`);
  }
  return [...value];
}

function cloneEvidence(value: unknown): NamingEvidence {
  if (!isObject(value)) throw new Error("ARKI_NAMING_INVALID_EVIDENCE");

  const result: NamingEvidence = {};

  for (const key of ["semanticId", "featureId", "role", "geometrySignature", "topologySignature"] as const) {
    const item = value[key];
    if (item !== undefined) {
      if (typeof item !== "string") throw new Error("ARKI_NAMING_INVALID_EVIDENCE");
      result[key] = item;
    }
  }

  for (const key of ["context", "operationHistory"] as const) {
    const item = value[key];
    if (item !== undefined) result[key] = cloneStringArray(item, "EVIDENCE");
  }

  if (value.tolerance !== undefined) {
    if (typeof value.tolerance !== "number" || !Number.isFinite(value.tolerance) || value.tolerance < 0) {
      throw new Error("ARKI_NAMING_INVALID_EVIDENCE");
    }
    result.tolerance = value.tolerance;
  }

  return result;
}

function cloneDecision(value: unknown): NamingDecision {
  if (!isObject(value)) throw new Error("ARKI_NAMING_INVALID_DECISION");

  if (!(ARKI_NAMING_EVENTS as readonly unknown[]).includes(value.event)) {
    throw new Error("ARKI_NAMING_INVALID_DECISION");
  }

  if (
    typeof value.confidence !== "number" ||
    !Number.isFinite(value.confidence) ||
    value.confidence < 0 ||
    value.confidence > 1 ||
    typeof value.committed !== "boolean" ||
    typeof value.reason !== "string"
  ) {
    throw new Error("ARKI_NAMING_INVALID_DECISION");
  }

  return {
    event: value.event as ArkiNamingEvent,
    predecessorIds: cloneStringArray(value.predecessorIds, "DECISION"),
    successorIds: cloneStringArray(value.successorIds, "DECISION"),
    confidence: value.confidence,
    committed: value.committed,
    reason: value.reason,
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

export function decideNamingEvent(input: {
  predecessorIds: readonly string[];
  successorIds: readonly string[];
  candidates?: readonly NamingCandidate[];
  explicitLineage?: "SPLIT" | "MERGE";
  confidenceThreshold?: number;
}): NamingDecision {
  const p = [...input.predecessorIds], s = [...input.successorIds];
  const threshold = input.confidenceThreshold ?? 0.85;

  if (input.explicitLineage === "SPLIT" && p.length === 1 && s.length > 1)
    return { event: "SPLIT", predecessorIds: p, successorIds: s, confidence: 1, committed: true, reason: "explicit ARKI lineage" };

  if (input.explicitLineage === "MERGE" && p.length > 1 && s.length === 1)
    return { event: "MERGE", predecessorIds: p, successorIds: s, confidence: 1, committed: true, reason: "explicit ARKI lineage" };

  if (p.length === 0 && s.length > 0)
    return { event: "NEW", predecessorIds: p, successorIds: s, confidence: 1, committed: true, reason: "no predecessor" };

  if (p.length > 0 && s.length === 0)
    return { event: "DELETED", predecessorIds: p, successorIds: s, confidence: 1, committed: true, reason: "no successor" };

  const ranked = [...(input.candidates ?? [])].sort((a, b) => b.score - a.score);

  if (p.length === 1 && s.length === 1 && ranked.length) {
    const best = clamp(ranked[0].score), second = ranked[1]?.score ?? -1;
    if (best >= threshold && best - second >= 0.1)
      return { event: "PRESERVE", predecessorIds: p, successorIds: s, confidence: best, committed: true, reason: "unique high-confidence evidence" };
  }

  return {
    event: "AMBIGUOUS",
    predecessorIds: p,
    successorIds: s,
    confidence: ranked[0] ? clamp(ranked[0].score) : 0,
    committed: false,
    reason: "insufficient or competing evidence; fail closed",
  };
}

export function assertNamingCommitAllowed(decision: NamingDecision): void {
  if (!decision || decision.event === "AMBIGUOUS" || !decision.committed)
    throw new Error("ARKI_NAMING_FAIL_CLOSED");

  if (!(ARKI_NAMING_EVENTS as readonly unknown[]).includes(decision.event))
    throw new Error("ARKI_NAMING_INVALID_DECISION");
}

export interface NamingLedgerRecord {
  recordId: string;
  sequence: number;
  recordedAt: string;
  decision: NamingDecision;
  evidence: readonly NamingEvidence[];
}

function cloneRecord(value: unknown): NamingLedgerRecord {
  if (!isObject(value)) throw new Error("ARKI_NAMING_PERSISTENCE_INVALID_RECORD");

  if (
    !validString(value.recordId) ||
    !Number.isSafeInteger(value.sequence) ||
    (value.sequence as number) < 1 ||
    !validString(value.recordedAt) ||
    !Array.isArray(value.evidence)
  ) {
    throw new Error("ARKI_NAMING_PERSISTENCE_INVALID_RECORD");
  }

  const decision = cloneDecision(value.decision);
  assertNamingCommitAllowed(decision);

  return {
    recordId: value.recordId,
    sequence: value.sequence as number,
    recordedAt: value.recordedAt,
    decision,
    evidence: value.evidence.map(cloneEvidence),
  };
}

export class ArkiNamingLedger {
  private readonly records: NamingLedgerRecord[] = [];

  append(record: NamingLedgerRecord): NamingLedgerRecord {
    return this.appendBatch([record])[0];
  }

  appendBatch(records: readonly NamingLedgerRecord[]): readonly NamingLedgerRecord[] {
    if (!Array.isArray(records)) throw new Error("ARKI_NAMING_INVALID_BATCH");

    const prepared = records.map(cloneRecord);
    const knownIds = new Set(this.records.map((r) => r.recordId));
    let expected = this.records.length + 1;

    for (const record of prepared) {
      if (knownIds.has(record.recordId))
        throw new Error("ARKI_NAMING_DUPLICATE_RECORD");

      if (record.sequence !== expected)
        throw new Error("ARKI_NAMING_SEQUENCE_VIOLATION");

      knownIds.add(record.recordId);
      expected += 1;
    }

    const frozen = prepared.map((record) => deepFreeze(record));
    this.records.push(...frozen);
    return Object.freeze([...frozen]);
  }

  snapshot(): readonly NamingLedgerRecord[] {
    return Object.freeze([...this.records]);
  }
}

export interface AgkGeometryEvidenceEnvelope {
  schema: "ARKI_AGK_GEOMETRY_EVIDENCE_V1";
  authority: "AGK_OCCT";
  operationId: string;
  revision: number;
  producedAt: string;
  predecessors: readonly string[];
  successors: readonly string[];
  featureId?: string;
  role?: string;
  operationHistory?: readonly string[];
  geometrySignatures?: readonly string[];
  topologySignatures?: readonly string[];
}

export function validateAgkGeometryEvidenceEnvelope(value: AgkGeometryEvidenceEnvelope): void {
  if (!isObject(value)) throw new Error("ARKI_NAMING_UNTRUSTED_GEOMETRY_EVIDENCE");

  if (value.schema !== "ARKI_AGK_GEOMETRY_EVIDENCE_V1" || value.authority !== "AGK_OCCT")
    throw new Error("ARKI_NAMING_UNTRUSTED_GEOMETRY_EVIDENCE");

  if (
    !validString(value.operationId) ||
    !Number.isSafeInteger(value.revision) ||
    (value.revision as number) < 1 ||
    !validString(value.producedAt)
  ) {
    throw new Error("ARKI_NAMING_INVALID_GEOMETRY_EVIDENCE");
  }

  const predecessors = cloneStringArray(value.predecessors, "GEOMETRY_EVIDENCE");
  const successors = cloneStringArray(value.successors, "GEOMETRY_EVIDENCE");

  if (predecessors.length === 0 && successors.length === 0)
    throw new Error("ARKI_NAMING_EMPTY_GEOMETRY_EVIDENCE");

  for (const key of ["featureId", "role"] as const) {
    if (value[key] !== undefined && typeof value[key] !== "string")
      throw new Error("ARKI_NAMING_INVALID_GEOMETRY_EVIDENCE");
  }

  for (const key of ["operationHistory", "geometrySignatures", "topologySignatures"] as const) {
    if (value[key] !== undefined) cloneStringArray(value[key], "GEOMETRY_EVIDENCE");
  }
}

export function evidenceFromAgkEnvelope(e: AgkGeometryEvidenceEnvelope): NamingEvidence {
  validateAgkGeometryEvidenceEnvelope(e);

  return {
    featureId: e.featureId,
    role: e.role,
    operationHistory: e.operationHistory ? [...e.operationHistory] : undefined,
    geometrySignature: e.geometrySignatures?.join("|"),
    topologySignature: e.topologySignatures?.join("|"),
  };
}

export interface NamingTransaction {
  transactionId: string;
  baseSequence: number;
  staged: readonly NamingLedgerRecord[];
  state: "OPEN" | "COMMITTED" | "ROLLED_BACK";
}

function transactionView(tx: NamingTransaction): NamingTransaction {
  return {
    transactionId: tx.transactionId,
    baseSequence: tx.baseSequence,
    staged: tx.staged.map((record) => cloneRecord(record)),
    state: tx.state,
  };
}

export class ArkiNamingTransactionManager {
  private tx?: NamingTransaction;

  constructor(private readonly ledger: ArkiNamingLedger) {}

  begin(transactionId: string): NamingTransaction {
    if (!validString(transactionId)) throw new Error("ARKI_NAMING_INVALID_TRANSACTION");
    if (this.tx?.state === "OPEN") throw new Error("ARKI_NAMING_TRANSACTION_ALREADY_OPEN");

    this.tx = {
      transactionId,
      baseSequence: this.ledger.snapshot().length,
      staged: [],
      state: "OPEN",
    };

    return transactionView(this.tx);
  }

  stage(record: NamingLedgerRecord): void {
    if (!this.tx || this.tx.state !== "OPEN")
      throw new Error("ARKI_NAMING_NO_OPEN_TRANSACTION");

    const isolated = deepFreeze(cloneRecord(record));

    if (this.tx.staged.some((r) => r.recordId === isolated.recordId))
      throw new Error("ARKI_NAMING_DUPLICATE_RECORD");

    this.tx = {
      ...this.tx,
      staged: [...this.tx.staged, isolated],
    };
  }

  commit(): readonly NamingLedgerRecord[] {
    if (!this.tx || this.tx.state !== "OPEN")
      throw new Error("ARKI_NAMING_NO_OPEN_TRANSACTION");

    const base = this.ledger.snapshot().length;

    if (this.tx.baseSequence !== base)
      throw new Error("ARKI_NAMING_TRANSACTION_STALE_BASE");

    const staged = this.tx.staged;

    const published = this.ledger.appendBatch(staged);

    this.tx = { ...this.tx, state: "COMMITTED" };
    return published;
  }

  rollback(): void {
    if (!this.tx || this.tx.state !== "OPEN")
      throw new Error("ARKI_NAMING_NO_OPEN_TRANSACTION");

    this.tx = { ...this.tx, staged: [], state: "ROLLED_BACK" };
  }

  current(): NamingTransaction | undefined {
    return this.tx ? transactionView(this.tx) : undefined;
  }
}

export interface NamingLedgerSnapshotV1 {
  schema: "ARKI_NAMING_LEDGER_V1";
  records: readonly NamingLedgerRecord[];
}

export function serializeNamingLedger(ledger: ArkiNamingLedger): string {
  return JSON.stringify({
    schema: "ARKI_NAMING_LEDGER_V1",
    records: ledger.snapshot(),
  } satisfies NamingLedgerSnapshotV1);
}

export function replayNamingLedger(serialized: string): ArkiNamingLedger {
  let parsed: unknown;

  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("ARKI_NAMING_PERSISTENCE_INVALID_JSON");
  }

  if (!isObject(parsed) || parsed.schema !== "ARKI_NAMING_LEDGER_V1" || !Array.isArray(parsed.records))
    throw new Error("ARKI_NAMING_PERSISTENCE_INVALID_SCHEMA");

  const prepared = parsed.records.map((record) => cloneRecord(record));
  const ledger = new ArkiNamingLedger();
  ledger.appendBatch(prepared);

  return ledger;
}
