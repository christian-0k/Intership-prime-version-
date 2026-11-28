import { describe, it, expect } from 'vitest';
import { classifyTaskModel, getModelConfig } from '../server/services/geminiService';
import {
  evaluateScenarioProgress,
  GUIDED_SCENARIOS,
  HARDWARE_ASSEMBLIES,
} from '../src/components/labs3d/hardwareSimTypes';
import {
  PUBLIC_VIEWS,
  ROLE_PERMITTED_VIEWS,
  VIEW_TO_PATH,
  pathToView,
} from '../src/routes/routeConfig';
import { computeSkillsMatrix } from '../src/services/skillsAggregator';

describe('Free-Tier Gemini Auto-Routing & Manual Overrides', () => {
  it('exposes only free-tier Hydrogen and Flash Lite models with zero paid keys', () => {
    const cfg = getModelConfig();
    expect(cfg.tutorModel).toBe('gemini-4-hydrogen');
    expect(cfg.analysisModel).toBe('gemini-4-hydrogen');
    expect(cfg.chatbotDeepModel).toBe('gemini-4-hydrogen');
    expect(cfg.chatbotFastModel).toBe('gemini-3.1-flash-lite');
  });

  it('auto-routes deep networking/hardware diagnostics to gemini-4-hydrogen and short FAQs to gemini-3.1-flash-lite', () => {
    const deepCopilot = classifyTaskModel({
      message: 'Help me troubleshoot OSPF adjacency stuck in EXSTART due to MTU mismatch',
      requestedPreference: 'auto',
      surface: 'copilot',
    });
    expect(deepCopilot.modelUsed).toBe('gemini-4-hydrogen');
    expect(deepCopilot.routingMode).toBe('auto');

    const fastCopilot = classifyTaskModel({
      message: 'Where are certificates verified?',
      requestedPreference: 'auto',
      surface: 'copilot',
      historyLength: 0,
    });
    expect(fastCopilot.modelUsed).toBe('gemini-3.1-flash-lite');
    expect(fastCopilot.routingMode).toBe('auto');
    expect(fastCopilot.reasoningDepth).toBe('fast');

    const hardwareTutor = classifyTaskModel({
      message: 'Check ATX +12V rail multimeter tolerance and DIMM POST 0x55',
      requestedPreference: 'auto',
      surface: 'tutor',
    });
    expect(hardwareTutor.modelUsed).toBe('gemini-4-hydrogen');
    expect(hardwareTutor.reasoningDepth).toBe('deep');

    const cliAnalysis = classifyTaskModel({
      message: 'show interfaces',
      requestedPreference: 'auto',
      surface: 'cli',
    });
    expect(cliAnalysis.modelUsed).toBe('gemini-4-hydrogen');
    expect(cliAnalysis.reasoningDepth).toBe('deep');
  });

  it('honors manual model overrides (hydrogen and flash_lite)', () => {
    const forcedHydrogen = classifyTaskModel({
      message: 'hi',
      requestedPreference: 'hydrogen',
      surface: 'copilot',
    });
    expect(forcedHydrogen.modelUsed).toBe('gemini-4-hydrogen');
    expect(forcedHydrogen.routingMode).toBe('hydrogen');

    const forcedFlashLite = classifyTaskModel({
      message: 'Diagnose complex BGP route reflector loop and OSPF LSA type 5',
      requestedPreference: 'flash_lite',
      surface: 'tutor',
    });
    expect(forcedFlashLite.modelUsed).toBe('gemini-3.1-flash-lite');
    expect(forcedFlashLite.routingMode).toBe('flash_lite');
    expect(forcedFlashLite.reasoningDepth).toBe('fast');
  });
});

