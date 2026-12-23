/**
 * The NPC's tunable configuration. Version 0 is the baseline: every feature switch is off, so
 * the NPC plays exactly as `baseline.ts`. Later versions come from self-play training.
 */
import { z } from 'zod';

/** What an army plays differently: only the names it changes. */
const ArmyTuningSchema = z
  .object({
    weights: z.record(z.string(), z.number()).optional(),
    priors: z.record(z.string(), z.number()).optional(),
    features: z.record(z.string(), z.boolean()).optional(),
  })
  .strict();

export const NpcConfigSchema = z
  .object({
    /** 0 is the baseline; each shipped champion has a higher version. */
    version: z.number().int().min(0),
    /** Evaluation weights by feature name. */
    weights: z.record(z.string(), z.number()),
    /** Priors (for example, how often an opponent acts a given way) by name. */
    priors: z.record(z.string(), z.number()),
    /** Feature switches by name; a feature that is absent or false is off. */
    features: z.record(z.string(), z.boolean()),
    /**
     * Tuning by faction id, laid over the rest when the NPC plays that army (GH227). Sylvaneth and
     * Seraphon have none: they are the armies the strength gate judges a champion on.
     */
    armies: z.record(z.string(), ArmyTuningSchema).optional(),
  })
  .strict();

export type NpcConfig = z.infer<typeof NpcConfigSchema>;

const tuned = new WeakMap<NpcConfig, Map<string, NpcConfig>>();

/** `config` as it plays the army of `faction`: the same object when that army has no tuning. */
export function configForArmy(config: NpcConfig, faction: string): NpcConfig {
  const tuning = config.armies?.[faction];
  if (!tuning) return config;
  let byFaction = tuned.get(config);
  if (!byFaction) tuned.set(config, (byFaction = new Map()));
  let out = byFaction.get(faction);
  if (!out) {
    out = {
      ...config,
      weights: { ...config.weights, ...tuning.weights },
      priors: { ...config.priors, ...tuning.priors },
      features: { ...config.features, ...tuning.features },
    };
    byFaction.set(faction, out);
  }
  return out;
}
