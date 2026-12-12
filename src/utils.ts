import { PythonRandom, type ReducedTrialRow } from "psyflow-web";
import type { FirstAction, SecondAction } from "./controller";

export interface TrialPlan {
  condition: "sequential_decision";
  condition_id: "sequential_decision";
  is_practice: boolean;
  trial_index_in_block: number;
  global_trial_index: number;
  asset_prefix: "" | "practice_";
  first_order: [FirstAction, FirstAction];
  pink_order: [SecondAction, SecondAction];
  blue_order: [SecondAction, SecondAction];
}

export function counterbalanceGroup(
  subjectId: string | number,
  seed: number
): number {
  const digits = String(subjectId).replace(/\D/g, "");
  return Number(digits || Math.trunc(seed)) % 2;
}

export function makePlans(options: {
  count: number;
  practice: boolean;
  seed: number;
  block_index: number;
  global_offset?: number;
}): TrialPlan[] {
  const rng = new PythonRandom(
    Math.trunc(options.seed) +
      Math.trunc(options.block_index) * 1009 +
      (options.practice ? 17 : 71)
  );
  const plans: TrialPlan[] = [];
  for (let index = 0; index < Math.trunc(options.count); index += 1) {
    const first = rng.shuffle<FirstAction>(["stage1_a", "stage1_b"]);
    const pink = rng.shuffle<SecondAction>(["pink_1", "pink_2"]);
    const blue = rng.shuffle<SecondAction>(["blue_1", "blue_2"]);
    plans.push({
      condition: "sequential_decision",
      condition_id: "sequential_decision",
      is_practice: options.practice,
      trial_index_in_block: index,
      global_trial_index: Number(options.global_offset ?? 0) + index,
      asset_prefix: options.practice ? "practice_" : "",
      first_order: [first[0], first[1]],
      pink_order: [pink[0], pink[1]],
      blue_order: [blue[0], blue[1]]
    });
  }
  return plans;
}

function mean(rows: ReducedTrialRow[], field: string): number | null {
  const values = rows
    .filter(row => row[field] != null && row[field] !== "")
    .map((row) => Number(row[field]))
    .filter((value) => Number.isFinite(value));
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
}

export function summarize(rows: ReducedTrialRow[]) {
  const scored = rows.filter((row) => row.is_practice === false);
  const completed = scored.filter(
    (row) => row.rewarded === true || row.rewarded === false
  );
  const transitions = scored.filter(
    (row) => row.transition_type === "common" || row.transition_type === "rare"
  );
  const cells: Record<string, number | null> = {};
  for (const [transitionCode, transitionType] of [
    ["C", "common"],
    ["R", "rare"]
  ] as const) {
    for (const [rewardCode, rewarded] of [
      ["R", true],
      ["U", false]
    ] as const) {
      const items = completed.filter(
        (row) =>
          row.previous_transition_type === transitionType &&
          row.previous_rewarded === rewarded &&
          (row.stay === true || row.stay === false)
      );
      cells[`stay_${transitionCode}${rewardCode}`] = items.length
        ? items.filter((row) => row.stay === true).length / items.length
        : null;
    }
  }
  const cr = cells.stay_CR;
  const cu = cells.stay_CU;
  const rr = cells.stay_RR;
  const ru = cells.stay_RU;
  const full = cr !== null && cu !== null && rr !== null && ru !== null;
  return {
    stage1_response_rate: scored.length
      ? scored.filter((row) => row.stage1_timeout !== true).length / scored.length
      : null,
    stage2_completion_rate: scored.length ? completed.length / scored.length : null,
    common_transition_rate: transitions.length
      ? transitions.filter((row) => row.transition_type === "common").length /
        transitions.length
      : null,
    reward_rate: completed.length
      ? completed.filter((row) => row.rewarded === true).length / completed.length
      : null,
    stage1_rt: mean(scored, "stage1_rt"),
    stage2_rt: mean(completed, "stage2_rt"),
    total_reward: completed.filter((row) => row.rewarded === true).length,
    ...cells,
    model_based_index: full ? cr - cu - rr + ru : null,
    model_free_index: full ? (cr + rr) / 2 - (cu + ru) / 2 : null
  };
}
