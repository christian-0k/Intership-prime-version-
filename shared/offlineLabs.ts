export const OFFLINE_PACK_MANIFEST_VERSION = '2026.11.1';
export const OFFLINE_TTL_DAYS = 14;
export const OFFLINE_TTL_MS = OFFLINE_TTL_DAYS * 24 * 60 * 60 * 1000;

export type LabCategory = 'network' | 'hardware';
export type LabSimulationType = 'cli' | 'cabling' | 'hardware_diag';

export interface BilingualText {
  en: string;
  fr: string;
}

export interface OfflineRubricRule {
  id: string;
  label: BilingualText;
  points: number;
}

export interface OfflineHintStep {
  tier: 1 | 2 | 3;
  label: BilingualText;
  text: BilingualText;
}

export interface HardwareDiagnosticControl {
  actionId: string;
  label: BilingualText;
  detail: BilingualText;
  category: 'inspect' | 'probe' | 'repair' | 'verify';
  outputLine: string;
}

export interface OfflineLabDefinition {
  id: string;
  code: string;
  category: LabCategory;
  simulationType: LabSimulationType;
  contentVersion: string;
  estimatedBytes: number;
  estimatedMinutes: number;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  certObjective: string;
  title: BilingualText;
  subtitle: BilingualText;
  scenarioBrief: BilingualText;
  faultName: BilingualText;
  faultDescription: BilingualText;
  topologySummary: {
    localNode: string;
    peerNode: string;
    linkLabel: string;
  };
  initialTerminalLines: string[];
  cliHostname?: string;
  cliSupportedCommands?: string[];
  hardwareControls?: HardwareDiagnosticControl[];
  rubric: OfflineRubricRule[];
  hints: [OfflineHintStep, OfflineHintStep, OfflineHintStep];
}

export interface LabAttemptPayload {
  commands?: string[];
  actions?: string[];
  pinOrder?: string[];
  notes?: string;
}

export interface EvaluatedRubricItem {
  id: string;
  points: number;
  passed: boolean;
}

export interface LabEvaluationResult {
  labId: string;
  score: number;
  maxScore: number;
  passed: boolean;
  rubricResults: EvaluatedRubricItem[];
}

export const T568B_CANONICAL_ORDER = ['WO', 'O', 'WG', 'B', 'WB', 'G', 'WBr', 'Br'] as const;

