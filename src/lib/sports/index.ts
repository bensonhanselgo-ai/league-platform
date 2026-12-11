import type { MatchState, ScoringEvent, SportKey, SportModule, StatLine } from "./types";
import { badminton } from "./badminton";
import { basketball } from "./basketball";
import { custom, customHasSecondary } from "./custom";
import { pickleball } from "./pickleball";
import { volleyball } from "./volleyball";

export * from "./types";
export { basketball, basketballExtra } from "./basketball";
export type { BasketballClock, BasketballConfig, BasketballExtra } from "./basketball";
export { volleyball, volleyballExtra } from "./volleyball";
export type { VolleyballConfig, VolleyballExtra } from "./volleyball";
export { badminton, badmintonExtra } from "./badminton";
export type { BadmintonConfig, BadmintonExtra } from "./badminton";
export { pickleball, pickleballExtra } from "./pickleball";
export type { PickleballConfig, PickleballExtra } from "./pickleball";
export { custom, customExtra, customHasSecondary } from "./custom";
export type { CustomConfig, CustomExtra, CustomStatCategory } from "./custom";

/* eslint-disable @typescript-eslint/no-explicit-any -- each module has its own config type; callers go through parseConfig */
export const SPORT_MODULES: Record<SportKey, SportModule<any>> = {
  basketball,
  volleyball,
  badminton,
  pickleball,
  custom,
};

