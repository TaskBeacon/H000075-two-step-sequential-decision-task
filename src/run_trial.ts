import {
  set_trial_context,
  type StimBank,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";
import {
  TwoStepController,
  type FirstAction,
  type RewardResult,
  type SecondAction,
  type TransitionResult
} from "./controller";
import type { TrialPlan } from "./utils";

type Settings = TaskSettings & Record<string, unknown>;

const responseOf = (snapshot: TrialSnapshot, unit: string) => {
  const value = snapshot.units[unit]?.response;
  return typeof value === "string" && value ? value : null;
};

const duration = (settings: Settings, key: string, fallback: number) => {
  const value = Number(settings[key]);
  return Number.isFinite(value) ? value : fallback;
};

const triggerMap = (settings: Settings) => {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers?.map && typeof triggers.map === "object")
    ? triggers.map
    : triggers) as Record<string, number>;
};

const cardAsset = (name: string) =>
  new URL(`../assets/cards/${name}.png`, import.meta.url).href;

export function runTrial(
  trial: TrialBuilder,
  plan: TrialPlan,
  options: {
    settings: Settings;
    stimBank: StimBank;
    controller: TwoStepController;
  }
) {
  const { settings, stimBank, controller } = options;
  const triggers = triggerMap(settings);
  const leftKey = String(settings.left_key ?? "f");
  const rightKey = String(settings.right_key ?? "j");
  const keys = [leftKey, rightKey];
  let transitionCache: TransitionResult | null | undefined;
  let rewardCache: RewardResult | null | undefined;
  let preProbabilities: Record<string, number> | null = null;

  Object.entries({
    ...plan, phase: "sequential_decision", subject_id: settings.subject_id,
    run_mode: settings.preview_mode === "demo" ? "demo" : "human",
    block_idx: plan.is_practice ? -1 : Number(String(trial.block_id).split("_")[1]) - 1,
    mapping_swapped: controller.mappingSwapped,
    stage1_left_action: plan.first_order[0], stage1_right_action: plan.first_order[1],
    pink_left_action: plan.pink_order[0], pink_right_action: plan.pink_order[1],
    blue_left_action: plan.blue_order[0], blue_right_action: plan.blue_order[1]
  }).forEach(
    ([key, value]) => trial.setTrialState(key, value)
  );

  const context = (
    unit: any,
    phase: string,
    deadline: number,
    validKeys: string[],
    stimId: any,
    extra: Record<string, unknown> = {}
  ) =>
    set_trial_context(unit, {
      trial_id: trial.trial_id,
      phase,
      deadline_s: deadline,
      valid_keys: validKeys,
      block_id: trial.block_id,
      condition_id: plan.condition_id,
      task_factors: { ...plan, stage: phase, ...extra },
      stim_id: stimId
    });

  const firstActionFor = (snapshot: TrialSnapshot): FirstAction | null => {
    const response = responseOf(snapshot, "stage1_choice");
    if (!keys.includes(String(response))) return null;
    return plan.first_order[response === leftKey ? 0 : 1];
  };

  const transitionFor = (
    snapshot: TrialSnapshot
  ): TransitionResult | null => {
    if (transitionCache !== undefined) return transitionCache;
    const firstAction = firstActionFor(snapshot);
    transitionCache = firstAction ? controller.transition(firstAction) : null;
    return transitionCache;
  };

  const secondOrderFor = (
    snapshot: TrialSnapshot
  ): [SecondAction, SecondAction] | null => {
    const transition = transitionFor(snapshot);
    if (!transition) return null;
    return transition.second_state === "pink"
      ? plan.pink_order
      : plan.blue_order;
  };

  const secondActionFor = (snapshot: TrialSnapshot): SecondAction | null => {
    const response = responseOf(snapshot, "stage2_choice");
    const order = secondOrderFor(snapshot);
    if (!order || !keys.includes(String(response))) return null;
    return order[response === leftKey ? 0 : 1];
  };

  const rewardFor = (snapshot: TrialSnapshot): RewardResult | null => {
    if (rewardCache !== undefined) return rewardCache;
    const secondAction = secondActionFor(snapshot);
    rewardCache = secondAction ? controller.reward(secondAction) : null;
    return rewardCache;
  };

  const fixationDuration = duration(settings, "fixation_duration", 0.5);
  const fixation = trial.unit("fixation").addStim(() => {
    preProbabilities ??= controller.snapshot();
    return stimBank.get("fixation");
  });
  context(fixation, "fixation", fixationDuration, [], "fixation");
  fixation
    .show({ duration: fixationDuration, onset_trigger: triggers.fixation })
    .to_dict();

  const stage1Duration = duration(settings, "stage1_choice_window", 2);
  const stage1 = trial
    .unit("stage1_choice")
    .addStim(
      stimBank.rebuild("card_left", {
        image: cardAsset(`${plan.asset_prefix}${plan.first_order[0]}`)
      })
    )
    .addStim(
      stimBank.rebuild("card_right", {
        image: cardAsset(`${plan.asset_prefix}${plan.first_order[1]}`)
      })
    )
    .addStim(stimBank.get("stage1_label"));
  context(stage1, "stage1_choice", stage1Duration, keys, "stage1_cards");
  stage1
    .captureResponse({
      keys,
      correct_keys: keys,
      duration: stage1Duration,
      onset_trigger: triggers.stage1_choice,
      response_trigger: {
        [leftKey]: triggers.stage1_left_response,
        [rightKey]: triggers.stage1_right_response
      },
      timeout_trigger: triggers.stage1_timeout,
      terminate_on_response: true
    })
    .set_state({
      response_trigger: (s: TrialSnapshot) => {
        const key = responseOf(s, "stage1_choice");
        return key === leftKey ? triggers.stage1_left_response : key === rightKey ? triggers.stage1_right_response : null;
      },
      timeout_trigger: (s: TrialSnapshot) => s.units.stage1_choice.timeout_triggered ? triggers.stage1_timeout : null
    })
    .to_dict();

  const transitionMarker = trial.unit("transition_event");
  context(
    transitionMarker,
    "transition",
    0,
    [],
    (snapshot: TrialSnapshot) =>
      transitionFor(snapshot)?.transition_type ?? null
  );
  transitionMarker
    .when((snapshot) => firstActionFor(snapshot) !== null)
    .show({
      duration: 0,
      onset_trigger: (snapshot) =>
        transitionFor(snapshot)?.common
          ? triggers.transition_common
          : triggers.transition_rare
    });

  const stage2Duration = duration(settings, "stage2_choice_window", 2);
  const stage2 = trial
    .unit("stage2_choice")
    .addStim((snapshot) => {
      const order = secondOrderFor(snapshot);
      return order
        ? stimBank.rebuild("card_left", {
            image: cardAsset(`${plan.asset_prefix}${order[0]}`)
          })
        : null;
    })
    .addStim((snapshot) => {
      const order = secondOrderFor(snapshot);
      return order
        ? stimBank.rebuild("card_right", {
            image: cardAsset(`${plan.asset_prefix}${order[1]}`)
          })
        : null;
    })
    .addStim((snapshot) => {
      const transition = transitionFor(snapshot);
      return transition
        ? stimBank.get(`state_${transition.second_state}`)
        : null;
    });
  context(
    stage2,
    "stage2_choice",
    stage2Duration,
    keys,
    (snapshot: TrialSnapshot) =>
      transitionFor(snapshot)
        ? `${transitionFor(snapshot)!.second_state}_cards`
        : null,
    {
      stage1_action: firstActionFor,
      second_state: (snapshot: TrialSnapshot) =>
        transitionFor(snapshot)?.second_state ?? "",
      transition_type: (snapshot: TrialSnapshot) =>
        transitionFor(snapshot)?.transition_type ?? ""
    }
  );
  stage2
    .when((snapshot) => firstActionFor(snapshot) !== null)
    .captureResponse({
      keys,
      correct_keys: keys,
      duration: stage2Duration,
      onset_trigger: (snapshot) =>
        transitionFor(snapshot)?.second_state === "pink"
          ? triggers.stage2_pink
          : triggers.stage2_blue,
      response_trigger: {
        [leftKey]: triggers.stage2_left_response,
        [rightKey]: triggers.stage2_right_response
      },
      timeout_trigger: triggers.stage2_timeout,
      terminate_on_response: true
    })
    .set_state({
      response_trigger: (s: TrialSnapshot) => {
        const key = responseOf(s, "stage2_choice");
        return key === leftKey ? triggers.stage2_left_response : key === rightKey ? triggers.stage2_right_response : null;
      },
      timeout_trigger: (s: TrialSnapshot) => s.units.stage2_choice.timeout_triggered ? triggers.stage2_timeout : null
    })
    .to_dict();

  const outcomeDuration = duration(settings, "outcome_duration", 1);
  const completedOutcome = trial
    .unit("outcome")
    .addStim((snapshot) =>
      rewardFor(snapshot)?.rewarded
        ? stimBank.get("reward_coin")
        : stimBank.get("unrewarded_zero")
    )
    .addStim((snapshot) =>
      stimBank.get_and_format("coin_count", {
        total_reward: rewardFor(snapshot)?.total_reward ?? controller.totalReward
      })
    );
  context(
    completedOutcome,
    "outcome",
    outcomeDuration,
    [],
    (snapshot: TrialSnapshot) =>
      rewardFor(snapshot)?.rewarded ? "rewarded" : "unrewarded"
  );
  completedOutcome
    .when((snapshot) => secondActionFor(snapshot) !== null)
    .show({
      duration: outcomeDuration,
      onset_trigger: (snapshot) =>
        rewardFor(snapshot)?.rewarded
          ? triggers.outcome_rewarded
          : triggers.outcome_unrewarded
    })
    .to_dict();

  const timeoutOutcome = trial
    .unit("timeout_outcome")
    .addStim(stimBank.get("feedback_timeout"));
  context(
    timeoutOutcome,
    "outcome",
    outcomeDuration,
    [],
    "timeout"
  );
  timeoutOutcome
    .when((snapshot) => secondActionFor(snapshot) === null)
    .show({
      duration: outcomeDuration,
      onset_trigger: triggers.outcome_timeout
    })
    .to_dict();

  const itiDuration = duration(settings, "iti_duration", 1);
  const iti = trial.unit("iti").addStim(stimBank.get("blank"));
  context(iti, "iti", itiDuration, [], "blank");
  iti.show({ duration: itiDuration, onset_trigger: triggers.iti }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    preProbabilities ??= controller.snapshot();
    const stage1Key = responseOf(snapshot, "stage1_choice");
    const firstAction = firstActionFor(snapshot);
    const transition = transitionFor(snapshot);
    const stage2Key = responseOf(snapshot, "stage2_choice");
    const secondAction = secondActionFor(snapshot);
    const reward = rewardFor(snapshot);
    const stay = firstAction && reward ? controller.stayContext(firstAction) : null;
    const stage1Side =
      stage1Key === null ? "" : stage1Key === leftKey ? "left" : "right";
    const stage2Side =
      stage2Key === null ? "" : stage2Key === leftKey ? "left" : "right";

    helpers.setTrialState("stage1_key", stage1Key ?? "");
    helpers.setTrialState("stage1_side", stage1Side);
    helpers.setTrialState("stage1_action", firstAction ?? "");
    helpers.setTrialState("stage1_rt", firstAction ? snapshot.units.stage1_choice?.rt ?? null : null);
    helpers.setTrialState("stage1_timeout", firstAction === null);
    helpers.setTrialState("second_state", transition?.second_state ?? "");
    helpers.setTrialState("transition_type", transition?.transition_type ?? "");
    helpers.setTrialState("transition_common", transition?.common ?? null);
    helpers.setTrialState("transition_trigger", transition
      ? (transition.common ? triggers.transition_common : triggers.transition_rare) : null);
    helpers.setTrialState("transition_draw", transition?.draw ?? null);
    helpers.setTrialState("stage2_key", stage2Key ?? "");
    helpers.setTrialState("stage2_side", stage2Side);
    helpers.setTrialState("stage2_action", secondAction ?? "");
    helpers.setTrialState("stage2_rt", secondAction ? snapshot.units.stage2_choice?.rt ?? null : null);
    helpers.setTrialState(
      "stage2_timeout",
      firstAction !== null && secondAction === null
    );
    helpers.setTrialState("reward_probability", reward?.probability ?? null);
    helpers.setTrialState("reward_draw", reward?.draw ?? null);
    helpers.setTrialState("rewarded", reward?.rewarded ?? null);
    helpers.setTrialState("total_reward", controller.totalReward);
    helpers.setTrialState("stay", stay?.stay ?? null);
    helpers.setTrialState(
      "previous_first_action",
      stay?.previous_first_action ?? ""
    );
    helpers.setTrialState(
      "previous_transition_type",
      stay?.previous_transition_type ?? ""
    );
    helpers.setTrialState(
      "previous_rewarded",
      stay?.previous_rewarded ?? null
    );
    helpers.setTrialState(
      "outcome",
      firstAction === null
        ? "stage1_timeout"
        : secondAction === null
          ? "stage2_timeout"
          : reward?.rewarded
            ? "rewarded"
            : "unrewarded"
    );
    for (const [key, value] of Object.entries(preProbabilities)) {
      helpers.setTrialState(`${key}_pre`, value);
    }
    if (firstAction && transition && reward) {
      controller.commitCompleted({
        first_action: firstAction,
        transition_type: transition.transition_type,
        rewarded: reward.rewarded
      });
    }
    controller.advanceRewardWalk();
    for (const [key, value] of Object.entries(controller.snapshot())) {
      helpers.setTrialState(`${key}_post`, value);
    }
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