export const OFFLINE_LAB_PACK: OfflineLabDefinition[] = [
  {
    id: 'lab-vlan-trunking-01',
    code: 'LAB-NET-01',
    category: 'network',
    simulationType: 'cli',
    contentVersion: '2026.11.1',
    estimatedBytes: 1_840_000,
    estimatedMinutes: 20,
    difficulty: 'Intermediate',
    certObjective: 'CCNA 2.1 / 2.2',
    title: {
      en: '802.1Q VLAN Trunking & Native VLAN Mismatch',
      fr: 'Trunking VLAN 802.1Q & Discordance VLAN Natif',
    },
    subtitle: {
      en: 'Restore tagged trunk transport on GigabitEthernet0/1 between Switch-01 and Switch-02.',
      fr: 'Restaurez le transport trunk 802.1Q sur GigabitEthernet0/1 entre Switch-01 et Switch-02.',
    },
    scenarioBrief: {
      en: 'CDP is throwing Native VLAN mismatch alerts on Gi0/1. Configure Gi0/1 as an 802.1Q trunk, align the Native VLAN to 99, and verify connectivity with ping or show running-config.',
      fr: 'CDP signale une discordance de VLAN natif sur Gi0/1. Configurez Gi0/1 en mode trunk, alignez le VLAN natif sur 99 et vérifiez la connectivité.',
    },
    faultName: {
      en: 'Native VLAN Mismatch (VLAN 1 vs VLAN 99)',
      fr: 'Discordance VLAN Natif (VLAN 1 vs VLAN 99)',
    },
    faultDescription: {
      en: '%CDP-4-NATIVE_VLAN_MISMATCH discovered on GigabitEthernet0/1 (1) with Switch-02 (99).',
      fr: '%CDP-4-NATIVE_VLAN_MISMATCH détecté sur GigabitEthernet0/1 (1) avec Switch-02 (99).',
    },
    topologySummary: {
      localNode: 'Switch-01 (Catalyst vIOS)',
      peerNode: 'Switch-02 (Partner Native 99)',
      linkLabel: '802.1Q 1Gbps Fiber Link (Gi0/1)',
    },
    initialTerminalLines: [
      'NetMentor.AI Offline Micro-Kernel // Cisco IOS-XE 17.06.01',
      '*Nov 14 08:12:04.202: %CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch on GigabitEthernet0/1 (1), peer Switch-02 (99).',
      '',
      'Switch-01> enable',
      'Switch-01#',
    ],
    cliHostname: 'Switch-01',
    cliSupportedCommands: [
      'configure terminal',
      'interface g0/1',
      'switchport mode trunk',
      'switchport trunk native vlan 99',
      'show interfaces trunk',
      'show running-config',
      'ping 192.168.99.2',
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Enter global configuration and select interface Gi0/1',
          fr: 'Entrer en configuration globale et sélectionner l’interface Gi0/1',
        },
        points: 20,
      },
      {
        id: 'r2',
        label: {
          en: 'Configure 802.1Q Trunk Mode on GigabitEthernet0/1',
          fr: 'Configurer le mode Trunk 802.1Q sur GigabitEthernet0/1',
        },
        points: 30,
      },
      {
        id: 'r3',
        label: {
          en: 'Align Native VLAN to 99 on the trunk interface',
          fr: 'Aligner le VLAN natif sur 99 sur l’interface trunk',
        },
        points: 30,
      },
      {
        id: 'r4',
        label: {
          en: 'Verify link & ICMP reachability after fix',
          fr: 'Vérifier le lien et l’accessibilité ICMP après correction',
        },
        points: 20,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'Untagged frames on an 802.1Q trunk use the Native VLAN. Both switches on the link must share the exact same Native VLAN ID.',
          fr: 'Les trames non étiquetées sur un lien 802.1Q utilisent le VLAN natif. Les deux commutateurs doivent partager le même ID.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Enter `configure terminal`, select `interface GigabitEthernet0/1` (or `int g0/1`), switch the port to trunk mode, and set native vlan 99.',
          fr: 'Exécutez `configure terminal`, sélectionnez `interface g0/1`, passez le port en mode trunk et fixez le VLAN natif à 99.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Commands: `conf t` → `int g0/1` → `switchport mode trunk` → `switchport trunk native vlan 99` → `end` → `ping 192.168.99.2`.',
          fr: 'Commandes : `conf t` → `int g0/1` → `switchport mode trunk` → `switchport trunk native vlan 99` → `end` → `ping 192.168.99.2`.',
        },
      },
    ],
  },
  {
    id: 'lab-subnet-vlsm-02',
    code: 'LAB-NET-02',
    category: 'network',
    simulationType: 'cli',
    contentVersion: '2026.11.1',
    estimatedBytes: 1_520_000,
    estimatedMinutes: 20,
    difficulty: 'Beginner',
    certObjective: 'Network+ 1.4 / CCNA 3.2',
    title: {
      en: 'IPv4 VLSM Subnetting & Gateway Verification',
      fr: 'Sous-réseaux IPv4 VLSM & Passerelle par Défaut',
    },
    subtitle: {
      en: 'Fix an overlapping /24 mask on Router-01 Gi0/0 to match the /26 branch subnet (30 hosts).',
      fr: 'Corrigez un masque /24 erroné sur Router-01 Gi0/0 vers un sous-réseau /26.',
    },
    scenarioBrief: {
      en: 'Branch hosts in 192.168.10.64/26 cannot reach the core gateway because Gi0/0 was assigned 192.168.10.65 with mask 255.255.255.0. Re-IP Gi0/0 with mask 255.255.255.192, bring the interface up, and ping host 192.168.10.70.',
      fr: 'Les postes de 192.168.10.64/26 ne joignent pas la passerelle car Gi0/0 utilise le masque 255.255.255.0. Configurez le masque /26 (255.255.255.192), activez l’interface et pingez 192.168.10.70.',
    },
    faultName: {
      en: 'Subnet Mask Overlap (/24 instead of /26)',
      fr: 'Chevauchement de Masque (/24 au lieu de /26)',
    },
    faultDescription: {
      en: 'Interface Gi0/0 overlaps adjacent branch subnet 192.168.10.0/26 and is administratively down.',
      fr: 'L’interface Gi0/0 chevauche le sous-réseau 192.168.10.0/26 et reste down.',
    },
    topologySummary: {
      localNode: 'Router-01 (Branch GW)',
      peerNode: 'Workstation-70 (192.168.10.70/26)',
      linkLabel: '1000BASE-T Uplink (Gi0/0)',
    },
    initialTerminalLines: [
      'NetMentor.AI Offline Micro-Kernel // Cisco IOSv Router-01',
      '*Nov 14 08:15:00.110: %SYS-3-IP_OVERLAP: Subnet 192.168.10.64/24 overlaps 192.168.10.0/26',
      '',
      'Router-01#',
    ],
    cliHostname: 'Router-01',
    cliSupportedCommands: [
      'configure terminal',
      'interface g0/0',
      'ip address 192.168.10.65 255.255.255.192',
      'no shutdown',
      'show ip interface brief',
      'ping 192.168.10.70',
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Select interface GigabitEthernet0/0 in config mode',
          fr: 'Sélectionner l’interface GigabitEthernet0/0',
        },
        points: 20,
      },
      {
        id: 'r2',
        label: {
          en: 'Assign gateway IP 192.168.10.65 with /26 mask (255.255.255.192)',
          fr: 'Attribuer 192.168.10.65 avec le masque 255.255.255.192',
        },
        points: 35,
      },
      {
        id: 'r3',
        label: {
          en: 'Bring interface state to UP with no shutdown',
          fr: 'Activer l’interface avec no shutdown',
        },
        points: 25,
      },
      {
        id: 'r4',
        label: {
          en: 'Verify host reachability via ping 192.168.10.70',
          fr: 'Vérifier l’accessibilité via ping 192.168.10.70',
        },
        points: 20,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'A /26 CIDR prefix reserves 6 host bits (64 addresses, 62 usable), giving subnet mask 255.255.255.192.',
          fr: 'Un préfixe /26 réserve 6 bits hôtes (64 adresses), soit le masque 255.255.255.192.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Enter `conf t`, select `int g0/0`, configure the IP with `255.255.255.192`, run `no shutdown`, then test connectivity.',
          fr: 'Lancez `conf t`, sélectionnez `int g0/0`, réglez l’IP avec `255.255.255.192`, puis exécutez `no shutdown`.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Commands: `conf t` → `int g0/0` → `ip address 192.168.10.65 255.255.255.192` → `no shutdown` → `end` → `ping 192.168.10.70`.',
          fr: 'Commandes : `conf t` → `int g0/0` → `ip address 192.168.10.65 255.255.255.192` → `no shutdown` → `end` → `ping 192.168.10.70`.',
        },
      },
    ],
  },
  {
    id: 'lab-cabling-ping-03',
    code: 'LAB-NET-03',
    category: 'network',
    simulationType: 'cabling',
    contentVersion: '2026.11.1',
    estimatedBytes: 1_960_000,
    estimatedMinutes: 15,
    difficulty: 'Beginner',
    certObjective: 'Network+ 1.3 / A+ 3.1',
    title: {
      en: 'T568B RJ-45 Patch Termination & Ping Test',
      fr: 'Câblage RJ-45 T568B & Test de Continuité Ping',
    },
    subtitle: {
      en: 'Fix a split-pair Cat6 patch cable following TIA/EIA-568B and verify Layer 1 + ICMP.',
      fr: 'Corrigez un câble Cat6 à paires inversées selon TIA/EIA-568B et validez le ping.',
    },
    scenarioBrief: {
      en: 'Pin 3 (White/Green) and Pin 5 (White/Blue) are swapped, causing near-end crosstalk and ICMP packet drops. Sequence all 8 pins to T568B, crimp the RJ-45 plug, run the continuity wiremap tester, and verify link ping.',
      fr: 'Les broches 3 et 5 sont inversées, provoquant des pertes ICMP. Ordonnez les 8 conducteurs en T568B, sertissez la prise RJ-45, testez la continuité puis lancez le ping.',
    },
    faultName: {
      en: 'Split-Pair Crosstalk (Pins 3 & 5 Swapped)',
      fr: 'Diaphonie par Paire Divisée (Broches 3 & 5 Inversées)',
    },
    faultDescription: {
      en: 'Digital cable verifier reports OPEN/CROSSTALK on Pair 2 (3-6) & Pair 1 (4-5).',
      fr: 'Le testeur signale une erreur de câblage sur les broches 3 et 5.',
    },
    topologySummary: {
      localNode: 'Patch Bay Jack #08',
      peerNode: 'Switch-01 Access Port Gi0/4',
      linkLabel: 'Cat6 UTP Patch Cord (T568B)',
    },
    initialTerminalLines: [
      'Digital Wiremap Tester v2.4 // Probing Cat6 Patch Cord...',
      'Pin 1: WO [OK] | Pin 2: O [OK] | Pin 3: WB [SWAP!] | Pin 4: B [OK]',
      'Pin 5: WG [SWAP!] | Pin 6: G [OK] | Pin 7: WBr [OK] | Pin 8: Br [OK]',
      'ALERT: Split-pair fault detected. ICMP packet loss at 60%.',
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Arrange all 8 RJ-45 pins in T568B standard sequence',
          fr: 'Ordonner les 8 broches RJ-45 selon la norme T568B',
        },
        points: 40,
      },
      {
        id: 'r2',
        label: {
          en: 'Crimp modular RJ-45 connector cleanly',
          fr: 'Sertir le connecteur modulaire RJ-45',
        },
        points: 20,
      },
      {
        id: 'r3',
        label: {
          en: 'Pass 8-pin digital continuity wiremap scan',
          fr: 'Réussir le test de continuité numérique 8 broches',
        },
        points: 20,
      },
      {
        id: 'r4',
        label: {
          en: 'Verify 0% ICMP packet loss on uplink ping test',
          fr: 'Vérifier 0% de perte ICMP au test ping',
        },
        points: 20,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'TIA/EIA-568B starts with the Orange pair on pins 1-2, splits the Green pair onto pins 3 and 6, and centers the Blue pair on pins 4-5.',
          fr: 'La norme T568B place la paire Orange en 1-2, encadre la paire Bleue (4-5) avec la paire Verte en broches 3 et 6.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Swap Pin 3 to White/Green (WG) and Pin 5 to White/Blue (WB), then click Crimp RJ-45, Test Wiremap, and Run Ping.',
          fr: 'Inversez la broche 3 (Blanc/Vert) et la broche 5 (Blanc/Bleu), puis sertissez, testez le câblage et lancez le ping.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Exact T568B order 1→8: WO, O, WG, B, WB, G, WBr, Br.',
          fr: 'Ordre T568B exact 1→8 : Blanc/Orange, Orange, Blanc/Vert, Bleu, Blanc/Bleu, Vert, Blanc/Marron, Marron.',
        },
      },
    ],
  },
  {
    id: 'lab-switch-sec-04',
    code: 'LAB-NET-04',
    category: 'network',
    simulationType: 'cli',
    contentVersion: '2026.11.1',
    estimatedBytes: 1_690_000,
    estimatedMinutes: 20,
    difficulty: 'Intermediate',
    certObjective: 'CCNA 2.5 / Security+ 3.2',
    title: {
      en: 'Port Security & BPDU Guard Err-Disable Recovery',
      fr: 'Sécurité de Port & Reprise BPDU Guard Err-Disable',
    },
    subtitle: {
      en: 'Recover an err-disabled access port and harden switchport security limits.',
      fr: 'Récupérez un port err-disabled et appliquez les limites de sécurité.',
    },
    scenarioBrief: {
      en: 'Interface Gi0/2 entered err-disabled state after an unauthorized hub triggered BPDU Guard. Recover Gi0/2 (`shutdown` then `no shutdown`), enable `switchport port-security`, cap `maximum 2`, and verify with `show port-security`.',
      fr: 'L’interface Gi0/2 est en état err-disabled après un déclenchement BPDU Guard. Réinitialisez le port (`shutdown` / `no shutdown`), activez `switchport port-security`, limitez `maximum 2` et vérifiez.',
    },
    faultName: {
      en: 'Port Gi0/2 Err-Disabled (BPDU Guard Violation)',
      fr: 'Port Gi0/2 en Err-Disable (Violation BPDU Guard)',
    },
    faultDescription: {
      en: '%PM-4-ERR_DISABLE: bpduguard error detected on Gi0/2, putting Gi0/2 in err-disable state.',
      fr: '%PM-4-ERR_DISABLE : erreur bpduguard sur Gi0/2, port désactivé.',
    },
    topologySummary: {
      localNode: 'Access-SW1 (Catalyst 2960)',
      peerNode: 'Finance Desk Outlet #02',
      linkLabel: 'Access VLAN 20 (Gi0/2)',
    },
    initialTerminalLines: [
      'NetMentor.AI Offline Micro-Kernel // Access-SW1',
      '*Nov 14 08:22:11.004: %PM-4-ERR_DISABLE: bpduguard error detected on Gi0/2, putting Gi0/2 in err-disable state.',
      '',
      'Access-SW1#',
    ],
    cliHostname: 'Access-SW1',
    cliSupportedCommands: [
      'configure terminal',
      'interface g0/2',
      'shutdown',
      'no shutdown',
      'switchport port-security',
      'switchport port-security maximum 2',
      'show port-security',
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Reset err-disabled interface Gi0/2 (shutdown + no shutdown)',
          fr: 'Réinitialiser Gi0/2 (shutdown puis no shutdown)',
        },
        points: 30,
      },
      {
        id: 'r2',
        label: {
          en: 'Enable switchport port-security on Gi0/2',
          fr: 'Activer switchport port-security sur Gi0/2',
        },
        points: 25,
      },
      {
        id: 'r3',
        label: {
          en: 'Limit MAC table entries with maximum 2',
          fr: 'Limiter les adresses MAC avec maximum 2',
        },
        points: 25,
      },
      {
        id: 'r4',
        label: {
          en: 'Confirm active state using show port-security or show interfaces status',
          fr: 'Confirmer l’état actif via show port-security',
        },
        points: 20,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'An err-disabled port remains down until manually cycled (`shutdown` followed by `no shutdown`) or auto-recovered after timer expiry.',
          fr: 'Un port err-disabled reste bloqué jusqu’à un cycle `shutdown` suivi de `no shutdown`.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Enter `conf t` and `int g0/2`, bounce the interface, turn on `switchport port-security`, set `maximum 2`, and verify.',
          fr: 'Allez dans `int g0/2`, redémarrez le port, activez `switchport port-security` et réglez `maximum 2`.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Commands: `conf t` → `int g0/2` → `shutdown` → `no shutdown` → `switchport port-security` → `switchport port-security maximum 2` → `end` → `show port-security`.',
          fr: 'Commandes : `conf t` → `int g0/2` → `shutdown` → `no shutdown` → `switchport port-security` → `switchport port-security maximum 2` → `end` → `show port-security`.',
        },
      },
    ],
  },
  {
    id: 'lab-ospf-adj-05',
    code: 'LAB-NET-05',
    category: 'network',
    simulationType: 'cli',
    contentVersion: '2026.11.1',
    estimatedBytes: 1_910_000,
    estimatedMinutes: 25,
    difficulty: 'Advanced',
    certObjective: 'CCNA 3.4',
    title: {
      en: 'OSPFv2 Neighbor Adjacency & Area Mismatch',
      fr: 'Adjacence OSPFv2 & Discordance de Zone (Area)',
    },
    subtitle: {
      en: 'Resolve an Area ID mismatch blocking OSPF FULL adjacency between Core-R1 and Core-R2.',
      fr: 'Corrigez une discordance de zone bloquant l’adjacence OSPF entre Core-R1 et Core-R2.',
    },
    scenarioBrief: {
      en: 'Core-R2 advertises 10.10.0.0/30 in Area 0, but Core-R1 placed it in Area 1. Enter `router ospf 1`, remove the wrong network statement (`no network 10.10.0.0 0.0.0.3 area 1`), advertise it in `area 0`, and verify with `show ip ospf neighbor`.',
      fr: 'Core-R2 annonce 10.10.0.0/30 en Area 0 alors que Core-R1 utilise Area 1. Corrigez la déclaration réseau dans `router ospf 1` vers `area 0` et vérifiez avec `show ip ospf neighbor`.',
    },
    faultName: {
      en: 'OSPF Area ID Mismatch (Area 1 vs Area 0)',
      fr: 'Discordance de Zone OSPF (Area 1 vs Area 0)',
    },
    faultDescription: {
      en: '%OSPF-4-ERRRCV: Received invalid packet: mismatch area ID from backbone area 0 on Serial0/0/0.',
      fr: '%OSPF-4-ERRRCV : Paquet invalide reçu, ID de zone incompatible sur Serial0/0/0.',
    },
    topologySummary: {
      localNode: 'Core-R1 (Router-ID 1.1.1.1)',
      peerNode: 'Core-R2 (Area 0 Backbone)',
      linkLabel: 'Point-to-Point 10.10.0.0/30',
    },
    initialTerminalLines: [
      'NetMentor.AI Offline Micro-Kernel // Core-R1 OSPFv2 Process 1',
      '*Nov 14 08:30:19.440: %OSPF-4-ERRRCV: Received invalid packet: mismatch area ID (expected 0, got 1) from 10.10.0.2',
      '',
      'Core-R1#',
    ],
    cliHostname: 'Core-R1',
    cliSupportedCommands: [
      'configure terminal',
      'router ospf 1',
      'no network 10.10.0.0 0.0.0.3 area 1',
      'network 10.10.0.0 0.0.0.3 area 0',
      'show ip ospf neighbor',
      'show ip route',
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Enter OSPF routing process configuration (router ospf 1)',
          fr: 'Accéder au processus de routage (router ospf 1)',
        },
        points: 20,
      },
      {
        id: 'r2',
        label: {
          en: 'Remove mismatched Area 1 network statement',
          fr: 'Supprimer la déclaration réseau erronée en Area 1',
        },
        points: 25,
      },
      {
        id: 'r3',
        label: {
          en: 'Advertise 10.10.0.0 0.0.0.3 into Area 0 backbone',
          fr: 'Annoncer 10.10.0.0 0.0.0.3 dans le backbone Area 0',
        },
        points: 35,
      },
      {
        id: 'r4',
        label: {
          en: 'Verify FULL neighbor state via show ip ospf neighbor',
          fr: 'Vérifier l’état FULL via show ip ospf neighbor',
        },
        points: 20,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'Two OSPF routers on the same segment only form an adjacency when their Area ID, Hello/Dead timers, and subnet mask match.',
          fr: 'Deux routeurs OSPF ne forment d’adjacence que si leur Area ID, leurs timers et leur masque coïncident.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Run `conf t` then `router ospf 1`, negate the `area 1` statement, add `network 10.10.0.0 0.0.0.3 area 0`, then check `show ip ospf neighbor`.',
          fr: 'Ouvrez `router ospf 1`, retirez `area 1`, ajoutez `network 10.10.0.0 0.0.0.3 area 0`, puis vérifiez les voisins.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Commands: `conf t` → `router ospf 1` → `no network 10.10.0.0 0.0.0.3 area 1` → `network 10.10.0.0 0.0.0.3 area 0` → `end` → `show ip ospf neighbor`.',
          fr: 'Commandes : `conf t` → `router ospf 1` → `no network 10.10.0.0 0.0.0.3 area 1` → `network 10.10.0.0 0.0.0.3 area 0` → `end` → `show ip ospf neighbor`.',
        },
      },
    ],
  },
  {
    id: 'lab-hw-post-06',
    code: 'LAB-HW-01',
    category: 'hardware',
    simulationType: 'hardware_diag',
    contentVersion: '2026.11.1',
    estimatedBytes: 2_380_000,
    estimatedMinutes: 18,
    difficulty: 'Beginner',
    certObjective: 'CompTIA A+ 5.1 / 1.2',
    title: {
      en: 'PC "No POST" Diagnostics & DDR5 Beep Code Isolation',
      fr: 'Diagnostic PC « No POST » & Codes Sonores DDR5',
    },
    subtitle: {
      en: 'Diagnose BIOS POST error code 55 (1 long, 2 short beeps) on Workstation Bench #04.',
      fr: 'Diagnostiquez le code erreur BIOS 55 (1 bip long, 2 courts) sur le banc #04.',
    },
    scenarioBrief: {
      en: 'Workstation #04 powers on fans without video output and emits a 1-long, 2-short beep sequence with hex LED code 55. Inspect the POST display, isolate DIMM slot B2, reseat the unlatched DDR5 module with ESD protection, and verify clean BIOS boot.',
      fr: 'Le poste #04 démarre ses ventilateurs sans affichage avec le code hex 55. Inspectez le code POST, isolez le slot B2, réinsérez la barrette DDR5 et validez le démarrage BIOS.',
    },
    faultName: {
      en: 'POST Code 55 — Unseated DDR5 DIMM B2',
      fr: 'Code POST 55 — Barrette DDR5 Mal Enclenchée (B2)',
    },
    faultDescription: {
      en: 'Memory controller halts training on Channel B due to high contact impedance on DIMM latch B2.',
      fr: 'Le contrôleur mémoire échoue sur le canal B à cause du loquet B2 non verrouillé.',
    },
    topologySummary: {
      localNode: 'Bench #04 Motherboard (ATX)',
      peerNode: 'DDR5 Slots A2 / B2 (Dual-Channel)',
      linkLabel: 'POST Code LED: 0x55',
    },
    initialTerminalLines: [
      '[BENCH #04 HARDWARE MONITOR] Power Button Pressed -> Fans Spin (2100 RPM)',
      '[BIOS POST LED] Hex Code: 0x55 // Speaker: 1 Long + 2 Short Beeps',
      '[STATUS] No Video Output — Memory Training Halted',
    ],
    hardwareControls: [
      {
        actionId: 'inspect_post_code',
        label: { en: 'Read Hex POST Analyzer (0x55)', fr: 'Lire l’Analyseur Hex POST (0x55)' },
        detail: { en: 'Decode AMI/UEFI beep sequence', fr: 'Décoder la séquence sonore UEFI' },
        category: 'inspect',
        outputLine: '[POST PROBE] 0x55 = Memory Not Installed / Channel B Training Failure (DIMM B2 open circuit).',
      },
      {
        actionId: 'connect_esd_strap',
        label: { en: 'Ground ESD Wrist Strap', fr: 'Connecter Bracelet ESD' },
        detail: { en: 'Verify < 10V static potential to chassis', fr: 'Mise à la terre châssis sécurisée' },
        category: 'inspect',
        outputLine: '[SAFETY] ESD wrist strap grounded to unpainted PSU chassis (< 0.2V static potential).',
      },
      {
        actionId: 'reseat_dimm_b2',
        label: { en: 'Clean Contacts & Reseat DIMM B2', fr: 'Nettoyer & Réinsérer DIMM B2' },
        detail: { en: 'Lock dual retention latches cleanly', fr: 'Verrouiller les deux loquets DIMM' },
        category: 'repair',
        outputLine: '[REPAIR] Reseated DDR5-5600 16GB module in Slot B2; both retention latches clicked shut.',
      },
      {
        actionId: 'run_post_verify',
        label: { en: 'Power Cycle & Run MemTest POST', fr: 'Redémarrer & Tester POST Mémoire' },
        detail: { en: 'Confirm POST 0x00 and 32GB Dual-Channel', fr: 'Valider POST 0x00 et 32 Go Dual-Channel' },
        category: 'verify',
        outputLine: '[POST PASS] Hex 0x00 -> UEFI Splash Displayed! Detected: 32768 MB DDR5 Dual-Channel OK.',
      },
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Inspect Hex POST analyzer to identify memory error 0x55',
          fr: 'Inspecter l’analyseur POST pour identifier l’erreur 0x55',
        },
        points: 20,
      },
      {
        id: 'r2',
        label: {
          en: 'Attach ESD grounding strap before handling DIMMs',
          fr: 'Attacher le bracelet ESD avant de manipuler la RAM',
        },
        points: 20,
      },
      {
        id: 'r3',
        label: {
          en: 'Reseat and lock DDR5 module in Slot B2',
          fr: 'Réinsérer et verrouiller le module DDR5 dans B2',
        },
        points: 35,
      },
      {
        id: 'r4',
        label: {
          en: 'Verify clean POST 0x00 & 32GB Dual-Channel detection',
          fr: 'Confirmer POST 0x00 et détection 32 Go Dual-Channel',
        },
        points: 25,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'Always inspect the BIOS beep/hex code and ground yourself with an ESD wrist strap before reseating internal memory modules.',
          fr: 'Identifiez toujours le code POST/bip et utilisez un bracelet ESD avant de manipuler les barrettes RAM.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Read POST code 0x55, ground the ESD strap, reseat DIMM B2 firmly, then power-cycle to verify UEFI detection.',
          fr: 'Lisez le code 0x55, attachez le bracelet ESD, réinsérez la barrette B2 et relancez le test POST.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Sequence: Read Hex POST Analyzer → Ground ESD Wrist Strap → Clean Contacts & Reseat DIMM B2 → Power Cycle & Run MemTest POST.',
          fr: 'Séquence : Lire POST 0x55 → Bracelet ESD → Réinsérer DIMM B2 → Redémarrer & Tester POST.',
        },
      },
    ],
  },
  {
    id: 'lab-hw-psu-07',
    code: 'LAB-HW-02',
    category: 'hardware',
    simulationType: 'hardware_diag',
    contentVersion: '2026.11.1',
    estimatedBytes: 2_120_000,
    estimatedMinutes: 18,
    difficulty: 'Intermediate',
    certObjective: 'CompTIA A+ 1.5 / 5.1',
    title: {
      en: 'ATX 24-Pin PSU Multimeter Rail Voltage Check',
      fr: 'Test Multimètre Rails Alimentation ATX 24 Broches',
    },
    subtitle: {
      en: 'Probe +12V, +5V, and +3.3V rails against ±5% ATX12V tolerances and replace failing PSU.',
      fr: 'Mesurez les rails +12V, +5V et +3.3V (±5%) et remplacez le bloc défaillant.',
    },
    scenarioBrief: {
      en: 'A lab server shuts down under GPU/CPU load. Probe the 24-pin ATX harness using the digital multimeter (jumper PS_ON# green pin 16 to ground), identify out-of-spec voltage drop on the +12V rail, swap the faulty PSU, and re-verify all rails.',
      fr: 'Un serveur redémarre en charge. Pontez PS_ON#, mesurez les rails +12V, +5V et +3.3V au multimètre, identifiez la chute hors tolérance sur le +12V, remplacez l’alimentation et retestez.',
    },
    faultName: {
      en: '+12V Rail Sag Under Load (10.42V — Below 11.40V Min)',
      fr: 'Chute du Rail +12V (10,42V — Sous le Seuil 11,40V)',
    },
    faultDescription: {
      en: 'Primary bulk capacitor degradation drops +12V yellow rail outside ±5% ATX12V spec (11.40V–12.60V).',
      fr: 'Les condensateurs fatigués font chuter le rail +12V hors tolérance ATX12V (±5%).',
    },
    topologySummary: {
      localNode: 'Server PSU Unit #02 (750W)',
      peerNode: 'Digital Multimeter (20V DC Range)',
      linkLabel: 'ATX 24-Pin Harness',
    },
    initialTerminalLines: [
      '[MULTIMETER PROBE STANDBY] Range: 20V DC // ATX12V Tolerance: ±5%',
      '[SYMPTOM] Server resets randomly during disk array spin-up.',
    ],
    hardwareControls: [
      {
        actionId: 'bridge_ps_on',
        label: { en: 'Bridge PS_ON# (Pin 16 Green) to GND', fr: 'Ponter PS_ON# (Broche 16) à la Masse' },
        detail: { en: 'Safely power on bench PSU without board', fr: 'Démarrer l’alimentation à vide sur banc' },
        category: 'inspect',
        outputLine: '[PSU BENCH] Pin 16 (PS_ON#) bridged to COM GND -> PSU fan active (+5VSB = 5.02V OK).',
      },
      {
        actionId: 'probe_12v_rail',
        label: { en: 'Probe +12V Yellow Rail (Pin 10/11)', fr: 'Mesurer Rail +12V Jaune (Broche 10)' },
        detail: { en: 'Allowed range: 11.40V – 12.60V', fr: 'Plage autorisée : 11,40V – 12,60V' },
        category: 'probe',
        outputLine: '[DMM +12V] Reading: 10.42 V DC -> OUT OF SPEC! (Below 11.40 V minimum tolerance).',
      },
      {
        actionId: 'probe_5v_3v_rails',
        label: { en: 'Probe +5V Red & +3.3V Orange Rails', fr: 'Mesurer Rails +5V Rouge & +3.3V Orange' },
        detail: { en: 'Check secondary DC regulation', fr: 'Vérifier la régulation secondaire' },
        category: 'probe',
        outputLine: '[DMM +5V / +3.3V] +5V Rail: 4.97 V [PASS] | +3.3V Rail: 3.28 V [PASS]. Fault isolated to +12V stage.',
      },
      {
        actionId: 'replace_psu_verify',
        label: { en: 'Install Spare PSU & Re-Verify All Rails', fr: 'Installer Alim Neuve & Re-vérifier' },
        detail: { en: 'Confirm +12.04V, +5.01V, +3.31V nominal', fr: 'Valider +12,04V, +5,01V, +3,31V' },
        category: 'verify',
        outputLine: '[PSU REPLACED - PASS] +12V: 12.04V | +5V: 5.01V | +3.3V: 3.31V | Power_OK: 340ms [ALL NOMINAL].',
      },
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Bridge PS_ON# (Pin 16) to ground to energize bench PSU',
          fr: 'Ponter PS_ON# (Broche 16) à la masse',
        },
        points: 20,
      },
      {
        id: 'r2',
        label: {
          en: 'Probe +12V rail and isolate 10.42V out-of-spec failure',
          fr: 'Mesurer le rail +12V et isoler la chute à 10,42V',
        },
        points: 30,
      },
      {
        id: 'r3',
        label: {
          en: 'Check +5V and +3.3V rails against ±5% ATX tolerances',
          fr: 'Vérifier les rails +5V et +3.3V (±5%)',
        },
        points: 20,
      },
      {
        id: 'r4',
        label: {
          en: 'Replace defective PSU and confirm all rails nominal',
          fr: 'Remplacer l’alimentation et confirmer les tensions nominales',
        },
        points: 30,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'ATX12V allows ±5% deviation on positive rails: +12V (11.40V–12.60V), +5V (4.75V–5.25V), and +3.3V (3.14V–3.47V).',
          fr: 'La norme ATX12V tolère ±5% sur les rails positifs : +12V (11,40–12,60V), +5V (4,75–5,25V) et +3,3V (3,14–3,47V).',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'First energize the PSU by bridging PS_ON#, measure the +12V and secondary rails to confirm the sag, then swap in the spare PSU.',
          fr: 'Ponte d’abord PS_ON#, mesurez le +12V puis les rails +5V/+3.3V pour isoler la panne avant de remplacer le bloc.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Sequence: Bridge PS_ON# → Probe +12V Yellow Rail → Probe +5V & +3.3V Rails → Install Spare PSU & Re-Verify.',
          fr: 'Séquence : Ponter PS_ON# → Mesurer +12V → Mesurer +5V & +3.3V → Installer Alim Neuve.',
        },
      },
    ],
  },
  {
    id: 'lab-hw-storage-08',
    code: 'LAB-HW-03',
    category: 'hardware',
    simulationType: 'hardware_diag',
    contentVersion: '2026.11.1',
    estimatedBytes: 2_050_000,
    estimatedMinutes: 22,
    difficulty: 'Intermediate',
    certObjective: 'CompTIA A+ 5.2 / 2.4',
    title: {
      en: 'NVMe S.M.A.R.T. Failure & Boot Partition Recovery',
      fr: 'Panne S.M.A.R.T. NVMe & Récupération Secteur de Démarrage',
    },
    subtitle: {
      en: 'Diagnose failing NAND wear telemetry, image data, and rebuild UEFI GPT boot records.',
      fr: 'Diagnostiquez l’usure NAND S.M.A.R.T., clonez le disque et réparez la partition EFI.',
    },
    scenarioBrief: {
      en: 'Workstation boot fails with "Inaccessible Boot Device" and intermittent I/O stalls. Inspect NVMe S.M.A.R.T. health counters, clone intact sectors to the standby M.2 SSD, repair the corrupted EFI System Partition (ESP), and confirm OS boot.',
      fr: 'Le démarrage échoue sur « Inaccessible Boot Device ». Analysez S.M.A.R.T., clonez les secteurs sains vers le SSD M.2 de secours, réparez la partition EFI et vérifiez le boot.',
    },
    faultName: {
      en: 'NVMe Media Errors & Corrupted EFI Boot Entry',
      fr: 'Erreurs Média NVMe & Entrée EFI Corrompue',
    },
    faultDescription: {
      en: 'SMART Critical Warning: 0x04 (Degraded Reliability — 412 Media Errors) + broken BCD/EFI store.',
      fr: 'Alerte Critique SMART 0x04 (412 erreurs média) et magasin EFI/BCD endommagé.',
    },
    topologySummary: {
      localNode: 'M.2 Slot 0 (NVMe Failing Drive)',
      peerNode: 'M.2 Slot 1 (Spare 1TB Gen4 NVMe)',
      linkLabel: 'PCIe 4.0 x4 Bus',
    },
    initialTerminalLines: [
      '[UEFI BOOT MANAGER] Attempting boot from \\Device\\HarddiskVolume1\\EFI\\Microsoft\\Boot\\bootmgfw.efi',
      '[ERROR] 0xc00000e9: An unexpected I/O error has occurred (NVMe0n1 timeout).',
    ],
    hardwareControls: [
      {
        actionId: 'smart_ctl_scan',
        label: { en: 'Run NVMe S.M.A.R.T. Health Telemetry', fr: 'Lancer Diagnostic S.M.A.R.T. NVMe' },
        detail: { en: 'Inspect Critical Warning & Media Errors', fr: 'Vérifier les erreurs média & usure' },
        category: 'inspect',
        outputLine: '[SMARTCTL] Critical Warning: 0x04 | Available Spare: 4% (Threshold 10%) | Media Errors: 412 [FAILING].',
      },
      {
        actionId: 'clone_healthy_nvme',
        label: { en: 'Sector-Clone Drive to Spare M.2 SSD', fr: 'Cloner vers le SSD M.2 de Secours' },
        detail: { en: 'Copy partitions with read-retry skip', fr: 'Copier les partitions avec tolérance I/O' },
        category: 'repair',
        outputLine: '[CLONE] Cloned 238.4 GB from /dev/nvme0n1 -> /dev/nvme1n1 (99.98% blocks recovered).',
      },
      {
        actionId: 'rebuild_efi_bcd',
        label: { en: 'Repair GPT EFI Boot Partition (bcdboot)', fr: 'Réparer la Partition EFI GPT (bcdboot)' },
        detail: { en: 'Restore UEFI boot loader entries', fr: 'Reconstruire le chargeur UEFI' },
        category: 'repair',
        outputLine: '[EFI REPAIR] Recreated FAT32 ESP & updated NVRAM Boot0001 -> OS Boot Manager [OK].',
      },
      {
        actionId: 'verify_os_boot',
        label: { en: 'Boot Target SSD & Verify FS Integrity', fr: 'Booter sur le Nouveau SSD & Vérifier FS' },
        detail: { en: 'Confirm SMART 0 errors & clean boot', fr: 'Valider SMART 0 erreur & démarrage sain' },
        category: 'verify',
        outputLine: '[BOOT PASS] OS Booted in 6.4s on /dev/nvme1n1 // SMART Critical Warning: 0x00 // Disk Integrity 100%.',
      },
    ],
    rubric: [
      {
        id: 'r1',
        label: {
          en: 'Inspect S.M.A.R.T. telemetry to confirm NVMe media degradation',
          fr: 'Analyser S.M.A.R.T. pour confirmer la dégradation NVMe',
        },
        points: 20,
      },
      {
        id: 'r2',
        label: {
          en: 'Clone intact partitions onto healthy spare M.2 NVMe SSD',
          fr: 'Cloner les partitions vers le SSD M.2 sain',
        },
        points: 30,
      },
      {
        id: 'r3',
        label: {
          en: 'Rebuild corrupted UEFI GPT EFI boot loader',
          fr: 'Reconstruire le chargeur de démarrage EFI GPT',
        },
        points: 30,
      },
      {
        id: 'r4',
        label: {
          en: 'Verify OS boot and clean filesystem integrity on replacement drive',
          fr: 'Vérifier le démarrage OS et l’intégrité système',
        },
        points: 20,
      },
    ],
    hints: [
      {
        tier: 1,
        label: { en: 'Concept Reminder', fr: 'Rappel Conceptuel' },
        text: {
          en: 'When S.M.A.R.T. reports depleted spare blocks and rising media errors, immediately image data onto a healthy drive before repairing boot records.',
          fr: 'Lorsque S.M.A.R.T. signale des erreurs média, clonez d’abord les données sur un disque sain avant toute réparation.',
        },
      },
      {
        tier: 2,
        label: { en: 'Direction', fr: 'Orientation' },
        text: {
          en: 'Run S.M.A.R.T. telemetry first, clone to the spare M.2 slot, rebuild the EFI boot partition on the new drive, and test OS boot.',
          fr: 'Exécutez S.M.A.R.T., clonez sur le second M.2, reconstruisez la partition EFI puis démarrez le poste.',
        },
      },
      {
        tier: 3,
        label: { en: 'Near-Solution Guide', fr: 'Guide Quasi-Complet' },
        text: {
          en: 'Sequence: Run NVMe S.M.A.R.T. → Sector-Clone to Spare SSD → Repair GPT EFI Boot → Boot Target SSD.',
          fr: 'Séquence : Diagnostic S.M.A.R.T. → Cloner SSD → Réparer EFI → Booter & Vérifier.',
        },
      },
    ],
  },
];

