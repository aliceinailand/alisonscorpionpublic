# ASX Evidence Ledger

## Overview
The Evidence Ledger is an immutable, tamper-proof record of every operation in Alison Scorpion. It serves as the foundation for audit trails, regression testing, and deterministic replay.

## Structure

**Format:** JSONL (JSON Lines)  
**Security:** SHA256 chaining (each entry hashes previous entry)  
**Guarantees:** Immutability, full ordering, deterministic replay

```json
{"timestamp":"2026-11-22T12:00:00Z","operation":"container_create","container_id":"abc123","inputs":{},"outputs":{},"hash":"sha256_of_prev_entry"}
{"timestamp":"2026-11-22T12:00:01Z","operation":"sv65h_gate_verify","container_id":"abc123","inputs":{"claim":"..."},"gate_result":"PASS","hash":"sha256_of_prev_entry"}
```

## Properties

- **Immutable:** Entries cannot be modified or deleted (cryptographic verification)
- **Ordered:** Strict temporal ordering (timestamps + sequence numbers)
- **Complete:** Every operation recorded (no gaps)
- **Auditable:** Any third party can verify chain integrity
- **Replayable:** Given ledger + initial state, can deterministically reproduce any point in time

## Use Cases

1. **Audit Trail:** Independent verification of all ASX operations
2. **Regression Testing:** Replay historical audit runs to detect regressions
3. **Deterministic Replay:** Reproduce Container state from any historical point
4. **Legal Evidence:** Cryptographic proof of operation sequence (useful in litigation)
5. **Governance:** Prove compliance with procedural rules

## Related Concepts
- Container Model (operations recorded per container)
- Phase H (audit baseline captured in ledger)
- Deterministic Replay (ledger enables exact reproduction)
