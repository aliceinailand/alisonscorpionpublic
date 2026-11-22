# Alison Scorpion (ASX) Architecture Documentation

This directory contains comprehensive documentation of the ASX system architecture, components, and operational frameworks.

## Core Concepts

- **[SV65H Gate](./SV65H_Gate.md)** — Deterministic verification framework (5-stage boolean logic)
- **[Container Model](./Container_Model.md)** — Persistent workspace objects with audit trails
- **[Evidence Ledger](./Evidence_Ledger.md)** — Immutable operation record (tamper-proof, cryptographically signed)

## Operational Frameworks

- **Phase H: Alignment Validation** — Automated testing of ASX gate integrity against 6 adversarial attacks
- **Phase I: Evidence Orchestration** — Multi-agent verification using petri framework
- **Fivehouse Method** — Three-axis document verification (documentary, testimonial, temporal)

## Key Principles

1. **Determinism:** Every decision provable via boolean logic, not probabilistic reasoning
2. **Evidence-Based:** All claims anchored to documents with dates and hierarchical priority
3. **Auditability:** Every operation recorded in Evidence Ledger with cryptographic verification
4. **Immutability:** Audit trail cannot be modified or deleted
5. **Transparent:** All logic exposed (no black-box neural networks in critical paths)

## For Developers

- Review SV65H_Gate.md to understand verification logic
- Review Evidence Ledger format for audit trail integration
- Review Container Model to understand workspace persistence

## For Auditors

- Evidence Ledger provides complete operation history
- Each entry is cryptographically chained
- Deterministic replay proves any historical state
- Phase H audit results capture baseline for regression testing

## Legal & Governance

ASX is designed for high-confidence legal reasoning where false positives can cost cases and false negatives can miss justified claims. All design decisions prioritize documentary evidence over probabilistic guessing.

---

**Last Updated:** 2026-11-22  
**Version:** 1.0 (Initial Public Release)