export interface OfflineCourseSummaryPack {
  id: string;
  slug: string;
  contentVersion: string;
  estimatedBytes: number;
  title: BilingualText;
  certBadge: string;
  lessons: Array<{
    id: string;
    title: BilingualText;
    duration: string;
    keySyntax: string[];
    summary: BilingualText;
    associatedLabId: string;
  }>;
  offlineQuiz: Array<{
    id: string;
    question: BilingualText;
    options: string[];
    correctIndex: number;
    explanation: BilingualText;
  }>;
}

export const OFFLINE_COURSE_PACKS: OfflineCourseSummaryPack[] = [
  {
    id: 'course-ccna-networking',
    slug: 'cisco-ccna-200-301',
    contentVersion: '2026.11.1',
    estimatedBytes: 4_850_000,
    title: {
      en: 'Cisco CCNA (200-301) Offline Study & CLI Pack',
      fr: 'Pack Hors-Ligne Cisco CCNA (200-301) & CLI',
    },
    certBadge: 'Cisco CCNA 200-301',
    lessons: [
      {
        id: 'lesson-c1',
        title: {
          en: '802.1Q VLAN Tagging & Inter-Switch Trunk Links',
          fr: 'Étiquetage VLAN 802.1Q & Liens Trunk Inter-Switch',
        },
        duration: '16:30',
        keySyntax: [
          'Switch(config)# interface g0/1',
          'Switch(config-if)# switchport mode trunk',
          'Switch(config-if)# switchport trunk native vlan 99',
        ],
        summary: {
          en: 'Covers 4-byte 802.1Q frame headers (TPID 0x8100, 12-bit VID), trunk pruning, and resolving CDP Native VLAN mismatches.',
          fr: 'Couvre l’en-tête 802.1Q de 4 octets (TPID 0x8100, VID 12 bits) et la résolution des discordances VLAN natif.',
        },
        associatedLabId: 'lab-vlan-trunking-01',
      },
      {
        id: 'lesson-c2',
        title: {
          en: 'Single-Area OSPFv2 Neighbor States & VLSM',
          fr: 'États de Voisinage OSPFv2 & Sous-Réseaux VLSM',
        },
        duration: '14:15',
        keySyntax: [
          'Router(config)# router ospf 1',
          'Router(config-router)# network 10.10.0.0 0.0.0.3 area 0',
          'Router# show ip ospf neighbor',
        ],
        summary: {
          en: 'Explains wildcard masks, Hello/Dead interval matching, Area 0 backbone design, and troubleshooting EXSTART/EXCHANGE states.',
          fr: 'Explique les masques génériques, la correspondance des zones Area 0 et le diagnostic d’adjacence.',
        },
        associatedLabId: 'lab-ospf-adj-05',
      },
    ],
    offlineQuiz: [
      {
        id: 'ccna-oq-1',
        question: {
          en: 'Which 16-bit EtherType identifies an IEEE 802.1Q tagged Ethernet frame?',
          fr: 'Quel EtherType 16 bits identifie une trame Ethernet étiquetée IEEE 802.1Q ?',
        },
        options: ['0x0800', '0x8100', '0x0806', '0x86DD'],
        correctIndex: 1,
        explanation: {
          en: '0x8100 is the Tag Protocol Identifier (TPID) marking an 802.1Q VLAN header.',
          fr: '0x8100 est le TPID identifiant un en-tête VLAN 802.1Q.',
        },
      },
    ],
  },
  {
    id: 'course-aplus-core1',
    slug: 'comptia-a-plus-core-1',
    contentVersion: '2026.11.1',
    estimatedBytes: 4_200_000,
    title: {
      en: 'CompTIA A+ Hardware & Diagnostics Offline Pack',
      fr: 'Pack Hors-Ligne CompTIA A+ Matériel & Diagnostics',
    },
    certBadge: 'CompTIA A+ 220-1101',
    lessons: [
      {
        id: 'lesson-a1',
        title: {
          en: 'ATX Power Rails, POST Hex Codes & Memory Diagnostics',
          fr: 'Rails ATX, Codes POST Hex & Diagnostic Mémoire',
        },
        duration: '14:20',
        keySyntax: [
          '+12V Yellow Rail: 11.40V - 12.60V (±5%)',
          '+5V Red Rail: 4.75V - 5.25V (±5%)',
          'POST 0x55: Memory channel training halt',
        ],
        summary: {
          en: 'Hands-on multimeter rail testing tolerances, ESD precautions, and DDR5 dual-channel slot seating.',
          fr: 'Tolérances multimètre ±5%, précautions ESD et diagnostic des emplacements mémoire DDR5.',
        },
        associatedLabId: 'lab-hw-post-06',
      },
    ],
    offlineQuiz: [
      {
        id: 'aplus-oq-1',
        question: {
          en: 'What is the minimum valid DC voltage on an ATX +12V rail under the ±5% specification?',
          fr: 'Quelle est la tension minimale valide sur un rail ATX +12V selon la tolérance ±5% ?',
        },
        options: ['10.80 V', '11.40 V', '11.80 V', '12.00 V'],
        correctIndex: 1,
        explanation: {
          en: '5% below 12.00 V equals 11.40 V; readings below 11.40 V indicate PSU rail failure.',
          fr: '5% sous 12,00 V correspond à 11,40 V ; toute valeur inférieure signale une panne.',
        },
      },
    ],
  },
];

