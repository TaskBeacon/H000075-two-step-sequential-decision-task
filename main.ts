import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial,
  type ReducedTrialRow
} from "psyflow-web";
import { TwoStepController } from "./src/controller";
import { runTrial } from "./src/run_trial";
import {
  counterbalanceGroup,
  makePlans,
  summarize,
  type TrialPlan
} from "./src/utils";

type Settings = TaskSettings & Record<string, unknown>;
const TASK_ID = "H000075-two-step-sequential-decision-task";

async function loadText(url: URL, label: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${label}`);
  return response.text();
}

function waitScreen(
  stimBank: StimBank,
  id: string,
  stimId: string,
  index: number,
  values?: (rows: ReducedTrialRow[]) => Record<string, unknown>
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: id,
    block_id: id,
    trial_index: index,
    condition: id
  });
  trial.excludeFromReduced();
  const unit = trial.unit(id).addStim(
    values
      ? (_snapshot, runtime) =>
          stimBank.get_and_format(stimId, values(runtime.getReducedRows()))
      : stimBank.get(stimId)
  );
  set_trial_context(unit, {
    trial_id: id,
    phase: id,
    valid_keys: ["space"],
    block_id: id,
    condition_id: id,
    task_factors: { stage: id },
    stim_id: stimId
  });
  unit.waitAndContinue({ keys: ["space"] });
  return trial.build();
}

function controller(
  settings: Settings,
  seed: number,
  mappingSwapped: boolean
) {
  if (Math.abs(Number(settings.common_transition_probability) + Number(settings.rare_transition_probability) - 1) > 1e-9)
    throw new Error("Transition probabilities must sum to one");
  return new TwoStepController({
    seed,
    mapping_swapped: mappingSwapped,
    common_probability: Number(settings.common_transition_probability),
    reward_walk_sd: Number(settings.reward_random_walk_sd),
    reward_lower: Number(settings.reward_probability_lower),
    reward_upper: Number(settings.reward_probability_upper),
    initial_probabilities: (settings.initial_reward_probabilities as number[]).map(
      Number
    )
  });
}

function compileTrial(
  settings: Settings,
  stimBank: StimBank,
  plan: TrialPlan,
  blockId: string,
  taskController: TwoStepController
) {
  const trial = new TrialBuilder({
    trial_id: next_trial_id(),
    block_id: blockId,
    trial_index: plan.trial_index_in_block,
    condition: plan.condition
  });
  runTrial(trial, plan, {
    settings,
    stimBank,
    controller: taskController
  });
  return trial.build();
}

export function buildTrials(
  settings: Settings,
  stimBank: StimBank,
  subjectData: Record<string, string | number>
) {
  reset_trial_counter();
  const seed = Number(settings.random_seed ?? 75075);
  const group = counterbalanceGroup(subjectData.subject_id ?? seed, seed);
  const practiceController = controller(settings, seed + 1, group === 1);
  const scoredController = controller(settings, seed + 100, group === 1);
  const trials: CompiledTrial[] = [
    waitScreen(stimBank, "instruction", "instruction", -2)
  ];

  const practicePlans = makePlans({
    count: Number(settings.practice_trials ?? 50),
    practice: true,
    seed,
    block_index: -1
  });
  trials.push(
    ...practicePlans.map((plan) =>
      compileTrial(settings, stimBank, plan, "practice", practiceController)
    ),
    waitScreen(stimBank, "practice_summary", "practice_summary", -1)
  );

  const scoredBlocks = Number(settings.scored_blocks ?? 3);
  const trialsPerBlock = Number(settings.trials_per_scored_block ?? 67);
  for (let blockIndex = 0; blockIndex < scoredBlocks; blockIndex += 1) {
    const plans = makePlans({
      count: trialsPerBlock,
      practice: false,
      seed,
      block_index: blockIndex,
      global_offset: blockIndex * trialsPerBlock
    });
    trials.push(
      ...plans.map((plan) =>
        compileTrial(
          settings,
          stimBank,
          plan,
          `scored_${blockIndex + 1}`,
          scoredController
        )
      )
    );
    if (blockIndex < scoredBlocks - 1) {
      trials.push(
        waitScreen(
          stimBank,
          `block_break_${blockIndex + 1}`,
          "block_break",
          blockIndex,
          () => ({
            block_num: blockIndex + 1,
            total_blocks: scoredBlocks,
            total_reward: scoredController.totalReward
          })
        )
      );
    }
  }

  trials.push(
    waitScreen(stimBank, "good_bye", "good_bye", 9999, (rows) => {
      const result = summarize(rows);
      const percent = (value: number | null) => value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
      return {
        total_reward: result.total_reward,
        reward_rate: percent(result.reward_rate),
        common_rate: percent(result.common_transition_rate),
        stage1_response: percent(result.stage1_response_rate),
        stage2_completion: percent(result.stage2_completion_rate)
      };
    })
  );
  return trials;
}

export async function main(root: HTMLElement) {
  const yamlText = await loadText(
    new URL("./config/config.yaml", import.meta.url),
    "./config/config.yaml"
  );
  const parsed = parsePsyflowConfig(yamlText, import.meta.url);
  const settings = TaskSettings.from_dict(parsed.task_config) as Settings;
  settings.triggers = parsed.trigger_config;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: "Two-Step Sequential Decision Task",
    task_description:
      "Browser companion for canonical T000075 classic two-step task.",
    settings,
    subInfo: new SubInfo(parsed.subform_config),
    stimBank,
    buildTrials: (subjectData) =>
      buildTrials(settings, stimBank, subjectData)
  });
}

export default main;
