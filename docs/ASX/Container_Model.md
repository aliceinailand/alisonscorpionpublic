# ASX Container Model

## Overview
Containers are persistent workspace objects native to ASX's fs.js, wm.js, apps.js runtime. Every Container represents a bounded reasoning context with associated evidence and audit trail.

## Container Structure

```
Container
  ├─ Metadata
  │   ├─ ID (UUID)
  │   ├─ Created (timestamp)
  │   ├─ Modified (timestamp)
  │   └─ Type (evidence, audit, reasoning, etc.)
  ├─ State
  │   ├─ Contents (workspace objects)
  │   └─ Bindings (references to other containers)
  └─ Evidence Ledger
      ├─ Operation history (JSONL + SHA256)
      ├─ Deterministic replay capability
      └─ Immutable record (tamper-proof)
```

## User Interaction
Users interact with Alison Scorpion's desktop. Containers appear as workspace objects within that desktop environment (not external chat interface).

## Relationship to Evidence Ledger
Every Container operation is recorded in the Evidence Ledger, enabling deterministic replay of any Container state at any historical point in time.

## Related Concepts
- Evidence Ledger (immutable operation record)
- Deterministic replay (reproduce state from ledger)
- fs.js (file system runtime)