export interface OfflineCapabilityRow {
  id: string;
  feature: BilingualText;
  level: 'Full' | 'Cached' | 'Queued' | 'Online Only';
  summary: BilingualText;
}

export const OFFLINE_CAPABILITY_MATRIX: OfflineCapabilityRow[] = [
  {
    id: 'cap-labs',
    feature: { en: 'Offline Lab Pack (5 Network + 3 Hardware)', fr: 'Pack Labs Hors-Ligne (5 Réseau + 3 Matériel)' },
    level: 'Full',
    summary: {
      en: 'Simulators, local rubric checks & 3-tier hint ladders run completely offline after download.',
      fr: 'Simulateurs, rubriques locales et échelle d’indices fonctionnent sans connexion après téléchargement.',
    },
  },
  {
    id: 'cap-course',
    feature: { en: 'Course Player Notes, Slides & Quizzes', fr: 'Lecteur de Cours, Notes & Quiz' },
    level: 'Full',
    summary: {
      en: 'Downloaded study packs open offline; quiz & completion events queue safely for sync.',
      fr: 'Les packs téléchargés s’ouvrent hors ligne ; quiz et avancement sont mis en file d’attente.',
    },
  },
  {
    id: 'cap-progress',
    feature: { en: 'Progress, Grades & Dashboard', fr: 'Progression, Notes & Tableau de Bord' },
    level: 'Cached',
    summary: {
      en: 'Last synced Firestore records stay cached locally; official grades update on reconnect.',
      fr: 'Les données Firestore récentes restent en cache ; les notes officielles se confirment au retour en ligne.',
    },
  },
  {
    id: 'cap-attempts',
    feature: { en: 'Lab & Quiz Submission Sync Queue', fr: 'File de Synchronisation des Tentatives' },
    level: 'Queued',
    summary: {
      en: 'Encrypted locally (AES-GCM, 14-day TTL) and automatically verified by server on reconnect.',
      fr: 'Chiffrée localement (AES-GCM, TTL 14 j) puis vérifiée par le serveur à la reconnexion.',
    },
  },
  {
    id: 'cap-tutor',
    feature: { en: 'Socratic AI Tutor & Live Chatbot', fr: 'Tuteur IA Socratique & Chatbot Live' },
    level: 'Cached',
    summary: {
      en: 'Automatically falls back to bundled 3-tier hints & FAQ offline; full Gemini AI returns online.',
      fr: 'Bascule automatiquement sur les indices intégrés et la FAQ hors ligne ; Gemini reprend en ligne.',
    },
  },
  {
    id: 'cap-verify-admin',
    feature: { en: 'Certificate Verification & RBAC Role Changes', fr: 'Vérification Certificats & Changements RBAC' },
    level: 'Online Only',
    summary: {
      en: 'Requires live server cryptographic check & Firebase Admin claim verification.',
      fr: 'Exige une validation cryptographique et un contrôle de droits en direct sur le serveur.',
    },
  },
];