describe('3D Hardware Maintenance Simulator Domain & Evaluation', () => {
  it('defines switchable ATX Bench, Catalyst Switch, and 12U Network Rack assemblies', () => {
    expect(HARDWARE_ASSEMBLIES.map((a) => a.id)).toEqual([
      'atx_bench',
      'catalyst_switch',
      'network_rack',
    ]);
    expect(GUIDED_SCENARIOS.length).toBeGreaterThanOrEqual(5);
  });

  it('evaluates psu_12v_sag partial vs passed progress accurately', () => {
    const partial = evaluateScenarioProgress('psu_12v_sag', ['esd_ground', 'probe_fault_rail']);
    expect(partial.score).toBe(45);
    expect(partial.maxScore).toBe(100);
    expect(partial.passed).toBe(false);
    expect(partial.nextStep?.id).toBe('swap_psu');

    const passed = evaluateScenarioProgress('psu_12v_sag', [
      'esd_ground',
      'probe_fault_rail',
      'swap_psu',
      'verify_12v',
    ]);
    expect(passed.score).toBe(100);
    expect(passed.passed).toBe(true);
    expect(passed.nextStep).toBeNull();
  });

  it('evaluates dimm_post_55 and sfp_port_flap thresholds accurately', () => {
    const dimmAlmost = evaluateScenarioProgress('dimm_post_55', [
      'esd_ground',
      'inspect_post',
      'reseat_dimm',
    ]);
    expect(dimmAlmost.score).toBe(80);
    expect(dimmAlmost.passed).toBe(true);
    expect(dimmAlmost.nextStep?.id).toBe('verify_post_ok');

    const sfpPartial = evaluateScenarioProgress('sfp_port_flap', ['esd_ground', 'probe_sfp']);
    expect(sfpPartial.score).toBe(45);
    expect(sfpPartial.passed).toBe(false);
    expect(sfpPartial.nextStep?.id).toBe('swap_sfp');
  });
});

describe('Public Free Pass (/3d-lab) & Studio (/studio) Route Config', () => {
  it('maps /3d-lab as a public Free Pass view and /studio as an RBAC-protected studio route', () => {
    expect(VIEW_TO_PATH.hardware_labs).toBe('/3d-lab');
    expect(VIEW_TO_PATH.studio).toBe('/studio');
    expect(pathToView('/3d-lab')).toBe('hardware_labs');
    expect(pathToView('/3d-lab/atx')).toBe('hardware_labs');
    expect(pathToView('/studio')).toBe('studio');
    expect(PUBLIC_VIEWS).toContain('hardware_labs');
    expect(PUBLIC_VIEWS).not.toContain('studio');
  });

  it('grants /studio to permitted operational/learning roles and restricts guardian/org_manager', () => {
    expect(ROLE_PERMITTED_VIEWS.student).toContain('studio');
    expect(ROLE_PERMITTED_VIEWS.instructor).toContain('studio');
    expect(ROLE_PERMITTED_VIEWS.lab_tech).toContain('studio');
    expect(ROLE_PERMITTED_VIEWS.admin).toContain('studio');
    expect(ROLE_PERMITTED_VIEWS.system_admin).toContain('studio');

    expect(ROLE_PERMITTED_VIEWS.guardian).not.toContain('studio');
    expect(ROLE_PERMITTED_VIEWS.org_manager).not.toContain('studio');
  });
});

describe('Role-Scoped Quiz, Progress & Profile Access + Skills Aggregator', () => {
  it('grants quiz, progress, and profile to student/staff/manager/admin and progress+profile to guardian', () => {
    for (const role of [
      'student',
      'instructor',
      'lab_tech',
      'org_manager',
      'manager',
      'admin',
      'system_admin',
    ] as const) {
      expect(ROLE_PERMITTED_VIEWS[role]).toContain('quiz');
      expect(ROLE_PERMITTED_VIEWS[role]).toContain('progress');
      expect(ROLE_PERMITTED_VIEWS[role]).toContain('profile');
    }

    expect(ROLE_PERMITTED_VIEWS.guardian).toContain('progress');
    expect(ROLE_PERMITTED_VIEWS.guardian).toContain('profile');
    expect(ROLE_PERMITTED_VIEWS.guardian).not.toContain('quiz');
  });

  it('computes honest baseline when no evidence exists and aggregates multi-source skills', () => {
    const empty = computeSkillsMatrix({ certReadinessBaseline: 40 });
    expect(empty.overallReadiness).toBe(40);
    expect(empty.activitySummary.totalEvidenceEvents).toBe(0);
    expect(empty.skills.length).toBe(6);

    const populated = computeSkillsMatrix({
      certReadinessBaseline: 50,
      quizAttempts: [
        {
          id: 'q-1',
          userId: 'u1',
          track: 'dual',
          mode: 'practice',
          quizTitle: 'Dual Drill',
          score: 3,
          maxScore: 4,
          percentage: 75,
          passed: true,
          domainBreakdown: [
            { domain: 'Hardware & Multimeter Diagnostics', correct: 2, total: 2 },
            { domain: 'Multi-Area OSPF Routing Protocols', correct: 0, total: 2 },
          ],
          durationSeconds: 90,
          completedAt: '2026-11-18T00:00:00.000Z',
        },
      ],
      hardwareRuns: [
        {
          id: 'hw-1',
          userId: 'u1',
          assembly: 'atx_bench',
          scenarioId: 'psu_12v_sag',
          mode: 'guided_challenge',
          score: 100,
          maxScore: 100,
          passed: true,
          stepsCompleted: ['esd_ground', 'probe_fault_rail', 'swap_psu', 'verify_12v'],
          completedAt: '2026-11-18T00:05:00.000Z',
        },
      ],
      labSubmissions: [
        {
          id: 'sub-1',
          studentId: 'u1',
          studentName: 'Student',
          labId: 'lab-vlan-trunking-01',
          labTitle: '802.1Q VLAN Trunking Lab',
          score: 95,
          maxScore: 100,
          status: 'graded',
          completedAt: '2026-11-18T00:10:00.000Z',
        },
      ],
    });

    const hwDomain = populated.skills.find((s) => s.id === 'hardware_power');
    const vlanDomain = populated.skills.find((s) => s.id === 'vlan_trunking');
    const ospfDomain = populated.skills.find((s) => s.id === 'ospf_routing');

    expect(hwDomain?.level).toBe(100);
    expect(hwDomain?.evidenceCount).toBe(2);
    expect(vlanDomain?.level).toBe(95);
    expect(ospfDomain?.level).toBe(0);
    expect(populated.weakestDomain.id).toBe('ospf_routing');
    expect(populated.weakestDomain.remediationTarget).toBe('labs');
    expect(populated.activitySummary.quizzesCompleted).toBe(1);
    expect(populated.activitySummary.hardwareRunsPassed).toBe(1);
    expect(populated.activitySummary.cliLabsCleared).toBe(1);
  });
});

