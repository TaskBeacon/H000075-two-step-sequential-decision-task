# Transfer Note

## Canonical Source

- Local task: `T000075-two-step-sequential-decision-task`
- Web task: `H000075-two-step-sequential-decision-task`

## Exact Alignment

- Task identity, instructions, F/J mapping, stage order, deadlines, outcomes,
  trial counts, block counts, card-position randomization, 70/30 transition
  logic, Gaussian reward drift, reflecting boundaries, counterbalancing, and
  reduced trial fields.
- Practice and scored controllers remain independent; the scored controller
  persists across all three scored blocks.
- First-stage timeout skips transition and second choice. Second-stage timeout
  does not sample reward. Every scheduled trial advances the reward walk.

## Intentional Web Differences

- Serial triggers are represented as browser events.
- Fullscreen, cursor policy, form collection, force quit, and downloads are
  owned by the shared `psyflow-web` application shell.

## Framework Change

`mountTaskApp` now passes collected subject data to `buildTrials(subjectData)`.
This backward-compatible runtime seam lets this task preserve participant-ID
counterbalancing without task-local form or browser code.
