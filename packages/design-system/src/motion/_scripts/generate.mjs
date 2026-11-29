#!/usr/bin/env node
/**
 * Generate motion TypeScript and SCSS tokens from tokens.json
 */

import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { HEADER, readTokensJson, writeGeneratedFiles } from "../../tokens/scripts/utils/io.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const moduleDir = join(__dirname, "..");

// ============================================
// TypeScript Generator
// ============================================

function generateMotionTs(config) {
  const lines = [HEADER, ""];

  // Constant arrays derived from JSON keys (source of truth for types)
  const durationLevels = Object.keys(config.durations);
  const easingNames = Object.keys(config.easings);
  const magnitudeLevels = Object.keys(config.distances);
  const presetNames = Object.keys(config.presets);
  const transitionProps = Object.keys(config.transitions);
  const animationPatterns = Object.keys(config.animations);

  lines.push("// ============================================");
  lines.push("// Constant arrays (source of truth for types)");
  lines.push("// ============================================");
  lines.push("");
  lines.push(`export const DURATION_LEVELS = [${durationLevels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const EASING_NAMES = [${easingNames.map(n => `"${n}"`).join(", ")}] as const;`);
  lines.push(`export const MAGNITUDE_LEVELS = [${magnitudeLevels.map(l => `"${l}"`).join(", ")}] as const;`);
  lines.push(`export const MOTION_PRESETS = [${presetNames.map(p => `"${p}"`).join(", ")}] as const;`);
  lines.push(`export const TRANSITION_PROPERTIES = [${transitionProps.map(p => `"${p}"`).join(", ")}] as const;`);
  lines.push(`export const ANIMATION_PATTERNS = [${animationPatterns.map(p => `"${p}"`).join(", ")}] as const;`);
  lines.push("");

  // Derived types
  lines.push("// ============================================");
  lines.push("// Derived types");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export type DurationLevel = (typeof DURATION_LEVELS)[number];");
  lines.push("export type EasingName = (typeof EASING_NAMES)[number];");
  lines.push("export type MagnitudeLevel = (typeof MAGNITUDE_LEVELS)[number];");
  lines.push("export type MotionPreset = (typeof MOTION_PRESETS)[number];");
  lines.push("export type TransitionProperty = (typeof TRANSITION_PROPERTIES)[number];");
  lines.push("export type AnimationPattern = (typeof ANIMATION_PATTERNS)[number];");
  lines.push("");

  // ============================================
  // Token interfaces
  // ============================================

  lines.push("// ============================================");
  lines.push("// Token interfaces");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export type DurationTokens = Record<DurationLevel, number>;");
  lines.push("export type EasingTokens = Record<EasingName, string>;");
  lines.push("export type DistanceTokens = Record<MagnitudeLevel, number>;");
  lines.push("export type ScaleTokens = Record<MagnitudeLevel, number>;");
  lines.push("");
  lines.push("export interface MotionPresetConfig {");
  lines.push("  intensity: number;");
  lines.push("  durations?: Partial<DurationTokens>;");
  lines.push("}");
  lines.push("");

  // Duration tokens
  lines.push("// ============================================");
  lines.push("// Default token values");
  lines.push("// ============================================");
  lines.push("");
  lines.push("export const defaultDurations: DurationTokens = {");
  for (const [level, value] of Object.entries(config.durations)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  // Easing tokens
  lines.push("export const defaultEasings: EasingTokens = {");
  for (const [name, value] of Object.entries(config.easings)) {
    lines.push(`  ${name}: "${value}",`);
  }
  lines.push("};");
  lines.push("");

  // Distance tokens
  lines.push("export const defaultDistances: DistanceTokens = {");
  for (const [level, value] of Object.entries(config.distances)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  // Scale tokens
  lines.push("export const defaultScales: ScaleTokens = {");
  for (const [level, value] of Object.entries(config.scales)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push("};");
  lines.push("");

  // Preset configurations
  lines.push("export const motionPresets: Record<MotionPreset, MotionPresetConfig> = {");
  for (const [name, preset] of Object.entries(config.presets)) {
    lines.push(`  ${name}: {`);
    lines.push(`    intensity: ${preset.intensity},`);
    lines.push("  },");
  }
  lines.push("};");
  lines.push("");

  // Default preset
  lines.push(`export const DEFAULT_PRESET: MotionPreset = "${config.defaultPreset}";`);

  return lines.join("\n");
}

// ============================================
// SCSS Generator
// ============================================

function generateMotionScss(config) {
  const lines = [HEADER, ""];

  // Duration map
  lines.push("// Duration tokens (milliseconds)");
  lines.push("$motion-durations-gen: (");
  for (const [level, value] of Object.entries(config.durations)) {
    lines.push(`  ${level}: ${value}ms,`);
  }
  lines.push(") !default;");
  lines.push("");

  // Easing map
  lines.push("// Easing curves");
  lines.push("$motion-easings-gen: (");
  for (const [name, value] of Object.entries(config.easings)) {
    lines.push(`  ${name}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Distance map
  lines.push("// Distance tokens (pixels)");
  lines.push("$motion-distances-gen: (");
  for (const [level, value] of Object.entries(config.distances)) {
    lines.push(`  ${level}: ${value}px,`);
  }
  lines.push(") !default;");
  lines.push("");

  // Scale map
  lines.push("// Scale ratios");
  lines.push("$motion-scales-gen: (");
  for (const [level, value] of Object.entries(config.scales)) {
    lines.push(`  ${level}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Preset intensities
  lines.push("// Preset intensities");
  lines.push("$motion-presets-gen: (");
  for (const [name, preset] of Object.entries(config.presets)) {
    lines.push(`  ${name}: ${preset.intensity},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Transition shorthand definitions
  lines.push("// Transition shorthand definitions");
  lines.push("$motion-transitions-gen: (");
  for (const [name, trans] of Object.entries(config.transitions)) {
    lines.push(`  ${name}: (`);
    lines.push(`    property: ${trans.property},`);
    lines.push(`    duration: ${trans.duration},`);
    lines.push(`    easing: ${trans.easing},`);
    lines.push("  ),");
  }
  lines.push(") !default;");
  lines.push("");

  // Animation names
  lines.push("// Animation pattern names");
  lines.push("$motion-animations-gen: (");
  for (const [name, value] of Object.entries(config.animations)) {
    lines.push(`  ${name}: ${value},`);
  }
  lines.push(") !default;");
  lines.push("");

  // Default preset
  lines.push(`$motion-default-preset: "${config.defaultPreset}" !default;`);

  return lines.join("\n");
}

// ============================================
// Main
// ============================================

const config = readTokensJson(moduleDir);

if (!config) {
  console.log("  ⏭️  Skipping motion (no tokens.json)");
} else {
  const ts = generateMotionTs(config);
  const scss = generateMotionScss(config);
  const { tsPath, scssPath } = writeGeneratedFiles(moduleDir, { ts, scss });

  console.log("  ✅ motion");
  console.log(`     → ${tsPath}`);
  console.log(`     → ${scssPath}`);
}