describe('Phase 1 Role Portal Sub-Routes & RBAC Parity', () => {
  it('resolves all Instructor, Lab Ops, Org Manager, and Guardian sub-routes cleanly', () => {
    expect(pathToView('/teach/courses')).toBe('teach_courses');
    expect(pathToView('/teach/labs')).toBe('teach_labs');
    expect(pathToView('/teach/gradebook')).toBe('teach_gradebook');
    expect(pathToView('/teach/cohorts')).toBe('teach_cohorts');
    expect(pathToView('/teach/q-and-a')).toBe('teach_qa');

    expect(pathToView('/lab-ops/equipment')).toBe('lab_ops_equipment');
    expect(pathToView('/lab-ops/spares')).toBe('lab_ops_spares');
    expect(pathToView('/lab-ops/maintenance')).toBe('lab_ops_maintenance');
    expect(pathToView('/lab-ops/faults')).toBe('lab_ops_faults');

    expect(pathToView('/org/seats')).toBe('org_seats');
    expect(pathToView('/org/reports')).toBe('org_reports');
    expect(pathToView('/org/billing')).toBe('org_billing');

    expect(pathToView('/guardian/attendance')).toBe('guardian_attendance');
    expect(pathToView('/guardian/grades')).toBe('guardian_grades');
    expect(pathToView('/guardian/alerts')).toBe('guardian_alerts');
  });

  it('scopes role sub-routes accurately per role without cross-portal leakage', () => {
    expect(ROLE_PERMITTED_VIEWS.instructor).toEqual(
      expect.arrayContaining([
        'teach',
        'teach_courses',
        'teach_labs',
        'teach_gradebook',
        'teach_cohorts',
        'teach_qa',
      ])
    );
    expect(ROLE_PERMITTED_VIEWS.instructor).not.toContain('org_billing');
    expect(ROLE_PERMITTED_VIEWS.instructor).not.toContain('lab_ops_faults');

    expect(ROLE_PERMITTED_VIEWS.lab_tech).toEqual(
      expect.arrayContaining([
        'lab_ops',
        'lab_ops_equipment',
        'lab_ops_spares',
        'lab_ops_maintenance',
        'lab_ops_faults',
      ])
    );
    expect(ROLE_PERMITTED_VIEWS.lab_tech).not.toContain('teach_gradebook');

    expect(ROLE_PERMITTED_VIEWS.org_manager).toEqual(
      expect.arrayContaining(['org', 'org_seats', 'org_reports', 'org_billing'])
    );
    expect(ROLE_PERMITTED_VIEWS.org_manager).not.toContain('admin_settings');

    expect(ROLE_PERMITTED_VIEWS.guardian).toEqual(
      expect.arrayContaining([
        'guardian',
        'guardian_attendance',
        'guardian_grades',
        'guardian_alerts',
      ])
    );
    expect(ROLE_PERMITTED_VIEWS.guardian).not.toContain('org_seats');
  });
});