/** Unknown keys fall back to the custom sport. */
export function getSportModule(key: string): SportModule<any> {
  return Object.prototype.hasOwnProperty.call(SPORT_MODULES, key) ? SPORT_MODULES[key as SportKey] : custom;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface ReplayResult {
  config: unknown;
  state: MatchState;
  playerStats: StatLine[];
  teamStats: [Record<string, number>, Record<string, number>];
}

/** Parse the stored config and derive everything about a match from its event log. */
export function replay(sportKey: string, rawConfig: unknown, events: ScoringEvent[]): ReplayResult {
  const sport = getSportModule(sportKey);
  const config: unknown = sport.parseConfig(rawConfig);
  return {
    config,
    state: sport.reduce(config, events),
    playerStats: sport.playerStats(config, events),
    teamStats: sport.teamStats(config, events),
  };
}

/** Whether results of this sport/config carry a secondary (raw points) score. */
export function hasSecondaryScore(sportKey: string, rawConfig: unknown): boolean {
  const sport = getSportModule(sportKey);
  return sport.key === "custom" ? customHasSecondary(custom.parseConfig(rawConfig)) : sport.hasSecondaryScore;
}

export interface MatchResultScore {
  score: [number, number];
  /** total points, only for sports whose primary score is sets/games won */
  points: [number, number] | null;
}

export function resultFromState(sportKey: string, rawConfig: unknown, state: MatchState): MatchResultScore {
  return {
    score: [state.score[0], state.score[1]],
    points: hasSecondaryScore(sportKey, rawConfig) ? [state.totals[0], state.totals[1]] : null,
  };
}

export type EntrantType = "team" | "singles" | "doubles" | "mixed_doubles";

export interface SportPreset {
  key: SportKey;
  name: string;
  entrantTypes: EntrantType[];
  defaultEntrantType: EntrantType;
  description: string;
}

export const SPORT_PRESETS: SportPreset[] = [
  {
    key: "basketball",
    name: "Basketball",
    entrantTypes: ["team"],
    defaultEntrantType: "team",
    description: "Quarters or halves with overtime, full box score, team fouls, timeouts and game clock.",
  },
  {
    key: "volleyball",
    name: "Volleyball",
    entrantTypes: ["team", "doubles"],
    defaultEntrantType: "team",
    description: "Rally scoring, best-of sets with a shorter deciding set; kills, aces, blocks and digs.",
  },
  {
    key: "badminton",
    name: "Badminton",
    entrantTypes: ["singles", "doubles", "mixed_doubles"],
    defaultEntrantType: "singles",
    description: "Rally scoring to 21, win by two with a cap at 30; tracks server and service court.",
  },
  {
    key: "pickleball",
    name: "Pickleball",
    entrantTypes: ["doubles", "mixed_doubles", "singles"],
    defaultEntrantType: "doubles",
    description: "Side-out or rally scoring to 11, win by two; server number and score call-outs.",
  },
  {
    key: "custom",
    name: "Custom sport",
    entrantTypes: ["team", "singles", "doubles", "mixed_doubles"],
    defaultEntrantType: "team",
    description: "Define your own structure (periods, sets or a single score), scoring values and stats.",
  },
];

export interface ConfigField {
  name: string;
  label: string;
  type: "number" | "select" | "boolean" | "text";
  options?: { value: string; label: string }[];
  /** the field may be cleared to null (e.g. "no cap") */
  nullable?: boolean;
  help?: string;
}

const bestOfOptions = (unit: string) => [
  { value: "1", label: `Single ${unit}` },
  { value: "3", label: "Best of 3" },
  { value: "5", label: "Best of 5" },
];

const FORMAT_FIELD: ConfigField = {
  name: "format",
  label: "Format",
  type: "select",
  options: [
    { value: "singles", label: "Singles" },
    { value: "doubles", label: "Doubles" },
    { value: "mixed_doubles", label: "Mixed doubles" },
  ],
};

const WIN_BY_FIELD: ConfigField = { name: "winBy", label: "Win by", type: "number", help: "Required winning margin." };

const pointCapField = (help: string): ConfigField => ({
  name: "pointCap",
  label: "Point cap",
  type: "number",
  nullable: true,
  help,
});

/**
 * `select` values are strings; numeric selects (bestOf) must be converted back to numbers
 * before the config is stored.
 */
const CONFIG_FIELDS: Record<SportKey, ConfigField[]> = {
  basketball: [
    { name: "periods", label: "Periods", type: "number", help: "4 for quarters, 2 for halves." },
    { name: "periodMinutes", label: "Minutes per period", type: "number" },
    { name: "overtimeMinutes", label: "Minutes per overtime", type: "number" },
    { name: "foulLimit", label: "Foul limit", type: "number", help: "Personal fouls before a player fouls out." },
    { name: "teamFoulBonus", label: "Team foul bonus", type: "number", help: "Team fouls per period for the bonus." },
    { name: "timeoutsPerGame", label: "Timeouts per game", type: "number" },
    { name: "allowDraw", label: "Allow draws", type: "boolean", help: "Off: tied games go to overtime." },
    { name: "forfeitScore", label: "Forfeit score", type: "number", help: "Points awarded to the winner of a forfeit." },
  ],
  volleyball: [
    { name: "bestOf", label: "Match length", type: "select", options: bestOfOptions("set") },
    { name: "setPoints", label: "Points per set", type: "number" },
    { name: "finalSetPoints", label: "Points in deciding set", type: "number" },
    WIN_BY_FIELD,
    pointCapField("First to the cap wins the set. Leave empty for no cap."),
  ],
  badminton: [
    { name: "bestOf", label: "Match length", type: "select", options: bestOfOptions("game") },
    { name: "gamePoints", label: "Points per game", type: "number" },
    WIN_BY_FIELD,
    pointCapField("First to the cap wins the game (30 by default). Leave empty for no cap."),
    FORMAT_FIELD,
  ],
  pickleball: [
    { name: "bestOf", label: "Match length", type: "select", options: bestOfOptions("game") },
    { name: "gamePoints", label: "Points per game", type: "number" },
    WIN_BY_FIELD,
    pointCapField("First to the cap wins the game. Leave empty for no cap."),
    {
      name: "scoring",
      label: "Scoring",
      type: "select",
      options: [
        { value: "side_out", label: "Side-out (only the serving side scores)" },
        { value: "rally", label: "Rally (every rally scores)" },
      ],
    },
    FORMAT_FIELD,
  ],
  custom: [
    { name: "sportName", label: "Sport name", type: "text" },
    { name: "scoringUnit", label: "Scoring unit", type: "text", help: 'What a score is called, e.g. "point", "goal", "run".' },
    {
      name: "structure",
      label: "Structure",
      type: "select",
      options: [
        { value: "single", label: "Single score" },
        { value: "periods", label: "Periods" },
        { value: "sets", label: "Sets (best of)" },
      ],
    },
    { name: "segments", label: "Periods / best of", type: "number", help: "Number of periods, or best-of count for sets." },
    { name: "segmentLabel", label: "Segment label", type: "text", help: 'e.g. "Period", "Half", "Inning", "Set".' },
    {
      name: "targetScore",
      label: "Target score",
      type: "number",
      nullable: true,
      help: "Sets: points to win a set. Otherwise an optional score that ends the match when reached.",
    },
    { ...WIN_BY_FIELD, help: "Required margin when winning by reaching the target score." },
    { name: "allowDraw", label: "Allow draws", type: "boolean" },
    { name: "forfeitScore", label: "Forfeit score", type: "number" },
  ],
};

/** Form metadata for a sport's scalar config fields (custom's list fields have their own UI). */
export function configFields(key: SportKey): ConfigField[] {
  return CONFIG_FIELDS[key] ?? [];
}
