export type HardwareAssemblyId = 'atx_bench' | 'catalyst_switch' | 'network_rack';

export type MaintenanceTool =
  | 'inspect'
  | 'esd_strap'
  | 'multimeter'
  | 'swap_reseat'
  | 'fault_inject';

export type CameraPreset = 'iso' | 'front' | 'top' | 'close';

export interface HardwareAssemblyMeta {
  id: HardwareAssemblyId;
  name: string;
  nameFr: string;
  shortLabel: string;
  shortLabelFr: string;
  subtitle: string;
  subtitleFr: string;
  examAlignment: string;
  track: 'maintenance' | 'networking';
}

export interface GuidedScenarioStep {
  id: string;
  label: string;
  labelFr: string;
  requiredTool: MaintenanceTool;
  targetPartIds: string[];
  points: number;
  feedbackSuccess: string;
  feedbackSuccessFr: string;
  hint: string;
  hintFr: string;
}

export interface GuidedScenario {
  id: string;
  canonicalLabId: string;
  track: 'maintenance' | 'networking';
  assembly: HardwareAssemblyId;
  title: string;
  titleFr: string;
  symptom: string;
  symptomFr: string;
  brief: string;
  briefFr: string;
  badge: string;
  steps: GuidedScenarioStep[];
  passThreshold: number;
}

export interface PartTelemetrySpec {
  partId: string;
  assembly: HardwareAssemblyId;
  label: string;
  labelFr: string;
  category: string;
  categoryFr: string;
  nominalReading: string;
  nominalReadingFr: string;
  faultedReading: string;
  faultedReadingFr: string;
  repairedReading: string;
  repairedReadingFr: string;
  specs: string;
  specsFr: string;
  maintenanceTip: string;
  maintenanceTipFr: string;
  esdSensitive: boolean;
}

export interface ScenarioEvalResult {
  score: number;
  maxScore: number;
  passed: boolean;
  completedStepIds: string[];
  nextStep: GuidedScenarioStep | null;
}

export interface Hardware3dActionEvent {
  stepId?: string;
  toolUsed: MaintenanceTool;
  partId: string;
  elapsedMs?: number;
}

export interface Hardware3dEvaluationResult {
  scenarioId: string;
  canonicalLabId: string;
  labTitle: string;
  track: 'maintenance' | 'networking';
  assembly: HardwareAssemblyId;
  score: number;
  maxScore: number;
  passed: boolean;
  esdGrounded: boolean;
  esdViolationCount: number;
  stepsCompleted: string[];
  totalSteps: number;
  notes: string;
}

export const HARDWARE_ASSEMBLIES: HardwareAssemblyMeta[] = [
  {
    id: 'atx_bench',
    name: 'ATX Diagnostic Workbench',
    nameFr: 'Banc de Diagnostic ATX',
    shortLabel: 'ATX Bench',
    shortLabelFr: 'Banc ATX',
    subtitle:
      'Open-air steel test frame with motherboard, VRM, DDR4 DIMMs, NVMe, CPU cooler & 24-pin PSU',
    subtitleFr:
      'Châssis de test ouvert avec carte mère, VRM, barrettes DDR4, NVMe, ventirad CPU et alim 24 broches',
    examAlignment: 'CompTIA A+ Core 1 (220-1101)',
    track: 'maintenance',
  },
  {
    id: 'catalyst_switch',
    name: 'Catalyst 24P + SFP+ Switch',
    nameFr: 'Switch Catalyst 24P + SFP+',
    shortLabel: 'Catalyst Switch',
    shortLabelFr: 'Switch Catalyst',
    subtitle:
      '1U enterprise L2/L3 chassis with 24x RJ-45, 4x SFP+ uplinks, dual hot-swap PSUs & side blowers',
    subtitleFr:
      'Châssis L2/L3 1U avec 24 ports RJ-45, 4 liens SFP+, double alimentation hot-swap et ventilateurs latéraux',
    examAlignment: 'Cisco CCNA 200-301 Layer 1/2',
    track: 'networking',
  },
  {
    id: 'network_rack',
    name: '12U Enterprise Network Rack',
    nameFr: 'Baie Réseau Entreprise 12U',
    shortLabel: 'Network Rack',
    shortLabelFr: 'Baie Réseau 12U',
    subtitle:
      'Open-frame 12U cabinet with ToR switch, Cat6A patch bay, dual 1U compute nodes & Smart-UPS PDU',
    subtitleFr:
      'Baie 12U avec switch ToR, panneau de brassage Cat6A, double serveur 1U et bandeau PDU Smart-UPS',
    examAlignment: 'CompTIA Network+ & Data Center Ops',
    track: 'networking',
  },
];

