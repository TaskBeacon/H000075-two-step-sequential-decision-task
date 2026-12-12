# Two-Step Sequential Decision Task

Browser-native companion to canonical
`T000075-two-step-sequential-decision-task`, implemented for the shared
`psyflow-web` runner.

The port preserves 50 practice trials with distinct symbols, three scored
blocks of 67, two timed F/J choices, participant-parity transition
counterbalancing, 70/30 common/rare transitions, four independent drifting
reward probabilities, reflecting 0.25-0.75 bounds, coin/zero outcomes,
timeout semantics, and previous-trial stay-analysis fields. The generated SVG
and PNG task assets are copied directly from the canonical local task.

Browser events and exported codes are software markers. The notify workflow expects
`TASKBEACON_ORG_DISPATCH_TOKEN` to have access to `TaskBeacon/psyflow-web`
with Contents read/write permission.

## Audit · 2026-12-13

Only completed decisions contribute to stay cells. The previous completed first-stage action carries across scored blocks and missed trials. A second-stage miss preserves the transition, with missing reward and stay. Every scheduled trial advances the four walks once. Empty cells and dependent indices remain missing. The exports include mapping_swapped, transition_trigger (50 or 51), both stage responses, subject_id and run_mode. Browser exports exclude instructions and breaks. Automated profiles contain 4 practice and 12 scored decisions.
