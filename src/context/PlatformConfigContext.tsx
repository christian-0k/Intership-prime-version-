import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { firestore } from '../lib/firebase';
import { LandingCmsConfig, PlatformSettings } from '../types/governance';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: 'platform',
  sessionTimeoutMinutes: 60,
  requireStaff2FA: false,
  maintenanceMode: false,
  maintenanceMessageEn:
    'Scheduled platform maintenance is active. Student and staff workspaces will resume shortly.',
  maintenanceMessageFr:
    'Une maintenance planifiée est en cours. Les espaces étudiants et personnel reprendront sous peu.',
  aiTutorEnabled: true,
  liveChatbotEnabled: true,
  aiMaxRequestsPerWindow: 20,
  aiRateWindowMinutes: 1,
  guardianAllowedSections: ['attendance', 'grades', 'certificates', 'fees'],
  enforceAdultStudentConsent: true,
  rpoHours: 24,
  rtoHours: 4,
  retentionDays: {
    studentRecords: 1825,
    aiChatLogs: 90,
    labAttempts: 365,
    videoWatchData: 180,
  },
  updatedAt: new Date().toISOString(),
  updatedBy: 'system:default',
};

export const DEFAULT_LANDING_CMS: LandingCmsConfig = {
  id: 'landing',
  banner: {
    enabled: true,
    badgeEn: 'Next-Gen IT & Network Engineering Academy',
    badgeFr: 'Académie d’Ingénierie Réseau & Maintenance IT',
    title1En: 'Master Physical Hardware &',
    title1Fr: 'Maîtrisez le Matériel Réel &',
    title2En: 'Enterprise Networks in Sandbox',
    title2Fr: 'Réseaux d’Entreprise en Sandbox',
    subtitleEn:
      'Zero-setup browser virtual machines, live Cisco IOS-XE command-line sandboxes, and hardware multimeter telemetry powered by Socratic AI.',
    subtitleFr:
      'Machines virtuelles sans configuration, consoles Cisco IOS-XE en direct dans le navigateur, et télémétrie matérielle guidée par IA socratique.',
  },
  featuredCourses: [
    {
      id: 'mod-hw-01',
      track: 'hardware',
      titleEn: 'PC Hardware Engineering & Diagnostics',
      titleFr: 'Ingénierie Matérielle PC & Diagnostic',
      descriptionEn:
        'Deep dive into UEFI firmware, power rail schematics, VRM architecture, DDR5 memory timings, and component-level fault isolation.',
      descriptionFr:
        'Maîtrise du firmware UEFI, schémas électriques, architecture VRM, timings DDR5 et isolation de pannes au composant.',
      level: 'Foundational -> Advanced',
      duration: '6 Weeks',
      labsCount: 16,
      certification: 'CompTIA A+ Aligned',
      topics: [
        'Multimeter DC Rail & Continuity Probing',
        'Motherboard POST Code Hex Diagnostics',
        'NVMe RAID & ZFS File System Recovery',
        'Thermal Throttling & MOSFET Stress Analysis',
      ],
    },
    {
      id: 'mod-net-01',
      track: 'networking',
      titleEn: 'Enterprise Routing & Switching (CCNA / Net+)',
      titleFr: 'Routage & Commutation Entreprise (CCNA / Net+)',
      descriptionEn:
        'Configure multi-area OSPF topologies, BGP peering, 802.1Q VLAN trunks, STP root bridges, and dynamic NAT on live simulated IOS routers.',
      descriptionFr:
        'Configurez OSPF multi-zones, peering BGP, trunks VLAN 802.1Q, ponts racines STP et NAT dynamique sur routeurs IOS simulés.',
      level: 'Intermediate',
      duration: '8 Weeks',
      labsCount: 24,
      certification: 'Cisco CCNA Ready',
      topics: [
        'IPv4/IPv6 VLSM Subnetting & Summarization',
        'Inter-VLAN Routing (ROAS & Layer 3 Switches)',
        'OSPF Neighbor Adjacency & DR/BDR Election',
        'HSRP High Availability & EtherChannel LACP',
      ],
    },
    {
      id: 'mod-sec-01',
      track: 'security',
      titleEn: 'Network Defense & Zero-Trust ACLs',
      titleFr: 'Défense Réseau & ACLs Zero-Trust',
      descriptionEn:
        'Defend enterprise perimeters by inspecting TCP packet payloads, mitigating ARP spoofing, and deploying stateful firewall policies.',
      descriptionFr:
        'Protégez les périmètres d’entreprise par inspection de paquets TCP, prévention ARP spoofing et pare-feu dynamiques.',
      level: 'Intermediate -> Advanced',
      duration: '6 Weeks',
      labsCount: 18,
      certification: 'CompTIA Security+ Aligned',
      topics: [
        'Extended Stateful ACL Filtering & Logging',
        '802.1X NAC Authentication & DAI Protection',
        'IPSec Site-to-Site VPN IKEv2 Tunneling',
        'Wireshark Packet Capture & Anomaly Hunting',
      ],
    },
  ],
  testimonials: [
    {
      id: 't1',
      name: 'Marcus Vance',
      roleEn: 'Senior NOC Engineer',
      roleFr: 'Ingénieur NOC Senior',
      company: 'CloudScale Telco',
      quoteEn:
        'The Socratic AI caught an asymmetric OSPF area mismatch I would have spent hours missing. Walking into my Cisco interview felt natural because I had run these topologies fifty times.',
      quoteFr:
        'L’IA socratique a repéré une asymétrie de zone OSPF que j’aurais mise des heures à trouver. Passer mon entretien Cisco était naturel après cinquante répétitions en sandbox.',
      impactMetricEn: 'Promoted to Tier-3 NOC within 4 months',
      impactMetricFr: 'Promu NOC Niveau 3 en 4 mois',
    },
    {
      id: 't2',
      name: 'Elena Rostova',
      roleEn: 'Lead Hardware Technician',
      roleFr: 'Technicienne Matériel Principale',
      company: 'Aerospace Systems Corp',
      quoteEn:
        'Most platforms skip physical troubleshooting. Being able to probe a motherboard power rail in 3D before touching expensive server blades gave our junior technicians massive confidence.',
      quoteFr:
        'La plupart des plateformes négligent la maintenance physique. Tester les rails d’alimentation en 3D avant d’intervenir sur nos serveurs a transformé nos équipes.',
      impactMetricEn: 'Reduced hardware RMA error rates by 38%',
      impactMetricFr: 'Réduction de 38 % des erreurs RMA matériel',
    },
    {
      id: 't3',
      name: 'David Chen',
      roleEn: 'IT Infrastructure Apprentice -> SysAdmin',
      roleFr: 'Apprenti Infra IT -> Administrateur Système',
      company: 'Nexus Global Logistics',
      quoteEn:
        'The Wireshark dissection paired with Linux systemctl debugging made me job-ready. My manager even verified my cryptographic certificate URL during onboarding.',
      quoteFr:
        'L’analyse Wireshark combinée au débogage Linux systemctl m’a rendu opérationnel immédiatement. Mon employeur a vérifié mon certificat via l’URL cryptographique.',
      impactMetricEn: 'Cleared CCNA 200-301 on first attempt',
      impactMetricFr: 'CCNA 200-301 obtenu du premier coup',
    },
  ],
  faqs: [
    {
      id: 'faq-1',
      questionEn: 'Do I need to purchase physical Cisco routers or tools to complete the labs?',
      questionFr: 'Dois-je acheter du matériel Cisco physique pour réussir les laboratoires ?',
      answerEn:
        'No. Everything executes directly in your browser using lightweight WebAssembly network simulators and 3D hardware twins with zero setup required.',
      answerFr:
        'Non. Tout s’exécute directement dans votre navigateur grâce aux simulateurs WebAssembly et aux jumeaux matériels 3D, sans installation.',
    },
    {
      id: 'faq-2',
      questionEn: 'How does the Socratic AI mentor teach instead of just giving away the answer?',
      questionFr: 'Comment le tuteur IA socratique guide-t-il sans donner directement la solution ?',
      answerEn:
        'The AI reads live device tables, points out subtle contradictions (e.g. down line protocol vs admin down), and prompts you with targeted diagnostic questions.',
      answerFr:
        'L’IA analyse vos sorties CLI, identifie les anomalies (protocole down vs admin down) et vous pose des questions diagnostiques ciblées.',
    },
    {
      id: 'faq-3',
      questionEn: 'Can employers verify my course certificates and hands-on hours?',
      questionFr: 'Les employeurs peuvent-ils vérifier mes certificats et heures de pratique ?',
      answerEn:
        'Yes. Every completed certification track mints a SHA-256 tamper-proof signature verifiable live at the Public Certificate Verification portal.',
      answerFr:
        'Oui. Chaque parcours validé génère une signature SHA-256 vérifiable instantanément sur le portail public de vérification.',
    },
  ],
  updatedAt: new Date().toISOString(),
  updatedBy: 'system:default',
};