export const GUIDED_SCENARIOS: GuidedScenario[] = [
  {
    id: 'psu_12v_sag',
    canonicalLabId: '3d-hw-psu-12v-sag',
    track: 'maintenance',
    assembly: 'atx_bench',
    badge: 'CompTIA A+',
    title: '01. ATX +12V Rail Voltage Sag',
    titleFr: '01. Chute de Tension Rail ATX +12V',
    symptom: 'Bench fans spin briefly then trip; POST code stalls before video init.',
    symptomFr: 'Les ventilateurs démarrent brièvement puis coupent ; le POST fige avant l’affichage.',
    brief:
      'Ground yourself with the ESD strap, probe the 24-pin ATX / PSU rail with the multimeter, swap the failing PSU module, and re-verify +12.04V.',
    briefFr:
      'Reliez votre bracelet ESD au châssis, mesurez le rail +12V au multimètre, remplacez le bloc d’alimentation défaillant puis re-vérifiez +12,04V.',
    passThreshold: 80,
    steps: [
      {
        id: 'esd_ground',
        label: 'Attach ESD Wrist Strap to bench chassis',
        labelFr: 'Attacher le bracelet ESD au châssis du banc',
        requiredTool: 'esd_strap',
        targetPartIds: ['bench_chassis', 'motherboard', 'psu_unit'],
        points: 20,
        feedbackSuccess: 'ESD strap bonded to chassis ground (<1 MOhm bleed path active).',
        feedbackSuccessFr: 'Bracelet ESD relié à la terre du châssis (<1 MOhm actif).',
        hint: 'Select ESD Strap and click the test bench frame or chassis before touching components.',
        hintFr: 'Sélectionnez le Bracelet ESD et cliquez sur le châssis avant toute manipulation.',
      },
      {
        id: 'probe_fault_rail',
        label: 'Probe 24-pin ATX harness / PSU rail (+12V sag check)',
        labelFr: 'Sonder le faisceau ATX 24 broches / rail PSU (+12V)',
        requiredTool: 'multimeter',
        targetPartIds: ['atx_harness', 'psu_unit'],
        points: 25,
        feedbackSuccess:
          'Multimeter reads +9.82V DC on +12V rail (OUT OF SPEC: ATX tolerance requires +11.40V to +12.60V).',
        feedbackSuccessFr:
          'Le multimètre indique +9,82V DC sur le rail +12V (HORS NORME : +11,40V à +12,60V requis).',
        hint: 'Switch to Multimeter Probe and click the 24-pin ATX harness or PSU unit.',
        hintFr: 'Passez au Multimètre et cliquez sur le faisceau ATX 24 broches ou l’alimentation.',
      },
      {
        id: 'swap_psu',
        label: 'Replace degraded 650W modular PSU unit',
        labelFr: 'Remplacer l’alimentation modulaire 650W défaillante',
        requiredTool: 'swap_reseat',
        targetPartIds: ['psu_unit'],
        points: 35,
        feedbackSuccess: 'Swapped faulty PSU for calibrated 80+ Gold unit; ripple suppressed.',
        feedbackSuccessFr: 'Alimentation remplacée par un bloc 80+ Gold calibré ; ondulation supprimée.',
        hint: 'Use Swap / Reseat tool on the PSU module at the right side of the bench.',
        hintFr: 'Utilisez Remplacer / Réenficher sur le bloc d’alimentation à droite du banc.',
      },
      {
        id: 'verify_12v',
        label: 'Re-probe ATX rail to confirm +12.04V DC nominal',
        labelFr: 'Re-mesurer le rail ATX pour confirmer +12,04V DC nominal',
        requiredTool: 'multimeter',
        targetPartIds: ['atx_harness', 'psu_unit'],
        points: 20,
        feedbackSuccess: 'Verified +12.04V DC (+/-0.3%), +5.01V DC, and PG signal 310ms — PASS.',
        feedbackSuccessFr: 'Rail +12,04V DC (±0,3%), +5,01V DC et signal PG 310ms confirmés — VALIDÉ.',
        hint: 'Probe the 24-pin ATX harness or PSU again with the Multimeter to sign off repair.',
        hintFr: 'Re-sondez le faisceau ATX ou l’alimentation au multimètre pour clôturer la réparation.',
      },
    ],
  },
  {
    id: 'dimm_post_55',
    canonicalLabId: '3d-hw-dimm-post-55',
    track: 'maintenance',
    assembly: 'atx_bench',
    badge: 'CompTIA A+',
    title: '02. POST 0x55 Memory Init Failure',
    titleFr: '02. Échec d’Initialisation Mémoire POST 0x55',
    symptom: 'Motherboard diagnostic display stuck on amber 0x55 with 3 short DRAM beeps.',
    symptomFr: 'L’afficheur diagnostic reste bloqué sur 0x55 ambre avec 3 bips courts DRAM.',
    brief:
      'Bond ESD protection, inspect the POST 7-segment LED, reseat DDR4 DIMM-B2, and verify POST code advances to 0x7F.',
    briefFr:
      'Branchez la protection ESD, inspectez l’afficheur 7 segments POST, réenfichez la barrette DDR4 DIMM-B2 et vérifiez le code 0x7F.',
    passThreshold: 80,
    steps: [
      {
        id: 'esd_ground',
        label: 'Attach ESD Wrist Strap to bench chassis',
        labelFr: 'Attacher le bracelet ESD au châssis',
        requiredTool: 'esd_strap',
        targetPartIds: ['bench_chassis', 'motherboard', 'dimm_b2'],
        points: 20,
        feedbackSuccess: 'ESD strap connected to test bench ground lug.',
        feedbackSuccessFr: 'Bracelet ESD connecté à la borne de terre du banc.',
        hint: 'Select ESD Strap and click the bench frame or motherboard.',
        hintFr: 'Sélectionnez le Bracelet ESD et cliquez sur le châssis ou la carte mère.',
      },
      {
        id: 'inspect_post',
        label: 'Inspect POST hex display (0x55 Memory Not Installed)',
        labelFr: 'Inspecter l’afficheur hexadécimal POST (0x55 Mémoire absente)',
        requiredTool: 'inspect',
        targetPartIds: ['post_display'],
        points: 25,
        feedbackSuccess: 'POST code 0x55 confirms DRAM Channel B training failure on DIMM_B2.',
        feedbackSuccessFr: 'Le code POST 0x55 confirme l’échec d’entraînement DRAM Canal B sur DIMM_B2.',
        hint: 'Use Inspect tool and click the 7-segment POST display on the front-left PCB corner.',
        hintFr: 'Utilisez Inspecter et cliquez sur l’afficheur POST 7 segments avant gauche.',
      },
      {
        id: 'reseat_dimm',
        label: 'Reseat & latch DDR4 DIMM-B2 module',
        labelFr: 'Réenficher et verrouiller la barrette DDR4 DIMM-B2',
        requiredTool: 'swap_reseat',
        targetPartIds: ['dimm_b2', 'dimm_a2'],
        points: 35,
        feedbackSuccess: 'Cleaned gold edge contacts and locked DDR4 DIMM-B2 retention clips.',
        feedbackSuccessFr: 'Contacts dorés nettoyés et loquets de rétention DDR4 DIMM-B2 verrouillés.',
        hint: 'Select Swap / Reseat and click the amber-flagged DDR4 DIMM stick.',
        hintFr: 'Sélectionnez Remplacer / Réenficher et cliquez sur la barrette DDR4 signalée.',
      },
      {
        id: 'verify_post_ok',
        label: 'Inspect POST display to confirm 0x7F Boot Ready',
        labelFr: 'Inspecter l’afficheur POST pour confirmer 0x7F Prêt',
        requiredTool: 'inspect',
        targetPartIds: ['post_display'],
        points: 20,
        feedbackSuccess: 'POST display transitioned to emerald 0x7F — Dual-Channel DDR4-3200 OK.',
        feedbackSuccessFr: 'Afficheur POST passé à 0x7F vert — DDR4-3200 Dual-Channel OK.',
        hint: 'Inspect the 7-segment POST display once more to verify 0x7F.',
        hintFr: 'Inspectez de nouveau l’afficheur POST 7 segments pour vérifier 0x7F.',
      },
    ],
  },
  {
    id: 'thermal_throttle',
    canonicalLabId: '3d-hw-thermal-throttle',
    track: 'maintenance',
    assembly: 'atx_bench',
    badge: 'CompTIA A+',
    title: '03. CPU Thermal Throttle & Dried TIM',
    titleFr: '03. Surchauffe CPU & Pâte Thermique Sèche',
    symptom: 'CPU package hits 96°C within 15 seconds; clock drops to 800 MHz.',
    symptomFr: 'Le processeur atteint 96°C en 15 secondes ; la fréquence chute à 800 MHz.',
    brief:
      'Secure ESD grounding, inspect CPU cooler temperature/RPM, reseat cooler with fresh thermal paste, and verify steady idle thermals.',
    briefFr:
      'Activez la mise à la terre ESD, inspectez la température/RPM du ventirad CPU, appliquez une nouvelle pâte thermique puis re-vérifiez.',
    passThreshold: 80,
    steps: [
      {
        id: 'esd_ground',
        label: 'Attach ESD Wrist Strap before servicing socket',
        labelFr: 'Attacher le bracelet ESD avant d’intervenir sur le socket',
        requiredTool: 'esd_strap',
        targetPartIds: ['bench_chassis', 'motherboard', 'cpu_cooler'],
        points: 20,
        feedbackSuccess: 'ESD wrist strap grounded.',
        feedbackSuccessFr: 'Bracelet ESD relié à la terre.',
        hint: 'Use ESD Strap on the bench frame or motherboard.',
        hintFr: 'Utilisez le Bracelet ESD sur le châssis ou la carte mère.',
      },
      {
        id: 'inspect_cooler',
        label: 'Inspect CPU Cooler RPM & Package Temp',
        labelFr: 'Inspecter les RPM du ventirad et la température CPU',
        requiredTool: 'inspect',
        targetPartIds: ['cpu_cooler'],
        points: 25,
        feedbackSuccess: 'Readout: 96°C CPU die, 410 RPM stalled PWM hub, fractured thermal compound.',
        feedbackSuccessFr: 'Lecture : 96°C die CPU, ventilateur PWM ralenti à 410 RPM, pâte craquelée.',
        hint: 'Use Inspect tool on the cylindrical copper-base CPU cooler assembly.',
        hintFr: 'Utilisez Inspecter sur le ventirad CPU cylindrique à base cuivre.',
      },
      {
        id: 'service_cooler',
        label: 'Repaste & swap PWM CPU Cooler assembly',
        labelFr: 'Renouveler la pâte thermique et remplacer le ventirad PWM',
        requiredTool: 'swap_reseat',
        targetPartIds: ['cpu_cooler'],
        points: 35,
        feedbackSuccess: 'Applied pea-sized TIM dot and mounted fresh 4-pin PWM tower cooler.',
        feedbackSuccessFr: 'Pâte thermique appliquée et nouveau ventirad PWM 4 broches fixé en croix.',
        hint: 'Use Swap / Reseat on the CPU Cooler assembly.',
        hintFr: 'Utilisez Remplacer / Réenficher sur le ventirad CPU.',
      },
      {
        id: 'verify_thermals',
        label: 'Confirm nominal 41°C & 1,850 RPM cooling',
        labelFr: 'Confirmer le refroidissement nominal à 41°C & 1 850 RPM',
        requiredTool: 'inspect',
        targetPartIds: ['cpu_cooler'],
        points: 20,
        feedbackSuccess: 'Thermal telemetry stabilized at 41.2°C @ 1,850 RPM — PASS.',
        feedbackSuccessFr: 'Télémétrie thermique stabilisée à 41,2°C @ 1 850 RPM — VALIDÉ.',
        hint: 'Inspect the CPU cooler again to confirm recovery.',
        hintFr: 'Inspectez de nouveau le ventirad CPU pour confirmer la reprise.',
      },
    ],
  },
  {
    id: 'sfp_port_flap',
    canonicalLabId: '3d-net-sfp-port-flap',
    track: 'networking',
    assembly: 'catalyst_switch',
    badge: 'Cisco CCNA',
    title: '04. SFP+ Uplink Carrier Flap (Gi1/0/1)',
    titleFr: '04. Battement Lien Optique SFP+ (Gi1/0/1)',
    symptom: '10GbE fiber trunk drops packets every 9 seconds; DOM RX optical power -26.4 dBm.',
    symptomFr: 'Le lien fibre 10GbE perd des paquets toutes les 9s ; puissance Rx DOM à -26,4 dBm.',
    brief:
      'Ground with ESD strap, probe the SFP+ optical cages for DOM dBm levels, swap the degraded 10GBASE-SR transceiver, and confirm -2.1 dBm link up.',
    briefFr:
      'Connectez le bracelet ESD, sondez les cages optiques SFP+ (DOM), remplacez le module 10GBASE-SR dégradé et vérifiez le signal -2,1 dBm.',
    passThreshold: 80,
    steps: [
      {
        id: 'esd_ground',
        label: 'Attach ESD Strap to switch chassis ear',
        labelFr: 'Attacher le bracelet ESD à l’équerre du châssis switch',
        requiredTool: 'esd_strap',
        targetPartIds: ['switch_chassis', 'rack_ears'],
        points: 20,
        feedbackSuccess: 'Chassis ESD lug bonded.',
        feedbackSuccessFr: 'Mise à la terre ESD du châssis établie.',
        hint: 'Click the Catalyst switch chassis or rack mount ear with ESD Strap.',
        hintFr: 'Cliquez sur le châssis Catalyst ou les équerres de rack avec le Bracelet ESD.',
      },
      {
        id: 'probe_sfp',
        label: 'Probe SFP+ Uplink Cage (DOM Optical Rx)',
        labelFr: 'Sonder la cage optique SFP+ (Réception Rx DOM)',
        requiredTool: 'multimeter',
        targetPartIds: ['sfp_cages', 'sfp_transceiver_1'],
        points: 25,
        feedbackSuccess: 'Optical DOM Rx = -26.4 dBm (ALARM LOW); laser bias current spiking at 41 mA.',
        feedbackSuccessFr: 'Rx DOM = -26,4 dBm (ALARME BASSE) ; courant de polarisation laser à 41 mA.',
        hint: 'Select Multimeter Probe and click the right-hand SFP+ optical uplink cage/transceiver.',
        hintFr: 'Prenez le Multimètre et cliquez sur la cage/émetteur SFP+ à droite du switch.',
      },
      {
        id: 'swap_sfp',
        label: 'Swap degraded 10GBASE-SR SFP+ transceiver',
        labelFr: 'Remplacer l’émetteur optique SFP+ 10GBASE-SR dégradé',
        requiredTool: 'swap_reseat',
        targetPartIds: ['sfp_transceiver_1', 'sfp_cages'],
        points: 35,
        feedbackSuccess: 'Pulled bail latch, inspected LC ferrule, seated clean Cisco SFP-10G-SR optic.',
        feedbackSuccessFr: 'Loquet ouvert, férule LC contrôlée, nouvel émetteur Cisco SFP-10G-SR enclenché.',
        hint: 'Use Swap / Reseat on the flagged SFP+ transceiver.',
        hintFr: 'Utilisez Remplacer / Réenficher sur le module SFP+ signalé.',
      },
      {
        id: 'verify_sfp',
        label: 'Re-probe SFP+ DOM Rx to verify -2.1 dBm nominal',
        labelFr: 'Re-sonder la cage SFP+ pour valider -2,1 dBm nominal',
        requiredTool: 'multimeter',
        targetPartIds: ['sfp_transceiver_1', 'sfp_cages'],
        points: 20,
        feedbackSuccess: '10GbE trunk steady UP/UP: Optical Rx -2.1 dBm, 0 CRC errors — PASS.',
        feedbackSuccessFr: 'Lien trunk 10GbE UP/UP stable : Rx -2,1 dBm, 0 erreur CRC — VALIDÉ.',
        hint: 'Probe the SFP+ cage/transceiver again with the Multimeter.',
        hintFr: 'Re-sondez l’émetteur SFP+ au multimètre pour confirmer.',
      },
    ],
  },
  {
    id: 'rack_patch_recovery',
    canonicalLabId: '3d-net-rack-patch-recovery',
    track: 'networking',
    assembly: 'network_rack',
    badge: 'Infra Ops',
    title: '05. 12U Rack Uplink & PDU Breaker Recovery',
    titleFr: '05. Reprise Lien Montant Baie 12U & Disjoncteur PDU',
    symptom: 'Rack Bay B reports degraded core uplink and tripped redundant PDU bus B.',
    symptomFr: 'La baie B signale un lien cœur dégradé et un disjoncteur PDU bus B déclenché.',
    brief:
      'Inspect the Smart-UPS PDU load bank, swap the damaged Cat6A patch jumper on the patch bay, reset/swap the tripped PDU feed, and verify 10GbE rack health.',
    briefFr:
      'Inspectez le PDU Smart-UPS en pied de baie, remplacez le cordon Cat6A endommagé, réarmez le bus PDU B et vérifiez le switch ToR.',
    passThreshold: 80,
    steps: [
      {
        id: 'inspect_pdu',
        label: 'Inspect bottom Smart-UPS / Rack PDU load panel',
        labelFr: 'Inspecter le bandeau PDU / Smart-UPS en bas de baie',
        requiredTool: 'inspect',
        targetPartIds: ['rack_pdu'],
        points: 25,
        feedbackSuccess: 'Bus B breaker tripped (0.0 kW); Bus A carrying 2.4 kW (88% surge warning).',
        feedbackSuccessFr: 'Bus B déclenché (0,0 kW) ; Bus A porte 2,4 kW (alerte surcharge 88%).',
        hint: 'Use Inspect on the bottom Smart-UPS / PDU unit inside the 12U rack.',
        hintFr: 'Utilisez Inspecter sur l’unité Smart-UPS / PDU tout en bas de la baie 12U.',
      },
      {
        id: 'swap_patch',
        label: 'Swap crimped Cat6A jumper at Patch Panel bay',
        labelFr: 'Remplacer le cordon de brassage Cat6A pincé sur le panneau',
        requiredTool: 'swap_reseat',
        targetPartIds: ['patch_cables', 'patch_panel'],
        points: 30,
        feedbackSuccess: 'Replaced kinked Cat6A trunk jumper (Wiremap T568B certified to 10GBASE-T).',
        feedbackSuccessFr: 'Cordon Cat6A remplacé (continuité T568B certifiée 10GBASE-T).',
        hint: 'Select Swap / Reseat and click the Patch Panel or copper jumper harness.',
        hintFr: 'Utilisez Remplacer / Réenficher sur le panneau de brassage ou les cordons cuivre.',
      },
      {
        id: 'restore_pdu',
        label: 'Reset / Reseat Rack PDU redundant breaker module',
        labelFr: 'Réarmer / Remplacer le module disjoncteur du PDU de baie',
        requiredTool: 'swap_reseat',
        targetPartIds: ['rack_pdu'],
        points: 25,
        feedbackSuccess: 'Bus B PDU breaker restored; dual-feed load balanced at 1.2 kW + 1.2 kW.',
        feedbackSuccessFr: 'Disjoncteur PDU Bus B réarmé ; charge équilibrée 1,2 kW + 1,2 kW.',
        hint: 'Use Swap / Reseat on the bottom Smart-UPS / PDU module.',
        hintFr: 'Utilisez Remplacer / Réenficher sur le module Smart-UPS / PDU en bas.',
      },
      {
        id: 'probe_tor',
        label: 'Probe Top-of-Rack Switch uplink bus voltage & link',
        labelFr: 'Sonder le switch Top-of-Rack (alimentation & lien LACP)',
        requiredTool: 'multimeter',
        targetPartIds: ['tor_switch'],
        points: 20,
        feedbackSuccess: 'ToR Switch dual-PSU +12V bus nominal and LACP Port-Channel UP — PASS.',
        feedbackSuccessFr: 'Bus +12V double PSU du switch ToR nominal et agrégation LACP UP — VALIDÉ.',
        hint: 'Probe the Top-of-Rack Switch near the top of the 12U rack with the Multimeter.',
        hintFr: 'Sondez le switch ToR en haut de la baie 12U avec le Multimètre.',
      },
    ],
  },
];

