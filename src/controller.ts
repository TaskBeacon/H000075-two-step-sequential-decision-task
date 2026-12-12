import { PythonRandom } from "psyflow-web";

export interface TransitionResult {
  second_state: "pink" | "blue";
  transition_type: "common" | "rare";
  common: boolean;
  draw: number;
}

export interface RewardResult {
  action: SecondAction;
  probability: number;
  rewarded: boolean;
  draw: number;
  total_reward: number;
}

export type FirstAction = "stage1_a" | "stage1_b";
export type SecondAction = "pink_1" | "pink_2" | "blue_1" | "blue_2";

class PythonGaussRandom {
  private readonly rng: PythonRandom;
  private nextGauss: number | null = null;

  constructor(seed: number) {
    this.rng = new PythonRandom(Math.trunc(seed));
  }

  random(): number {
    return this.rng.random();
  }

  gauss(mu = 0, sigma = 1): number {
    let value = this.nextGauss;
    this.nextGauss = null;
    if (value === null) {
      const angle = this.random() * Math.PI * 2;
      const radius = Math.sqrt(-2 * Math.log(1 - this.random()));
      value = Math.cos(angle) * radius;
      this.nextGauss = Math.sin(angle) * radius;
    }
    return mu + value * sigma;
  }
}

export class TwoStepController {
  static readonly ACTIONS: SecondAction[] = [
    "pink_1",
    "pink_2",
    "blue_1",
    "blue_2"
  ];

  private readonly rng: PythonGaussRandom;
  readonly mappingSwapped: boolean;
  private readonly commonProbability: number;
  private readonly rewardWalkSd: number;
  private readonly rewardLower: number;
  private readonly rewardUpper: number;
  private previousCompleted: {
    first_action: FirstAction;
    transition_type: "common" | "rare";
    rewarded: boolean;
  } | null = null;
  readonly rewardProbabilities: Record<SecondAction, number>;
  totalReward = 0;

  constructor(options: {
    seed: number;
    mapping_swapped?: boolean;
    common_probability?: number;
    reward_walk_sd?: number;
    reward_lower?: number;
    reward_upper?: number;
    initial_probabilities?: number[];
  }) {
    this.rng = new PythonGaussRandom(options.seed);
    this.mappingSwapped = options.mapping_swapped === true;
    this.commonProbability = Number(options.common_probability ?? 0.7);
    this.rewardWalkSd = Number(options.reward_walk_sd ?? 0.025);
    this.rewardLower = Number(options.reward_lower ?? 0.25);
    this.rewardUpper = Number(options.reward_upper ?? 0.75);
    const initial = options.initial_probabilities ?? [0.4, 0.6, 0.6, 0.4];
    if (
      !(this.commonProbability > 0.5 && this.commonProbability < 1) ||
      !(this.rewardLower > 0 && this.rewardLower < this.rewardUpper && this.rewardUpper < 1) ||
      !Number.isFinite(this.rewardWalkSd) || this.rewardWalkSd < 0 ||
      initial.length !== 4 ||
      initial.some((value) => !Number.isFinite(value) || value < this.rewardLower || value > this.rewardUpper)
    ) {
      throw new Error("Invalid two-step controller configuration.");
    }
    this.rewardProbabilities = {
      pink_1: Number(initial[0]),
      pink_2: Number(initial[1]),
      blue_1: Number(initial[2]),
      blue_2: Number(initial[3])
    };
  }

  commonStateFor(firstAction: FirstAction): "pink" | "blue" {
    const aState = this.mappingSwapped ? "blue" : "pink";
    if (firstAction === "stage1_a") return aState;
    return aState === "pink" ? "blue" : "pink";
  }

  transition(firstAction: FirstAction): TransitionResult {
    const draw = this.rng.random();
    const common = draw < this.commonProbability;
    const commonState = this.commonStateFor(firstAction);
    const secondState = common
      ? commonState
      : commonState === "pink"
        ? "blue"
        : "pink";
    return {
      second_state: secondState,
      transition_type: common ? "common" : "rare",
      common,
      draw
    };
  }

  stayContext(firstAction: FirstAction) {
    if (!this.previousCompleted) {
      return {
        stay: null,
        previous_first_action: "",
        previous_transition_type: "",
        previous_rewarded: null
      };
    }
    return {
      stay: firstAction === this.previousCompleted.first_action,
      previous_first_action: this.previousCompleted.first_action,
      previous_transition_type: this.previousCompleted.transition_type,
      previous_rewarded: this.previousCompleted.rewarded
    };
  }

  reward(secondAction: SecondAction): RewardResult {
    const probability = this.rewardProbabilities[secondAction];
    const draw = this.rng.random();
    const rewarded = draw < probability;
    if (rewarded) this.totalReward += 1;
    return {
      action: secondAction,
      probability,
      rewarded,
      draw,
      total_reward: this.totalReward
    };
  }

  commitCompleted(options: {
    first_action: FirstAction;
    transition_type: "common" | "rare";
    rewarded: boolean;
  }): void {
    this.previousCompleted = { ...options };
  }

  advanceRewardWalk(): void {
    for (const action of TwoStepController.ACTIONS) {
      const proposed =
        this.rewardProbabilities[action] + this.rng.gauss(0, this.rewardWalkSd);
      this.rewardProbabilities[action] = this.reflect(proposed);
    }
  }

  snapshot(): Record<string, number> {
    return Object.fromEntries(
      TwoStepController.ACTIONS.map((action) => [
        `reward_probability_${action}`,
        this.rewardProbabilities[action]
      ])
    );
  }

  private reflect(value: number): number {
    let reflected = Number(value);
    while (reflected < this.rewardLower || reflected > this.rewardUpper) {
      if (reflected < this.rewardLower) {
        reflected = this.rewardLower + (this.rewardLower - reflected);
      }
      if (reflected > this.rewardUpper) {
        reflected = this.rewardUpper - (reflected - this.rewardUpper);
      }
    }
    return reflected;
  }
}