const SETTINGS_CACHE_KEY = 'netmentor_platform_settings_v1';
const CMS_CACHE_KEY = 'netmentor_landing_cms_v1';

interface PlatformConfigContextType {
  settings: PlatformSettings;
  cms: LandingCmsConfig;
  loading: boolean;
  refreshPlatformConfig: () => Promise<void>;
  applySettingsUpdate: (next: PlatformSettings) => void;
  applyCmsUpdate: (next: LandingCmsConfig) => void;
}

const PlatformConfigContext = createContext<PlatformConfigContextType>({
  settings: DEFAULT_PLATFORM_SETTINGS,
  cms: DEFAULT_LANDING_CMS,
  loading: false,
  refreshPlatformConfig: async () => {},
  applySettingsUpdate: () => {},
  applyCmsUpdate: () => {},
});

function readCached<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

export const PlatformConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<PlatformSettings>(() =>
    readCached(SETTINGS_CACHE_KEY, DEFAULT_PLATFORM_SETTINGS)
  );
  const [cms, setCms] = useState<LandingCmsConfig>(() =>
    readCached(CMS_CACHE_KEY, DEFAULT_LANDING_CMS)
  );
  const [loading, setLoading] = useState(false);

  const applySettingsUpdate = useCallback((next: PlatformSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const applyCmsUpdate = useCallback((next: LandingCmsConfig) => {
    setCms(next);
    try {
      localStorage.setItem(CMS_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const refreshPlatformConfig = useCallback(async () => {
    setLoading(true);
    try {
      let resolvedSettings: PlatformSettings | null = null;
      let resolvedCms: LandingCmsConfig | null = null;

      try {
        const resp = await fetch('/api/public/config');
        if (resp.ok) {
          const data = await resp.json();
          if (data?.settings && data.settings.updatedBy !== 'system:default') {
            resolvedSettings = { ...DEFAULT_PLATFORM_SETTINGS, ...data.settings };
          }
          if (data?.cms && data.cms.updatedBy !== 'system:default') {
            resolvedCms = { ...DEFAULT_LANDING_CMS, ...data.cms };
          }
        }
      } catch {
        // Offline or server unavailable; try Firestore directly
      }

      if (!resolvedSettings || !resolvedCms) {
        try {
          const [settingsSnap, cmsSnap] = await Promise.all([
            getDoc(doc(firestore, 'system_settings', 'platform')),
            getDoc(doc(firestore, 'site_config', 'landing')),
          ]);
          if (settingsSnap.exists()) {
            resolvedSettings = {
              ...DEFAULT_PLATFORM_SETTINGS,
              ...(settingsSnap.data() as Partial<PlatformSettings>),
            };
          }
          if (cmsSnap.exists()) {
            resolvedCms = {
              ...DEFAULT_LANDING_CMS,
              ...(cmsSnap.data() as Partial<LandingCmsConfig>),
            };
          }
        } catch {
          // Non-fatal in offline/pre-seed state
        }
      }

      if (resolvedSettings) applySettingsUpdate(resolvedSettings);
      if (resolvedCms) applyCmsUpdate(resolvedCms);
    } finally {
      setLoading(false);
    }
  }, [applyCmsUpdate, applySettingsUpdate]);

  useEffect(() => {
    refreshPlatformConfig();
  }, [refreshPlatformConfig]);

  return (
    <PlatformConfigContext.Provider
      value={{
        settings,
        cms,
        loading,
        refreshPlatformConfig,
        applySettingsUpdate,
        applyCmsUpdate,
      }}
    >
      {children}
    </PlatformConfigContext.Provider>
  );
};

export const usePlatformConfig = () => useContext(PlatformConfigContext);