export const PART_TELEMETRY: Record<string, PartTelemetrySpec> = {
  // ATX Bench
  bench_chassis: {
    partId: 'bench_chassis',
    assembly: 'atx_bench',
    label: 'Open-Air Steel Test Bench Frame',
    labelFr: 'Châssis de Banc Acier Ouvert',
    category: 'Chassis & Ground',
    categoryFr: 'Châssis & Terre',
    nominalReading: 'Chassis Earth < 0.8 Ohm',
    nominalReadingFr: 'Terre Châssis < 0,8 Ohm',
    faultedReading: 'Chassis Earth < 0.8 Ohm',
    faultedReadingFr: 'Terre Châssis < 0,8 Ohm',
    repairedReading: 'ESD Wrist Strap Bonded (1 MOhm safety resistor)',
    repairedReadingFr: 'Bracelet ESD relié (résistance de sécurité 1 MOhm)',
    specs: 'Anodized 2mm cold-rolled steel frame, brass motherboard standoffs, banana-jack ESD ground lug.',
    specsFr: 'Châssis acier 2mm anodisé, entretoises laiton, borne banane ESD.',
    maintenanceTip: 'Always bond your ESD strap to bare frame metal before touching unshielded CMOS/DRAM.',
    maintenanceTipFr: 'Reliez toujours le bracelet ESD au métal nu avant de toucher les composants sensibles.',
    esdSensitive: false,
  },
  motherboard: {
    partId: 'motherboard',
    assembly: 'atx_bench',
    label: 'ATX Server/Workstation Motherboard',
    labelFr: 'Carte Mère Serveur/Station ATX',
    category: 'System Board',
    categoryFr: 'Carte Système',
    nominalReading: 'VRM Core 1.24V · Standby +3.3VSB OK',
    nominalReadingFr: 'VRM Cœur 1,24V · Veille +3,3VSB OK',
    faultedReading: 'Brownout Detect · VRM Ripple > 95 mV',
    faultedReadingFr: 'Sous-tension détectée · Ondulation VRM > 95 mV',
    repairedReading: 'VRM Core 1.25V · Ripple 12 mV (PASS)',
    repairedReadingFr: 'VRM Cœur 1,25V · Ondulation 12 mV (VALIDÉ)',
    specs: 'Standard ATX 305x244mm 6-layer PCB, 12-phase VRM heatsink, LGA socket, dual PCIe x16 slots.',
    specsFr: 'PCB ATX 6 couches 305x244mm, VRM 12 phases, socket LGA, double PCIe x16.',
    maintenanceTip: 'Verify all 9 brass standoffs align with mounting holes to prevent rear PCB short circuits.',
    maintenanceTipFr: 'Vérifiez l’alignement des 9 entretoises laiton pour éviter tout court-circuit arrière.',
    esdSensitive: true,
  },
  cpu_cooler: {
    partId: 'cpu_cooler',
    assembly: 'atx_bench',
    label: 'Copper-Core PWM CPU Cooler',
    labelFr: 'Ventirad CPU PWM Cœur Cuivre',
    category: 'Thermal Assembly',
    categoryFr: 'Ensemble Thermique',
    nominalReading: '41.2°C Die · 1,850 RPM PWM',
    nominalReadingFr: '41,2°C Die · 1 850 RPM PWM',
    faultedReading: '96.4°C THROTTLE · 410 RPM Stalled',
    faultedReadingFr: '96,4°C SURCHAUFFE · 410 RPM Bloqué',
    repairedReading: '41.2°C Nominal · 1,850 RPM (PASS)',
    repairedReadingFr: '41,2°C Nominal · 1 850 RPM (VALIDÉ)',
    specs: 'Machined copper coldplate, concentric radial fin stack, 4-pin PWM axial fan (500–2400 RPM).',
    specsFr: 'Base cuivre usinée, ailettes radiales, ventilateur axial PWM 4 broches (500–2400 RPM).',
    maintenanceTip: 'Clean cured thermal paste with 99% isopropyl alcohol before re-torquing mounting screws in an X-pattern.',
    maintenanceTipFr: 'Nettoyez l’ancienne pâte à l’alcool isopropylique 99% puis vissez en croix.',
    esdSensitive: true,
  },
  dimm_a2: {
    partId: 'dimm_a2',
    assembly: 'atx_bench',
    label: 'DDR4-3200 ECC UDIMM (Slot A2)',
    labelFr: 'Barrette DDR4-3200 ECC (Slot A2)',
    category: 'System Memory',
    categoryFr: 'Mémoire Système',
    nominalReading: '1.20V VDD · 16 GB SPD OK',
    nominalReadingFr: '1,20V VDD · 16 Go SPD OK',
    faultedReading: '1.20V VDD · Single-Channel Fallback',
    faultedReadingFr: '1,20V VDD · Mode Canal Unique',
    repairedReading: '1.20V VDD · Dual-Channel Active',
    repairedReadingFr: '1,20V VDD · Dual-Channel Actif',
    specs: '288-pin DDR4-3200 PC4-25600, 1.2V VDD, 2.5V VPP.',
    specsFr: 'DDR4-3200 288 broches PC4-25600, 1,2V VDD.',
    maintenanceTip: 'Align the key notch carefully and press evenly until both retention latches click.',
    maintenanceTipFr: 'Alignez le détrompeur et appuyez uniformément jusqu’au clic des deux loquets.',
    esdSensitive: true,
  },
  dimm_b2: {
    partId: 'dimm_b2',
    assembly: 'atx_bench',
    label: 'DDR4-3200 ECC UDIMM (Slot B2)',
    labelFr: 'Barrette DDR4-3200 ECC (Slot B2)',
    category: 'System Memory',
    categoryFr: 'Mémoire Système',
    nominalReading: '1.20V VDD · 16 GB Training OK',
    nominalReadingFr: '1,20V VDD · 16 Go OK',
    faultedReading: 'OPEN CONTACT · POST 0x55',
    faultedReadingFr: 'CONTACT OUVERT · POST 0x55',
    repairedReading: '1.20V VDD · Dual-Channel Verified',
    repairedReadingFr: '1,20V VDD · Dual-Channel Vérifié',
    specs: '288-pin DDR4-3200 module populated in Channel B2.',
    specsFr: 'Module DDR4-3200 288 broches installé sur le canal B2.',
    maintenanceTip: 'Oxidation or unlatched edge fingers trigger POST 0x55 or 3-beep DRAM errors.',
    maintenanceTipFr: 'L’oxydation ou un loquet ouvert provoquent le code POST 0x55 (3 bips DRAM).',
    esdSensitive: true,
  },
  nvme_ssd: {
    partId: 'nvme_ssd',
    assembly: 'atx_bench',
    label: 'M.2 2280 NVMe PCIe Gen4 SSD',
    labelFr: 'SSD NVMe M.2 2280 PCIe Gen4',
    category: 'Storage',
    categoryFr: 'Stockage',
    nominalReading: 'SMART Health 99% · 46°C',
    nominalReadingFr: 'Santé SMART 99% · 46°C',
    faultedReading: 'SMART Health 99% · 46°C',
    faultedReadingFr: 'Santé SMART 99% · 46°C',
    repairedReading: 'PCIe 4.0 x4 Link Active · 44°C',
    repairedReadingFr: 'Lien PCIe 4.0 x4 Actif · 44°C',
    specs: 'M-Key NVMe 1.4 SSD with graphene thermal spreader.',
    specsFr: 'SSD NVMe 1.4 clé M avec dissipateur graphène.',
    maintenanceTip: 'Verify M.2 standoff height before tightening the M2x3 retention screw to avoid PCB bow.',
    maintenanceTipFr: 'Vérifiez la hauteur de l’entretoise M.2 avant de serrer la vis M2x3.',
    esdSensitive: true,
  },
  psu_unit: {
    partId: 'psu_unit',
    assembly: 'atx_bench',
    label: '650W 80+ Gold Modular ATX PSU',
    labelFr: 'Alimentation Modulaire ATX 650W 80+ Gold',
    category: 'Power Subsystem',
    categoryFr: 'Sous-système Alimentation',
    nominalReading: '+12.04V · +5.01V · +3.32V',
    nominalReadingFr: '+12,04V · +5,01V · +3,32V',
    faultedReading: '+9.82V SAG · Ripple 180mV (FAIL)',
    faultedReadingFr: 'CHUTE +9,82V · Ondulation 180mV (ÉCHEC)',
    repairedReading: '+12.04V · +5.01V · PG 310ms (PASS)',
    repairedReadingFr: '+12,04V · +5,01V · PG 310ms (VALIDÉ)',
    specs: 'Single-rail 54A +12V output, active PFC, ATX12V v2.52 24-pin + 8-pin EPS.',
    specsFr: 'Rail unique 54A +12V, PFC actif, ATX12V v2.52 24 broches + EPS 8 broches.',
    maintenanceTip: 'ATX specification tolerance is +/-5% on +12V (+11.40V to +12.60V).',
    maintenanceTipFr: 'La norme ATX impose ±5% sur le +12V (+11,40V à +12,60V).',
    esdSensitive: true,
  },
  atx_harness: {
    partId: 'atx_harness',
    assembly: 'atx_bench',
    label: '24-Pin ATX Main Power Harness',
    labelFr: 'Faisceau Principal ATX 24 Broches',
    category: 'Power Distribution',
    categoryFr: 'Distribution Électrique',
    nominalReading: 'Pin 10/11 (+12V): +12.04V DC',
    nominalReadingFr: 'Broche 10/11 (+12V) : +12,04V DC',
    faultedReading: 'Pin 10/11 (+12V): +9.82V DC (FAIL)',
    faultedReadingFr: 'Broche 10/11 (+12V) : +9,82V DC (ÉCHEC)',
    repairedReading: 'Pin 10/11 (+12V): +12.04V DC (PASS)',
    repairedReadingFr: 'Broche 10/11 (+12V) : +12,04V DC (VALIDÉ)',
    specs: '18AWG sleeved bundle carrying +3.3V, +5V, +5VSB (Pin 9), PS_ON# (Pin 16), PWR_OK (Pin 8).',
    specsFr: 'Faisceau 18AWG : +3,3V, +5V, +5VSB (Pin 9), PS_ON# (Pin 16), PWR_OK (Pin 8).',
    maintenanceTip: 'Probe Pin 9 (+5VSB) to ground (COM) before bridging Pin 16 (PS_ON#) to GND.',
    maintenanceTipFr: 'Mesurez la broche 9 (+5VSB) par rapport à la masse avant de ponter PS_ON# (Pin 16).',
    esdSensitive: false,
  },
  post_display: {
    partId: 'post_display',
    assembly: 'atx_bench',
    label: '7-Segment Dual Hex POST Display',
    labelFr: 'Afficheur Diagnostic POST Hex 7 Segments',
    category: 'Board Diagnostics',
    categoryFr: 'Diagnostic Carte Mère',
    nominalReading: 'Code 0x7F · Boot Hand-Off OK',
    nominalReadingFr: 'Code 0x7F · Démarrage OK',
    faultedReading: 'Code 0x55 · DRAM Init Halt',
    faultedReadingFr: 'Code 0x55 · Arrêt Init DRAM',
    repairedReading: 'Code 0x7F · All Rails & DRAM OK',
    repairedReadingFr: 'Code 0x7F · Tensions & DRAM OK',
    specs: 'Onboard Port 80h diagnostic LED readout.',
    specsFr: 'Afficheur LED Port 80h intégré.',
    maintenanceTip: 'Decode the hex status against AMI/Phoenix POST tables prior to tearing down the CPU.',
    maintenanceTipFr: 'Décodez le code hexa dans la table POST AMI/Phoenix avant de démonter le CPU.',
    esdSensitive: false,
  },

  // Catalyst Switch
  switch_chassis: {
    partId: 'switch_chassis',
    assembly: 'catalyst_switch',
    label: 'Catalyst 24P 1U Aluminum Chassis',
    labelFr: 'Châssis Aluminium Catalyst 24P 1U',
    category: 'Network Chassis',
    categoryFr: 'Châssis Réseau',
    nominalReading: 'IOS-XE Nominal · 34°C Intake',
    nominalReadingFr: 'IOS-XE Nominal · Admission 34°C',
    faultedReading: 'Syslog: %XCVR-4-RX_POWER_LOW',
    faultedReadingFr: 'Syslog : %XCVR-4-RX_POWER_LOW',
    repairedReading: 'All Interfaces Healthy · 33°C',
    repairedReadingFr: 'Toutes Interfaces Saines · 33°C',
    specs: '1U rackmount 445x320x44mm anodized aluminum enclosure with side-to-back airflow.',
    specsFr: 'Boîtier rack 1U 445x320x44mm flux d’air latéral vers l’arrière.',
    maintenanceTip: 'Check intake bezel dust filters and side exhaust clearance inside enclosed cabinets.',
    maintenanceTipFr: 'Vérifiez les filtres d’admission et le dégagement latéral dans l’armoire.',
    esdSensitive: false,
  },
  rack_ears: {
    partId: 'rack_ears',
    assembly: 'catalyst_switch',
    label: '19-Inch EIA-310 Rack Mount Ears',
    labelFr: 'Équerres de Fixation Rack 19" EIA-310',
    category: 'Mounting Hardware',
    categoryFr: 'Matériel de Montage',
    nominalReading: 'Ground Lug Bonded',
    nominalReadingFr: 'Borne de Terre Reliée',
    faultedReading: 'Ground Lug Bonded',
    faultedReadingFr: 'Borne de Terre Reliée',
    repairedReading: 'ESD & Chassis Ground Verified',
    repairedReadingFr: 'Masse ESD & Châssis Vérifiée',
    specs: 'Heavy-gauge L-brackets for 19-inch 2-post or 4-post rack rails.',
    specsFr: 'Équerres acier renforcé pour montants 19 pouces.',
    maintenanceTip: 'Use bare-metal serrated washers on at least one rack screw for rack bonding.',
    maintenanceTipFr: 'Utilisez une rondelle éventail sur au moins une vis pour la liaison de masse.',
    esdSensitive: false,
  },
  rj45_bank: {
    partId: 'rj45_bank',
    assembly: 'catalyst_switch',
    label: '24x 10/100/1000BASE-T RJ-45 Bank',
    labelFr: 'Bloc 24 Ports RJ-45 Gigabit PoE+',
    category: 'Access Ports',
    categoryFr: 'Ports d’Accès',
    nominalReading: '22/24 Ports UP · PoE+ 142W/370W',
    nominalReadingFr: '22/24 Ports UP · PoE+ 142W/370W',
    faultedReading: '22/24 Ports UP · PoE+ 142W/370W',
    faultedReadingFr: '22/24 Ports UP · PoE+ 142W/370W',
    repairedReading: '24/24 Ports Nominal · 0 CRC Errors',
    repairedReadingFr: '24/24 Ports Nominaux · 0 Erreur CRC',
    specs: 'Triple 8-port shielded magnetics blocks supporting IEEE 802.3at PoE+.',
    specsFr: 'Triple bloc 8 ports blindé compatible IEEE 802.3at PoE+.',
    maintenanceTip: 'Inspect RJ-45 spring pins for bent gold contacts before blaming switch ASICs.',
    maintenanceTipFr: 'Inspectez les broches dorées des ports RJ-45 avant de suspecter l’ASIC.',
    esdSensitive: false,
  },
  sfp_cages: {
    partId: 'sfp_cages',
    assembly: 'catalyst_switch',
    label: '4x 10GbE SFP+ Uplink Cage Module',
    labelFr: 'Module 4 Cages Optiques SFP+ 10GbE',
    category: 'Fiber Uplinks',
    categoryFr: 'Liens Montants Fibre',
    nominalReading: 'Gi1/0/1–4 · 3.30V Cage Bias',
    nominalReadingFr: 'Gi1/0/1–4 · Polarisation 3,30V',
    faultedReading: 'Gi1/0/1 RX Alarm (-26.4 dBm)',
    faultedReadingFr: 'Gi1/0/1 Alarme Rx (-26,4 dBm)',
    repairedReading: 'Gi1/0/1–4 UP/UP (-2.1 dBm)',
    repairedReadingFr: 'Gi1/0/1–4 UP/UP (-2,1 dBm)',
    specs: '4-slot EMI-shielded SFP+ module cages with DDM/DOM I2C telemetry.',
    specsFr: '4 emplacements SFP+ blindés EMI avec télémétrie DDM/DOM I2C.',
    maintenanceTip: 'Never touch exposed optical LC ferrules; clean patch cords with a one-click fiber cleaner.',
    maintenanceTipFr: 'Ne touchez jamais les férules optiques LC ; utilisez un stylo nettoyeur optique.',
    esdSensitive: true,
  },
  sfp_transceiver_1: {
    partId: 'sfp_transceiver_1',
    assembly: 'catalyst_switch',
    label: 'SFP-10G-SR Transceiver (Gi1/0/1)',
    labelFr: 'Émetteur Optique SFP-10G-SR (Gi1/0/1)',
    category: 'Optical Transceiver',
    categoryFr: 'Émetteur Optique',
    nominalReading: 'Tx -2.4 dBm · Rx -2.1 dBm · 38°C',
    nominalReadingFr: 'Tx -2,4 dBm · Rx -2,1 dBm · 38°C',
    faultedReading: 'Rx -26.4 dBm (FLAPPING) · 41 mA Bias',
    faultedReadingFr: 'Rx -26,4 dBm (BATTEMENT) · 41 mA',
    repairedReading: 'Tx -2.3 dBm · Rx -2.1 dBm (PASS)',
    repairedReadingFr: 'Tx -2,3 dBm · Rx -2,1 dBm (VALIDÉ)',
    specs: '850nm multimode SFP+ transceiver rated up to 300m on OM3 fiber.',
    specsFr: 'Module multimode 850nm SFP+ jusqu’à 300m sur fibre OM3.',
    maintenanceTip: 'Unlatch the bail handle smoothly to avoid bending the SFP+ guide rails.',
    maintenanceTipFr: 'Déverrouillez l’étrier en douceur pour ne pas tordre les rails de guidage SFP+.',
    esdSensitive: true,
  },
  switch_psu_a: {
    partId: 'switch_psu_a',
    assembly: 'catalyst_switch',
    label: 'Hot-Swap Switch PSU Bay A',
    labelFr: 'Alimentation Hot-Swap Switch Baie A',
    category: 'Redundant Power',
    categoryFr: 'Alimentation Redondante',
    nominalReading: '54.2V DC PoE Bus · 198W Load',
    nominalReadingFr: 'Bus PoE 54,2V DC · Charge 198W',
    faultedReading: '54.2V DC PoE Bus · 198W Load',
    faultedReadingFr: 'Bus PoE 54,2V DC · Charge 198W',
    repairedReading: 'Load Shared 50/50 with Bay B',
    repairedReadingFr: 'Charge partagée 50/50 avec Baie B',
    specs: '715W AC platinum hot-swap power supply with captive release latch.',
    specsFr: 'Bloc d’alimentation AC 715W Platinum échangeable à chaud.',
    maintenanceTip: 'Confirm Bay B is online before sliding out PSU Bay A under live traffic.',
    maintenanceTipFr: 'Vérifiez que la Baie B est en ligne avant de retirer la Baie A à chaud.',
    esdSensitive: true,
  },
  switch_fans: {
    partId: 'switch_fans',
    assembly: 'catalyst_switch',
    label: 'Side Cooling Blower Assembly',
    labelFr: 'Bloc Ventilateur Latéral',
    category: 'Thermal',
    categoryFr: 'Refroidissement',
    nominalReading: '4,200 RPM · 0.6 inH2O',
    nominalReadingFr: '4 200 RPM · 0,6 inH2O',
    faultedReading: '5,900 RPM (Compensating)',
    faultedReadingFr: '5 900 RPM (Compensation)',
    repairedReading: '4,100 RPM Nominal',
    repairedReadingFr: '4 100 RPM Nominal',
    specs: 'Dual hot-plug counter-rotating blowers.',
    specsFr: 'Double turbine hot-plug contra-rotative.',
    maintenanceTip: 'Replace blower trays proactively if bearing whine or tachometer variance >20% occurs.',
    maintenanceTipFr: 'Remplacez le module si le tachymètre varie de plus de 20%.',
    esdSensitive: false,
  },

  // Network Rack
  rack_frame: {
    partId: 'rack_frame',
    assembly: 'network_rack',
    label: '12U Open-Frame 19" Steel Rack',
    labelFr: 'Châssis Baie Ouverte 12U 19"',
    category: 'Cabinet Frame',
    categoryFr: 'Structure Baie',
    nominalReading: 'Plumb & Bonded · 42% U Capacity Used',
    nominalReadingFr: 'À niveau & reliée · 42% U utilisés',
    faultedReading: 'Plumb & Bonded · Bay B Alert',
    faultedReadingFr: 'À niveau · Alerte Baie B',
    repairedReading: 'Nominal Structural & Ground State',
    repairedReadingFr: 'État Structure & Terre Nominal',
    specs: 'EIA-310-E 12U welded uprights with square M6 cage-nut rails.',
    specsFr: 'Montants soudés EIA-310-E 12U avec écrous cage M6.',
    maintenanceTip: 'Load heavy UPS/battery chassis in U1–U2 at the bottom to keep center of gravity low.',
    maintenanceTipFr: 'Placez les onduleurs lourds en U1–U2 tout en bas pour abaisser le centre de gravité.',
    esdSensitive: false,
  },
  tor_switch: {
    partId: 'tor_switch',
    assembly: 'network_rack',
    label: 'Top-of-Rack Aggregation Switch (U11)',
    labelFr: 'Switch d’Agrégation Top-of-Rack (U11)',
    category: 'Core / ToR',
    categoryFr: 'Cœur / ToR',
    nominalReading: 'Dual +12V Nominal · LACP Po1 UP',
    nominalReadingFr: 'Double +12V Nominal · LACP Po1 UP',
    faultedReading: 'Po1 Degraded (1/2 Links Down)',
    faultedReadingFr: 'Po1 Dégradé (1/2 liens Down)',
    repairedReading: 'LACP Po1 20GbE Full Redundancy (PASS)',
    repairedReadingFr: 'LACP Po1 20GbE Redondance Complète (VALIDÉ)',
    specs: '24x 10GBASE-T + 4x 25G SFP28 L3 Top-of-Rack switch.',
    specsFr: 'Switch L3 ToR 24x 10GBASE-T + 4x 25G SFP28.',
    maintenanceTip: 'Label both ends of ToR uplinks using ANSI/TIA-606-C port IDs.',
    maintenanceTipFr: 'Étiquetez les deux extrémités des liens ToR selon la norme ANSI/TIA-606-C.',
    esdSensitive: true,
  },
  patch_panel: {
    partId: 'patch_panel',
    assembly: 'network_rack',
    label: '24-Port Cat6A Keystone Patch Panel (U9)',
    labelFr: 'Panneau de Brassage Cat6A 24 Ports (U9)',
    category: 'Structured Cabling',
    categoryFr: 'Câblage Structuré',
    nominalReading: 'T568B Continuity Verified (24/24)',
    nominalReadingFr: 'Continuité T568B Vérifiée (24/24)',
    faultedReading: 'Port 04 Split-Pair / NEXT Fail',
    faultedReadingFr: 'Port 04 Paire Éclatée / Échec NEXT',
    repairedReading: '10GBASE-T Wiremap Certified (PASS)',
    repairedReadingFr: 'Wiremap 10GBASE-T Certifié (VALIDÉ)',
    specs: '1U shielded Cat6A feed-through keystone patch bay with rear cable management bar.',
    specsFr: 'Panneau 1U Cat6A blindé avec barre de maintien arrière.',
    maintenanceTip: 'Keep minimum bend radius >= 4x cable diameter (~28mm for Cat6A) behind the rack rail.',
    maintenanceTipFr: 'Respectez un rayon de courbure >= 4x le diamètre (~28mm en Cat6A).',
    esdSensitive: false,
  },
  patch_cables: {
    partId: 'patch_cables',
    assembly: 'network_rack',
    label: 'Cat6A S/FTP Trunk Patch Harness',
    labelFr: 'Faisceau de Cordons Cat6A S/FTP',
    category: 'Copper Jumpers',
    categoryFr: 'Cordons Cuivre',
    nominalReading: '0 dB Insertion Loss Margin OK',
    nominalReadingFr: 'Marge Perte d’Insertion 0 dB OK',
    faultedReading: 'Crimped Jacket · Pair 3/6 Open',
    faultedReadingFr: 'Gaine Pincée · Paire 3/6 Ouverte',
    repairedReading: 'Replaced with Certified 0.5m Cat6A',
    repairedReadingFr: 'Remplacé par Cat6A 0,5m Certifié',
    specs: '26AWG stranded S/FTP patch jumpers connecting U11 ToR to U9 Patch Panel.',
    specsFr: 'Cordons souples S/FTP 26AWG reliant le ToR U11 au panneau U9.',
    maintenanceTip: 'Never zip-tie Cat6A bundles so tight that jacket deformation alters twist geometry.',
    maintenanceTipFr: 'Ne serrez jamais excessivement les colliers sur les faisceaux Cat6A.',
    esdSensitive: false,
  },
  compute_node_1: {
    partId: 'compute_node_1',
    assembly: 'network_rack',
    label: '1U Compute & Lab Hypervisor Node 01 (U6)',
    labelFr: 'Serveur Hyperviseur 1U Nœud 01 (U6)',
    category: 'Compute',
    categoryFr: 'Serveur',
    nominalReading: '2x Xeon · 128 GB ECC · 38°C',
    nominalReadingFr: '2x Xeon · 128 Go ECC · 38°C',
    faultedReading: '2x Xeon · Uplink Redundancy Lost',
    faultedReadingFr: '2x Xeon · Redondance Lien Perdue',
    repairedReading: 'All VMs & vSwitches Redundant',
    repairedReadingFr: 'Toutes VM & vSwitch Redondants',
    specs: '1U dual-socket rack server with hot-swap 2.5" NVMe bays.',
    specsFr: 'Serveur rack 1U bi-socket avec baies NVMe 2,5" hot-swap.',
    maintenanceTip: 'Verify bezel airflow path and rail lock catches before sliding node out.',
    maintenanceTipFr: 'Vérifiez le flux d’air et les verrous de rails avant d’extraire le serveur.',
    esdSensitive: true,
  },
  compute_node_2: {
    partId: 'compute_node_2',
    assembly: 'network_rack',
    label: '1U Compute & Lab Hypervisor Node 02 (U4)',
    labelFr: 'Serveur Hyperviseur 1U Nœud 02 (U4)',
    category: 'Compute',
    categoryFr: 'Serveur',
    nominalReading: '2x Xeon · 128 GB ECC · 39°C',
    nominalReadingFr: '2x Xeon · 128 Go ECC · 39°C',
    faultedReading: 'Single PSU Feed Only (Bus B Down)',
    faultedReadingFr: 'Alimentation Simple Uniquement (Bus B Coupé)',
    repairedReading: 'Dual PSU Feed A+B Healthy',
    repairedReadingFr: 'Double Alimentation A+B Saine',
    specs: '1U compute chassis with redundant A+B power supplies.',
    specsFr: 'Châssis 1U avec alimentations redondantes A+B.',
    maintenanceTip: 'Cross-connect PSU1 to PDU Bus A and PSU2 to PDU Bus B for true A+B survivability.',
    maintenanceTipFr: 'Branchez PSU1 sur le Bus A et PSU2 sur le Bus B pour la tolérance de panne.',
    esdSensitive: true,
  },
  rack_pdu: {
    partId: 'rack_pdu',
    assembly: 'network_rack',
    label: 'Smart-UPS 1500VA & Metered PDU (U1-U2)',
    labelFr: 'Onduleur Smart-UPS 1500VA & PDU Mesuré (U1-U2)',
    category: 'Power Protection',
    categoryFr: 'Protection Électrique',
    nominalReading: 'Bus A 1.2 kW · Bus B 1.2 kW · 100% Batt',
    nominalReadingFr: 'Bus A 1,2 kW · Bus B 1,2 kW · Batt 100%',
    faultedReading: 'Bus B TRIPPED (0.0 kW) · Bus A Overload Warning',
    faultedReadingFr: 'Bus B DÉCLENCHÉ (0,0 kW) · Alerte Surcharge Bus A',
    repairedReading: 'Bus A 1.2 kW · Bus B 1.2 kW (Balanced PASS)',
    repairedReadingFr: 'Bus A 1,2 kW · Bus B 1,2 kW (Équilibré VALIDÉ)',
    specs: '2U line-interactive Smart-UPS + dual-bus IEC C13/C19 metered PDU.',
    specsFr: 'Onduleur Smart-UPS 2U + PDU double bus IEC C13/C19.',
    maintenanceTip: 'Distribute dual-PSU server loads across Bus A and Bus B under 80% rated breaker current.',
    maintenanceTipFr: 'Répartissez les charges double PSU entre Bus A et Bus B sous 80% du calibre.',
    esdSensitive: false,
  },
};