export function getOfflineLabById(labId: string): OfflineLabDefinition | undefined {
  return OFFLINE_LAB_PACK.find((lab) => lab.id === labId);
}

/**
 * Deterministic rubric evaluator shared identically between browser offline evaluator
 * and trusted Express server POST /api/sync/attempts verification.
 */
export function evaluateLabAttempt(labId: string, payload: LabAttemptPayload): LabEvaluationResult {
  const lab = getOfflineLabById(labId);
  if (!lab) {
    throw new Error(`Unknown offline lab ID: ${labId}`);
  }

  const commands = (payload.commands || []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  const actions = new Set((payload.actions || []).map((a) => a.trim()));
  const pinOrder = (payload.pinOrder || []).map((p) => p.trim());

  const passedMap = new Map<string, boolean>();

  if (lab.id === 'lab-vlan-trunking-01') {
    const enteredConfig = commands.some((c) => c === 'configure terminal' || c === 'conf t');
    const selectedInt = commands.some(
      (c) => c.startsWith('interface g0/1') || c.startsWith('int g0/1') || c.includes('gigabitethernet0/1')
    );
    const setTrunk = commands.some((c) => c === 'switchport mode trunk');
    const setNative99 = commands.some((c) => c === 'switchport trunk native vlan 99' || c.includes('native vlan 99'));
    const verified = commands.some(
      (c) =>
        c.startsWith('ping ') ||
        c === 'show running-config' ||
        c === 'sh run' ||
        c === 'show interfaces trunk' ||
        c === 'sh int trunk'
    );

    passedMap.set('r1', enteredConfig && selectedInt);
    passedMap.set('r2', selectedInt && setTrunk);
    passedMap.set('r3', selectedInt && setNative99);
    passedMap.set('r4', setTrunk && setNative99 && verified);
  } else if (lab.id === 'lab-subnet-vlsm-02') {
    const selectedInt = commands.some(
      (c) => c.startsWith('interface g0/0') || c.startsWith('int g0/0') || c.includes('gigabitethernet0/0')
    );
    const setIpMask = commands.some((c) => c.includes('ip address 192.168.10.65 255.255.255.192'));
    const broughtUp = commands.some((c) => c === 'no shutdown' || c === 'no shut');
    const pingedHost = commands.some((c) => c === 'ping 192.168.10.70' || c === 'show ip interface brief' || c === 'sh ip int br');

    passedMap.set('r1', selectedInt);
    passedMap.set('r2', selectedInt && setIpMask);
    passedMap.set('r3', selectedInt && broughtUp);
    passedMap.set('r4', setIpMask && broughtUp && pingedHost);
  } else if (lab.id === 'lab-cabling-ping-03') {
    const t568bExact =
      pinOrder.length === T568B_CANONICAL_ORDER.length &&
      T568B_CANONICAL_ORDER.every((color, idx) => pinOrder[idx] === color);
    const crimped = actions.has('crimp_rj45');
    const wiremapTested = actions.has('test_wiremap') && t568bExact;
    const pingVerified = actions.has('run_icmp_ping') && t568bExact;

    passedMap.set('r1', t568bExact);
    passedMap.set('r2', t568bExact && crimped);
    passedMap.set('r3', wiremapTested);
    passedMap.set('r4', pingVerified);
  } else if (lab.id === 'lab-switch-sec-04') {
    const selectedInt = commands.some(
      (c) => c.startsWith('interface g0/2') || c.startsWith('int g0/2') || c.includes('gigabitethernet0/2')
    );
    const shutIdx = commands.findIndex((c) => c === 'shutdown' || c === 'shut');
    const noShutIdx = commands.findIndex((c, idx) => idx > shutIdx && (c === 'no shutdown' || c === 'no shut'));
    const cycledPort = selectedInt && shutIdx !== -1 && noShutIdx !== -1;
    const enabledSec = commands.some((c) => c === 'switchport port-security');
    const max2 = commands.some((c) => c === 'switchport port-security maximum 2');
    const verified = commands.some(
      (c) => c === 'show port-security' || c === 'show interfaces status' || c === 'sh int status'
    );

    passedMap.set('r1', cycledPort);
    passedMap.set('r2', selectedInt && enabledSec);
    passedMap.set('r3', selectedInt && max2);
    passedMap.set('r4', cycledPort && enabledSec && verified);
  } else if (lab.id === 'lab-ospf-adj-05') {
    const enteredOspf = commands.some((c) => c === 'router ospf 1');
    const removedArea1 = commands.some((c) => c.includes('no network 10.10.0.0 0.0.0.3 area 1'));
    const addedArea0 = commands.some((c) => c === 'network 10.10.0.0 0.0.0.3 area 0');
    const verified = commands.some((c) => c === 'show ip ospf neighbor' || c === 'sh ip ospf nei' || c === 'show ip route');

    passedMap.set('r1', enteredOspf);
    passedMap.set('r2', enteredOspf && removedArea1);
    passedMap.set('r3', enteredOspf && addedArea0);
    passedMap.set('r4', enteredOspf && addedArea0 && verified);
  } else if (lab.id === 'lab-hw-post-06') {
    passedMap.set('r1', actions.has('inspect_post_code'));
    passedMap.set('r2', actions.has('connect_esd_strap'));
    passedMap.set('r3', actions.has('reseat_dimm_b2'));
    passedMap.set('r4', actions.has('reseat_dimm_b2') && actions.has('run_post_verify'));
  } else if (lab.id === 'lab-hw-psu-07') {
    passedMap.set('r1', actions.has('bridge_ps_on'));
    passedMap.set('r2', actions.has('bridge_ps_on') && actions.has('probe_12v_rail'));
    passedMap.set('r3', actions.has('bridge_ps_on') && actions.has('probe_5v_3v_rails'));
    passedMap.set('r4', actions.has('probe_12v_rail') && actions.has('replace_psu_verify'));
  } else if (lab.id === 'lab-hw-storage-08') {
    passedMap.set('r1', actions.has('smart_ctl_scan'));
    passedMap.set('r2', actions.has('smart_ctl_scan') && actions.has('clone_healthy_nvme'));
    passedMap.set('r3', actions.has('clone_healthy_nvme') && actions.has('rebuild_efi_bcd'));
    passedMap.set('r4', actions.has('rebuild_efi_bcd') && actions.has('verify_os_boot'));
  }

  const rubricResults: EvaluatedRubricItem[] = lab.rubric.map((item) => ({
    id: item.id,
    points: item.points,
    passed: Boolean(passedMap.get(item.id)),
  }));

  const maxScore = rubricResults.reduce((acc, item) => acc + item.points, 0);
  const score = rubricResults.reduce((acc, item) => acc + (item.passed ? item.points : 0), 0);

  return {
    labId: lab.id,
    score,
    maxScore,
    passed: score >= 70,
    rubricResults,
  };
}
