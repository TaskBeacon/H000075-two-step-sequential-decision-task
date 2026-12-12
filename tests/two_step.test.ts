import { describe, it, expect } from "vitest";
import { ExecutionRecorder, parsePsyflowConfig, resolveValue, StimBank, TaskSettings, type RawStageRow } from "psyflow-web";
import config from "../config/config.yaml?raw";
import { buildTrials } from "../main";
import { summarize } from "../src/utils";

describe("Two-step decisions", () => {
  it("matches desktop draws and handles missed choices", () => {
    const parsed = parsePsyflowConfig(config, import.meta.url);
    const settings = TaskSettings.from_dict(parsed.task_config);
    const subject = {subject_id: 101};
    settings.add_subinfo(subject);
    settings.triggers = parsed.trigger_config;
    const trials = buildTrials(settings, new StimBank(parsed.stim_config), subject)
      .filter(t => !t.exclude_from_reduced);
    expect(trials).toHaveLength(251);
    const recorder = new ExecutionRecorder();
    for (const [i, trial] of trials.slice(50,54).entries()) {
      recorder.ensureTrial(trial);
      for (const unit of trial.units) {
        const snapshot = recorder.buildSnapshot(trial.trial_id);
        if (unit.when && !resolveValue(unit.when, snapshot, recorder)) continue;
        const state: Record<string,unknown> = {};
        if (unit.unit_label.includes("choice")) {
          const first = unit.unit_label === "stage1_choice";
          state.response = (first ? i === 1 : i === 2) ? null : first ? "f" : "j";
          state.rt = state.response ? .4 : null;
          state.timeout_triggered = !state.response;
        }
        snapshot.units[unit.unit_label] = state;
        for (const [key, value] of Object.entries(unit.state_patch ?? {}))
          state[key] = resolveValue(value, snapshot, recorder);
        recorder.storeStageResult(trial, unit.unit_label, state, {} as RawStageRow, unit.export_to_reduced);
      }
      recorder.finalizeTrial(trial);
    }
    const rows = recorder.getReducedRows();
    expect(rows[0]).toMatchObject({stage1_action:"stage1_b",stage2_action:"pink_1",rewarded:false,transition_trigger:50});
    expect(rows[0].reward_probability_blue_1_post).toBeCloseTo(.6351973453271146,12);
    expect(rows[1]).toMatchObject({transition_draw:null,stage1_timeout:true,stay:null});
    expect(rows[2]).toMatchObject({stage2_timeout:true,reward_draw:null,stay:null});
    expect(rows[3].previous_first_action).toBe("stage1_b");
    expect(summarize(rows)).toMatchObject({stage1_response_rate:.75,stage2_completion_rate:.5,model_based_index:null});
    expect(summarize(rows).stage1_rt).toBeCloseTo(.4);
  });
});
