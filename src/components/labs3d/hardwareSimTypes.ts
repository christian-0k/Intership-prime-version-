export type {
  HardwareAssemblyId,
  MaintenanceTool,
  CameraPreset,
  HardwareAssemblyMeta,
  GuidedScenarioStep as ScenarioStep,
  GuidedScenario,
  PartTelemetrySpec,
  ScenarioEvalResult,
  Hardware3dActionEvent,
  Hardware3dEvaluationResult,
} from '../../../shared/hardwareScenarios';

export {
  HARDWARE_ASSEMBLIES,
  GUIDED_SCENARIOS,
  PART_TELEMETRY,
  getGuidedScenarioById,
  evaluateScenarioProgress,
  evaluateHardware3dAttempt,
} from '../../../shared/hardwareScenarios';

import type {
  GuidedScenario,
  GuidedScenarioStep,
  HardwareAssemblyMeta,
  PartTelemetrySpec,
} from '../../../shared/hardwareScenarios';

export function getLocalizedAssembly(asm: HardwareAssemblyMeta, lang: 'en' | 'fr') {
  return {
    ...asm,
    displayName: lang === 'fr' ? asm.nameFr : asm.name,
    displayShortLabel: lang === 'fr' ? asm.shortLabelFr : asm.shortLabel,
    displaySubtitle: lang === 'fr' ? asm.subtitleFr : asm.subtitle,
  };
}

export function getLocalizedPartTelemetry(part: PartTelemetrySpec, lang: 'en' | 'fr') {
  return {
    ...part,
    displayLabel: lang === 'fr' ? part.labelFr : part.label,
    displayCategory: lang === 'fr' ? part.categoryFr : part.category,
    displayNominal: lang === 'fr' ? part.nominalReadingFr : part.nominalReading,
    displayFaulted: lang === 'fr' ? part.faultedReadingFr : part.faultedReading,
    displayRepaired: lang === 'fr' ? part.repairedReadingFr : part.repairedReading,
    displaySpecs: lang === 'fr' ? part.specsFr : part.specs,
    displayTip: lang === 'fr' ? part.maintenanceTipFr : part.maintenanceTip,
  };
}

export function getLocalizedScenario(scenario: GuidedScenario, lang: 'en' | 'fr') {
  return {
    ...scenario,
    displayTitle: lang === 'fr' ? scenario.titleFr : scenario.title,
    displaySymptom: lang === 'fr' ? scenario.symptomFr : scenario.symptom,
    displayBrief: lang === 'fr' ? scenario.briefFr : scenario.brief,
  };
}

export function getLocalizedScenarioStep(step: GuidedScenarioStep, lang: 'en' | 'fr') {
  return {
    ...step,
    displayLabel: lang === 'fr' ? step.labelFr : step.label,
    displaySuccess: lang === 'fr' ? step.feedbackSuccessFr : step.feedbackSuccess,
    displayHint: lang === 'fr' ? step.hintFr : step.hint,
  };
}