export function getGuidedScenarioById(id: string): GuidedScenario | undefined {
  const clean = String(id || '').trim();
  return GUIDED_SCENARIOS.find((s) => s.id === clean || s.canonicalLabId === clean);
}

export function evaluateScenarioProgress(
  scenarioId: string,
  completedStepIds: string[]
): ScenarioEvalResult {
  const scenario = getGuidedScenarioById(scenarioId) || GUIDED_SCENARIOS[0];
  const maxScore = scenario.steps.reduce((acc, s) => acc + s.points, 0);
  const completedSet = new Set(completedStepIds);

  let score = 0;
  let nextStep: GuidedScenarioStep | null = null;
  for (const step of scenario.steps) {
    if (completedSet.has(step.id)) {
      score += step.points;
    } else if (!nextStep) {
      nextStep = step;
    }
  }

  return {
    score,
    maxScore,
    passed: score >= scenario.passThreshold,
    completedStepIds: scenario.steps.filter((s) => completedSet.has(s.id)).map((s) => s.id),
    nextStep,
  };
}

/**
 * Deterministic canonical verifier for Three.js 3D hardware maintenance runs.
 * Replays student tool-part interactions in sequence and enforces ESD wrist
 * strap bonding before crediting ESD-sensitive component swaps/reseats.
 */
export function evaluateHardware3dAttempt(params: {
  scenarioId: string;
  assemblyId?: string;
  actions: Hardware3dActionEvent[];
}): Hardware3dEvaluationResult | null {
  const scenario = getGuidedScenarioById(params.scenarioId);
  if (!scenario) return null;

  const actions = Array.isArray(params.actions) ? params.actions.slice(0, 120) : [];
  const esdFreeScenarios = new Set(['rack_patch_recovery']);
  let esdGrounded = esdFreeScenarios.has(scenario.id);
  let esdViolationCount = 0;
  const completedStepIds: string[] = [];

  for (const ev of actions) {
    if (!ev || typeof ev.toolUsed !== 'string' || typeof ev.partId !== 'string') continue;

    if (ev.toolUsed === 'esd_strap') {
      esdGrounded = true;
    }

    const part = PART_TELEMETRY[ev.partId];
    const isProtectedSwap = !esdFreeScenarios.has(scenario.id);
    if (ev.toolUsed === 'swap_reseat' && (part?.esdSensitive || isProtectedSwap) && !esdGrounded) {
      esdViolationCount += 1;
      // ESD-unsafe swap cannot complete any swap/reseat step
      continue;
    }

    const nextStep = scenario.steps.find((s) => !completedStepIds.includes(s.id));
    if (
      nextStep &&
      nextStep.requiredTool === ev.toolUsed &&
      nextStep.targetPartIds.includes(ev.partId)
    ) {
      completedStepIds.push(nextStep.id);
      continue;
    }

    // Fallback: match any prior/parallel uncompleted step whose tool+part matches (once ESD is bonded for swap steps)
    const anyMatching = scenario.steps.find(
      (s) =>
        !completedStepIds.includes(s.id) &&
        s.requiredTool === ev.toolUsed &&
        s.targetPartIds.includes(ev.partId) &&
        (s.requiredTool !== 'swap_reseat' || esdGrounded)
    );
    if (anyMatching) {
      completedStepIds.push(anyMatching.id);
    }
  }

  const maxScore = Math.max(
    1,
    scenario.steps.reduce((sum, s) => sum + s.points, 0)
  );
  const earnedRaw = scenario.steps
    .filter((s) => completedStepIds.includes(s.id))
    .reduce((sum, s) => sum + s.points, 0);
  const normalizedPct = Math.round((earnedRaw / maxScore) * 100);
  const penalty = Math.min(30, esdViolationCount * 15);
  const score = Math.max(0, Math.min(100, normalizedPct - penalty));
  const passed =
    completedStepIds.length === scenario.steps.length &&
    score >= scenario.passThreshold &&
    (esdFreeScenarios.has(scenario.id) || esdGrounded);

  const notes =
    esdViolationCount > 0
      ? `ESD safety warning triggered ${esdViolationCount} time(s) before strap bonding (-${penalty} pts).`
      : passed
      ? 'All 3D hardware diagnostic and ESD safety checkpoints verified cleanly.'
      : `Completed ${completedStepIds.length}/${scenario.steps.length} required 3D checkpoints.`;

  return {
    scenarioId: scenario.id,
    canonicalLabId: scenario.canonicalLabId,
    labTitle: scenario.title,
    track: scenario.track,
    assembly: scenario.assembly,
    score,
    maxScore: 100,
    passed,
    esdGrounded,
    esdViolationCount,
    stepsCompleted: completedStepIds,
    totalSteps: scenario.steps.length,
    notes,
  };
}
