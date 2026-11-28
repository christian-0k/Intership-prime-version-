import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Flag,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { useLanguage } from '../../context/LanguageContext';
import { ROLE_DEFAULT_VIEW } from '../../routes/routeConfig';
import { auth, getAuthHeaders } from '../../lib/firebase';
import {
  CERTIFICATION_EXAM_BLUEPRINTS,
  CERTIFICATION_EXAM_LIST,
  type CertExamTrack,
  type ExamStartResponse,
  type ExamSubmitResponse,
} from '../../../shared/certificationExams';
import {
  firestoreService,
  QuizAttemptRecord,
  QuizDomainBreakdown,
  QuizMode,
  QuizTrack,
} from '../../services/firestoreService';

interface QuizQuestion {
  id: string;
  track: Exclude<QuizTrack, 'dual'>;
  domain: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Hard';
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const QUESTION_BANK: QuizQuestion[] = [
  // Networking Track (Cisco CCNA & Network+)
  {
    id: 'net-vlan-1',
    track: 'networking',
    domain: 'Cisco IOS-XE 802.1Q VLAN Trunking',
    difficulty: 'Intermediate',
    text: 'What happens when two Cisco switches connected via an 802.1Q trunk have mismatched Native VLANs?',
    options: [
      'The trunk line protocol is immediately shut down administratively',
      'CDP logs %CDP-4-NATIVE_VLAN_MISMATCH and untagged frames leak across broadcast domains',
      'The switches automatically renegotiate the native VLAN using VTP version 3',
      'All 802.1Q tags are stripped and the switches operate in unmanaged hub mode',
    ],
    correctIndex: 1,
    explanation:
      'Untagged frames sent on Switch A native VLAN are received untagged by Switch B and mapped to Switch B native VLAN, leaking traffic across VLAN boundaries. CDP flags %CDP-4-NATIVE_VLAN_MISMATCH.',
  },
  {
    id: 'net-subnet-1',
    track: 'networking',
    domain: 'IPv4/IPv6 Binary Subnetting',
    difficulty: 'Beginner',
    text: 'How many usable host IPv4 addresses are available in a 10.42.16.0/26 subnet?',
    options: ['30 usable hosts', '62 usable hosts', '64 usable hosts', '126 usable hosts'],
    correctIndex: 1,
    explanation:
      'A /26 mask leaves 6 host bits (2^6 = 64 total addresses). Subtracting network (.0) and broadcast (.63) yields 62 usable host addresses.',
  },
  {
    id: 'net-ospf-1',
    track: 'networking',
    domain: 'Multi-Area OSPF Routing Protocols',
    difficulty: 'Hard',
    text: 'Two OSPFv2 routers remain stuck in EXSTART/EXCHANGE after reaching 2-WAY. Which interface mismatch is the primary culprit?',
    options: [
      'Mismatched IP interface MTU between the neighboring interfaces',
      'Different OSPF router-IDs configured on each loopback',
      'Passive-interface enabled on a non-participating FastEthernet port',
      'Split-horizon disabled on the serial point-to-point link',
    ],
    correctIndex: 0,
    explanation:
      'OSPF checks MTU inside Database Description (DBD) packets during EXSTART. If MTUs differ (and ip ospf mtu-ignore is not set), DBD exchange stalls in EXSTART/EXCHANGE.',
  },
  {
    id: 'net-ospf-2',
    track: 'networking',
    domain: 'Multi-Area OSPF Routing Protocols',
    difficulty: 'Hard',
    text: 'In OSPFv2, why must all non-backbone areas connect to Area 0, and what bridges a disconnected area?',
    options: [
      'To enforce loop-free hub-and-spoke LSA summarization; an OSPF Virtual Link across a transit area',
      'Because Area 0 hosts the autonomous system root DNS server',
      'To enable BGP route reflection over a static GRE tunnel',
      'OSPF allows non-backbone areas to exchange Type-3 LSAs directly without Area 0',
    ],
    correctIndex: 0,
    explanation:
      'OSPF requires all inter-area Type-3 LSA traffic to pass through backbone Area 0 to prevent loops. A Virtual Link logically extends Area 0 across a non-backbone transit area.',
  },
  {
    id: 'net-packet-1',
    track: 'networking',
    domain: 'Packet & Optical Transceiver Diagnostics',
    difficulty: 'Intermediate',
    text: 'An SFP+ 10GBASE-LR transceiver shows DOM Rx optical power at -26.4 dBm while Tx is -2.1 dBm, causing link flaps. What is the most likely fault?',
    options: [
      'Excessive single-mode fiber attenuation, dirty ferrule, or macro-bend on the Rx strand',
      'Incorrect subnet mask configured on the SVI interface',
      'OSPF dead timer set to 40 seconds instead of 10 seconds',
      'Duplex mismatch between two 10GbE SFP+ optics',
    ],
    correctIndex: 0,
    explanation:
      'Standard 10GBASE-LR optical receiver sensitivity bottoms out around -14.4 dBm. Reading -26.4 dBm indicates severe Rx optical loss from contaminated connectors, broken fiber, or tight bends.',
  },
  {
    id: 'net-vlan-2',
    track: 'networking',
    domain: 'Cisco IOS-XE 802.1Q VLAN Trunking',
    difficulty: 'Intermediate',
    text: 'Which Spanning Tree Protocol feature transitions an access port directly to Forwarding while keeping BPDU protection active?',
    options: [
      'PortFast paired with BPDU Guard',
      'UplinkFast paired with VTP Transparent mode',
      'Root Guard paired with DTP Desirable mode',
      'EtherChannel LACP passive negotiation',
    ],
    correctIndex: 0,
    explanation:
      'PortFast bypasses Listening/Learning delays for end hosts, while BPDU Guard err-disables the port immediately if an unexpected switch BPDU arrives.',
  },

  // Maintenance Track (CompTIA A+ & Hardware)
  {
    id: 'hw-psu-1',
    track: 'maintenance',
    domain: 'Hardware & Multimeter Diagnostics',
    difficulty: 'Beginner',
    text: 'When probing an ATX 24-pin motherboard power connector with a digital multimeter, which voltage rail corresponds to the yellow wires?',
    options: ['+3.3V DC', '+5V DC', '+12V DC', '-12V DC'],
    correctIndex: 2,
    explanation:
      'Under ATX12V color standards: Yellow = +12V DC (CPU VRM, PCIe, drives), Red = +5V DC, Orange = +3.3V DC, Black = Ground/COM.',
  },
  {
    id: 'hw-psu-2',
    track: 'maintenance',
    domain: 'Hardware & Multimeter Diagnostics',
    difficulty: 'Intermediate',
    text: 'According to the ATX12V specification, what is the acceptable DC tolerance window for the +12V rail under load?',
    options: [
      '+/- 5% (+11.40V to +12.60V)',
      '+/- 1% (+11.88V to +12.12V)',
      '+/- 15% (+10.20V to +13.80V)',
      '+/- 20% (+9.60V to +14.40V)',
    ],
    correctIndex: 0,
    explanation:
      'Positive ATX rails (+3.3V, +5V, +12V) must stay within +/- 5%. A reading of +10.9V indicates severe rail sag or PSU regulation failure.',
  },
  {
    id: 'hw-dimm-1',
    track: 'maintenance',
    domain: 'Hardware & Multimeter Diagnostics',
    difficulty: 'Intermediate',
    text: 'A workstation halts during POST with hex code 0x55 and no video output right after memory maintenance. What is the first physical remediation?',
    options: [
      'Power off, bond ESD strap, and reseat DDR4/DDR5 DIMMs into matched channel slots',
      'Flash the GPU VBIOS from a live Linux USB drive',
      'Replace the CMOS CR2032 battery while the system is running',
      'Enable Jumbo Frames on the onboard Gigabit NIC',
    ],
    correctIndex: 0,
    explanation:
      'POST code 0x55 indicates memory not detected / initialization failure. Powering down safely, grounding via ESD wrist strap, and reseating DIMMs resolves unlatched contacts.',
  },
  {
    id: 'hw-os-1',
    track: 'maintenance',
    domain: 'OS Forensics & Kernel Triage',
    difficulty: 'Intermediate',
    text: 'Which Windows debugger command extracts faulting kernel modules and bugcheck parameters from a .DMP crash dump?',
    options: [
      'dism.exe /Online /Cleanup-Image /RestoreHealth',
      'sfc /scannow',
      'WinDbg !analyze -v',
      'chkdsk /f /r C:',
    ],
    correctIndex: 2,
    explanation:
      'WinDbg with "!analyze -v" inspects memory dump headers and stacks to pinpoint the faulting driver (.sys) and STOP code.',
  },
  {
    id: 'hw-os-2',
    track: 'maintenance',
    domain: 'OS Forensics & Kernel Triage',
    difficulty: 'Intermediate',
    text: 'A Linux server drops to an emergency shell because /dev/nvme0n1p2 has corrupted ext4 metadata. Which non-destructive check verifies superblocks before repair?',
    options: [
      'fsck.ext4 -n /dev/nvme0n1p2 while unmounted',
      'mkfs.ext4 -F /dev/nvme0n1p2',
      'dd if=/dev/zero of=/dev/nvme0n1p2 bs=1M count=10',
      'chmod 777 /dev/nvme0n1p2',
    ],
    correctIndex: 0,
    explanation:
      'Running fsck.ext4 with -n performs a read-only check on an unmounted partition without altering data, whereas mkfs or dd destroys existing volumes.',
  },
  {
    id: 'hw-packet-2',
    track: 'maintenance',
    domain: 'Packet & Optical Transceiver Diagnostics',
    difficulty: 'Beginner',
    text: 'When certifying a Cat6A horizontal drop with a wiremapper, pins 3 and 6 report a split-pair fault. What symptom appears in production?',
    options: [
      'Near-end crosstalk (NEXT) errors and link drops despite DC continuity passing',
      'Motherboard +5VSB standby LED fails to illuminate',
      'PoE+ negotiation upgrades from 30W to 90W automatically',
      'OSPF switches from broadcast to NBMA network type',
    ],
    correctIndex: 0,
    explanation:
      'Split pairs preserve pin-to-pin continuity but break twisted-pair differential cancellation, causing severe NEXT interference and packet loss at Gigabit/10G speeds.',
  },

  // Safety & Compliance Track
  {
    id: 'saf-esd-1',
    track: 'safety',
    domain: 'Hardware & Multimeter Diagnostics',
    difficulty: 'Beginner',
    text: 'What internal resistor value is built into a compliant ESD wrist strap cord to protect technicians against lethal ground fault currents?',
    options: ['1 Megaohm (1 MOhm)', '0.1 Ohm direct short', '10 Ohms', '100 Gigaohms'],
    correctIndex: 0,
    explanation:
      'A 1 MOhm series resistor bleeds static charges safely within milliseconds while limiting current to microamps if the tech touches live voltage.',
  },
  {
    id: 'saf-psu-2',
    track: 'safety',
    domain: 'Hardware & Multimeter Diagnostics',
    difficulty: 'Beginner',
    text: 'Why must technicians never open the sealed internal metal enclosure of an ATX or rack PSU unless factory-certified?',
    options: [
      'Primary-side bulk capacitors hold lethal high-voltage DC charge even after AC unplugging',
      'Opening the shell invalidates DHCP lease reservations',
      'Internal thermal paste evaporates instantly on contact with air',
      'The 5V rail reverses polarity when ambient light hits the PCB',
    ],
    correctIndex: 0,
    explanation:
      'Bulk electrolytic capacitors on the primary AC-DC stage can remain charged above 300V DC after power removal; field techs swap the entire PSU FRU.',
  },
  {
    id: 'saf-loto-1',
    track: 'safety',
    domain: 'Packet & Optical Transceiver Diagnostics',
    difficulty: 'Intermediate',
    text: 'Before servicing an overhead 208V/30A rack PDU or replacing a laser optical line card, which safety procedure is mandatory?',
    options: [
      'Lockout/Tagout (LOTO) isolation, zero-energy verification, and avoiding direct eye exposure to fiber ports',
      'Disabling CDP on all adjacent distribution switches',
      'Leaving one redundant power supply energized to keep fans spinning',
      'Removing ESD mats to reduce static friction in the aisle',
    ],
    correctIndex: 0,
    explanation:
      'LOTO physically prevents accidental re-energization, multimeter zero-energy test confirms de-energized conductors, and laser safety forbids looking into active fiber ferrules.',
  },
  {
    id: 'saf-rack-1',
    track: 'safety',
    domain: 'Hardware & Multimeter Diagnostics',
    difficulty: 'Beginner',
    text: 'How should heavy UPS battery trays and 4U storage arrays be positioned inside a 42U data center cabinet?',
    options: [
      'Installed in the lowest rack units (U1-U8) first to keep the center of gravity low and prevent tip-over',
      'Mounted at the top (U38-U42) for easier heat exhaust',
      'Distributed randomly across odd-numbered U positions',
      'Attached to the rear cable management arms only',
    ],
    correctIndex: 0,
    explanation:
      'Mounting heaviest UPS and storage chassis at the bottom prevents rack tip-over hazards when sliding rails are extended.',
  },
];

const TRACK_LABELS: Record<QuizTrack, { title: string; subtitle: string }> = {
  dual: {
    title: 'Dual-Track Readiness Drill',
    subtitle: '8 questions spanning CCNA routing/switching, A+ hardware, OS forensics & safety',
  },
  networking: {
    title: 'Cisco CCNA & Network+ Track',
    subtitle: '6 questions on 802.1Q VLANs, binary subnetting, OSPF & SFP+ optics',
  },
  maintenance: {
    title: 'CompTIA A+ & Hardware Track',
    subtitle: '6 questions on ATX rails, DIMM POST 0x55, WinDbg forensics & Cat6A diagnostics',
  },
  safety: {
    title: 'Lab Safety, ESD & LOTO Drill',
    subtitle: '4 questions on 1 MOhm ESD bonding, primary capacitors, laser safety & rack weight',
  },
};

const TIMED_LIMIT_SECONDS = 600; // 10:00 exam drill

function demoQuizStorageKey(userId: string): string {
  return `netmentor_demo_quiz_attempts_${userId}`;
}

function readDemoQuizAttempts(userId: string): QuizAttemptRecord[] {
  try {
    const raw = localStorage.getItem(demoQuizStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuizAttemptRecord[]) : [];
  } catch {
    return [];
  }
}

function saveDemoQuizAttempt(userId: string, attempt: QuizAttemptRecord): void {
  try {
    const existing = readDemoQuizAttempts(userId);
    const updated = [attempt, ...existing].slice(0, 20);
    localStorage.setItem(demoQuizStorageKey(userId), JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors in sandbox
  }
}

function buildTrackQuestions(track: QuizTrack): QuizQuestion[] {
  if (track === 'dual') {
    const net = QUESTION_BANK.filter((q) => q.track === 'networking').slice(0, 3);
    const maint = QUESTION_BANK.filter((q) => q.track === 'maintenance').slice(0, 3);
    const saf = QUESTION_BANK.filter((q) => q.track === 'safety').slice(0, 2);
    return [...net, ...maint, ...saf];
  }
  return QUESTION_BANK.filter((q) => q.track === track);
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const QuizEngineView: React.FC = () => {
  const { navigateTo, user } = useAuth();
  const { enqueueQuizAttempt, queueItems, isOnline } = useOffline();
  const { t, language } = useLanguage();

  const defaultTrack: QuizTrack =
    user?.track === 'networking' || user?.track === 'maintenance' ? user.track : 'dual';

  const [selectedTrack, setSelectedTrack] = useState<QuizTrack>(defaultTrack);
  const [quizMode, setQuizMode] = useState<QuizMode | 'cert_exam'>('practice');
  const [selectedCertExam, setSelectedCertExam] = useState<CertExamTrack>('ccna_200_301');
  const [certSession, setCertSession] = useState<ExamStartResponse | null>(null);
  const [certAnswers, setCertAnswers] = useState<Record<string, number>>({});
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState<Record<string, boolean>>({});
  const [certIndex, setCertIndex] = useState(0);
  const [certRemainingSec, setCertRemainingSec] = useState(0);
  const [startingCertExam, setStartingCertExam] = useState(false);
  const [submittingCertExam, setSubmittingCertExam] = useState(false);
  const [certResult, setCertResult] = useState<ExamSubmitResponse | null>(null);
  const [certError, setCertError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [answersByIndex, setAnswersByIndex] = useState<Record<number, number>>({});
  const [isFinished, setIsFinished] = useState(false);
  const [queuedAttemptId, setQueuedAttemptId] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(TIMED_LIMIT_SECONDS);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [history, setHistory] = useState<QuizAttemptRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const startTimestampRef = useRef<number>(Date.now());
  const isSubmittingRef = useRef<boolean>(false);
  const certAutoSubmittedRef = useRef<boolean>(false);

  const questions = useMemo(() => buildTrackQuestions(selectedTrack), [selectedTrack]);
  const currentQ = questions[currentIndex] || questions[0];

  const isStaffCalibration = Boolean(
    user?.role &&
      ['instructor', 'lab_tech', 'org_manager', 'manager', 'admin', 'system_admin'].includes(
        user.role
      )
  );
  const returnView = user?.role ? ROLE_DEFAULT_VIEW[user.role] : 'landing';

  const queuedAttempt = queuedAttemptId
    ? queueItems.find((item) => item.id === queuedAttemptId)
    : undefined;

  const liveScore = useMemo(() => {
    let total = 0;
    questions.forEach((q, idx) => {
      if (answersByIndex[idx] === q.correctIndex) {
        total += 1;
      }
    });
    return total;
  }, [answersByIndex, questions]);

  const loadHistory = useCallback(async () => {
    const uid = user?.id || 'guest';
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      if (auth.currentUser && !user?.isDemoPersona) {
        const rows = await firestoreService.listQuizAttempts(uid);
        setHistory(rows);
      } else {
        setHistory(readDemoQuizAttempts(uid));
      }
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to load assessment history');
    } finally {
      setHistoryLoading(false);
    }
  }, [user?.id, user?.isDemoPersona]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const finalizeAttempt = useCallback(
    async (finalAnswers: Record<number, number>) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setIsFinished(true);
      setSavingAttempt(true);
      setSaveNotice(null);

      try {
        const maxScore = questions.length;
        let finalScore = 0;
        const domainMap = new Map<string, { correct: number; total: number }>();
        const flatAnswers: number[] = [];

        questions.forEach((q, idx) => {
          const chosen = typeof finalAnswers[idx] === 'number' ? finalAnswers[idx] : -1;
          flatAnswers.push(chosen);
          const isCorrect = chosen === q.correctIndex;
          if (isCorrect) finalScore += 1;
          const prev = domainMap.get(q.domain) || { correct: 0, total: 0 };
          domainMap.set(q.domain, {
            correct: prev.correct + (isCorrect ? 1 : 0),
            total: prev.total + 1,
          });
        });

        const domainBreakdown: QuizDomainBreakdown[] = Array.from(domainMap.entries()).map(
          ([domain, stats]) => ({
            domain,
            correct: stats.correct,
            total: stats.total,
          })
        );

        const percentage = Math.round((finalScore / Math.max(1, maxScore)) * 100);
        const passed = percentage >= 75;
        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - startTimestampRef.current) / 1000)
        );
        const quizTitle = TRACK_LABELS[selectedTrack].title;
        const quizId = `quiz-${selectedTrack}-${quizMode}`;

        const entry = await enqueueQuizAttempt({
          quizId,
          quizTitle,
          score: finalScore,
          maxScore,
          answers: flatAnswers,
        });
        setQueuedAttemptId(entry.id);

        const uid = user?.id || 'guest';
        const attemptPayload: Omit<QuizAttemptRecord, 'id' | 'completedAt'> = {
          userId: uid,
          userRole: user?.role || 'student',
          track: selectedTrack,
          mode: quizMode === 'practice' ? 'practice' : 'timed',
          quizTitle,
          score: finalScore,
          maxScore,
          percentage,
          passed,
          domainBreakdown,
          durationSeconds,
        };

        if (auth.currentUser && !user?.isDemoPersona && isOnline) {
          const saved = await firestoreService.saveQuizAttempt(attemptPayload);
          setHistory((prev) => [saved, ...prev]);
          setSaveNotice('Saved to Firestore & reflected in Skills Progress.');
        } else {
          const localAttempt: QuizAttemptRecord = {
            ...attemptPayload,
            id: entry.id,
            completedAt: new Date().toISOString(),
          };
          saveDemoQuizAttempt(uid, localAttempt);
          setHistory((prev) => [localAttempt, ...prev]);
          setSaveNotice(
            !isOnline
              ? 'Saved offline locally & queued for automatic Firestore sync.'
              : 'Saved to local session & reflected in Skills Progress.'
          );
        }
      } catch (err) {
        setSaveNotice(
          err instanceof Error
            ? `Queued locally (Firestore note: ${err.message})`
            : 'Saved to offline queue.'
        );
      } finally {
        setSavingAttempt(false);
        isSubmittingRef.current = false;
      }
    },
    [enqueueQuizAttempt, isOnline, questions, quizMode, selectedTrack, user?.id, user?.isDemoPersona, user?.role]
  );

  // Timed exam countdown
  useEffect(() => {
    if (quizMode !== 'timed' || isFinished) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void finalizeAttempt(answersByIndex);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [answersByIndex, finalizeAttempt, isFinished, quizMode]);

  const handleStartCertExam = useCallback(async () => {
    if (!auth.currentUser || user?.isDemoPersona || !isOnline) {
      setCertError(t('exam.authRequired'));
      return;
    }
    setStartingCertExam(true);
    setCertError(null);
    setCertResult(null);
    certAutoSubmittedRef.current = false;
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/exams/start', {
        method: 'POST',
        headers,
        body: JSON.stringify({ track: selectedCertExam, language }),
      });
      const data = (await resp.json().catch(() => ({}))) as ExamStartResponse & { error?: string };
      if (!resp.ok) {
        setCertError(data.error || 'Unable to start timed certification exam.');
        return;
      }
      setCertSession(data);
      setCertAnswers({});
      setFlaggedQuestionIds({});
      setCertIndex(0);
      setCertRemainingSec(data.durationSeconds);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : 'Unable to start certification exam.');
    } finally {
      setStartingCertExam(false);
    }
  }, [isOnline, language, selectedCertExam, t, user?.isDemoPersona]);

  const handleSubmitCertExam = useCallback(async () => {
    if (!certSession || submittingCertExam) return;
    setSubmittingCertExam(true);
    setCertError(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/exams/submit', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sessionId: certSession.sessionId,
          answers: certAnswers,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as ExamSubmitResponse & { error?: string };
      if (!resp.ok) {
        setCertError(data.error || 'Exam grading failed.');
        return;
      }
      setCertResult(data);
      setCertSession(null);
      void loadHistory();
    } catch (err) {
      setCertError(err instanceof Error ? err.message : 'Unable to submit timed exam.');
    } finally {
      setSubmittingCertExam(false);
    }
  }, [certAnswers, certSession, loadHistory, submittingCertExam]);

  useEffect(() => {
    if (quizMode !== 'cert_exam' || !certSession || certResult) return;
    const timer = window.setInterval(() => {
      const msLeft = Date.parse(certSession.expiresAt) - Date.now();
      const secLeft = Math.max(0, Math.ceil(msLeft / 1000));
      setCertRemainingSec(secLeft);
      if (secLeft <= 0 && !certAutoSubmittedRef.current) {
        certAutoSubmittedRef.current = true;
        window.clearInterval(timer);
        void handleSubmitCertExam();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [certResult, certSession, handleSubmitCertExam, quizMode]);

  const resetAttempt = useCallback((nextTrack?: QuizTrack, nextMode?: QuizMode | 'cert_exam') => {
    if (nextTrack) setSelectedTrack(nextTrack);
    if (nextMode) setQuizMode(nextMode);
    if (nextMode && nextMode !== 'cert_exam') {
      setCertSession(null);
      setCertResult(null);
      setCertError(null);
    }
    setCurrentIndex(0);
    setSelectedOption(null);
    setIsAnswered(false);
    setAnswersByIndex({});
    setIsFinished(false);
    setQueuedAttemptId(null);
    setSaveNotice(null);
    setRemainingSeconds(TIMED_LIMIT_SECONDS);
    startTimestampRef.current = Date.now();
    isSubmittingRef.current = false;
  }, []);

  const handleSelectOption = (index: number) => {
    if (quizMode === 'practice' && isAnswered) return;
    setSelectedOption(index);
    setAnswersByIndex((prev) => ({ ...prev, [currentIndex]: index }));
    if (quizMode === 'practice') {
      setIsAnswered(true);
    }
  };

  const handleNext = async () => {
    if (currentIndex + 1 < questions.length) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      const existingChoice = answersByIndex[nextIdx];
      setSelectedOption(typeof existingChoice === 'number' ? existingChoice : null);
      setIsAnswered(quizMode === 'practice' && typeof existingChoice === 'number');
    } else {
      await finalizeAttempt(answersByIndex);
    }
  };

  const finalPercentage = Math.round((liveScore / Math.max(1, questions.length)) * 100);
  const answeredCount = Object.keys(answersByIndex).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Return & Role Context Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => navigateTo(returnView)}
            className="inline-flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Portal</span>
          </button>

          <div className="flex items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400">
            <button
              onClick={() => navigateTo('progress')}
              className="hover:text-cyan-600 dark:hover:text-cyan-400 transition underline-offset-4 hover:underline"
            >
              Progress &amp; Skills
            </button>
            <span>·</span>
            <button
              onClick={() => navigateTo('profile')}
              className="hover:text-cyan-600 dark:hover:text-cyan-400 transition underline-offset-4 hover:underline"
            >
              Profile &amp; Settings
            </button>
          </div>
        </div>

        {/* Staff Calibration Context Banner */}
        {isStaffCalibration && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-50 dark:bg-cyan-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <div className="flex items-center gap-2 text-cyan-800 dark:text-cyan-200">
              <ShieldAlert className="w-4 h-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
              <span>
                Staff Calibration &amp; Assessment Preview ({user?.role}) — Verify track questions, timed pacing, and domain mappings.
              </span>
            </div>
            <button
              onClick={() => navigateTo(returnView)}
              className="text-cyan-700 dark:text-cyan-300 font-bold hover:underline whitespace-nowrap shrink-0"
            >
              Return to Role Console
            </button>
          </div>
        )}

        {/* Track & Mode Selector */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                Interactive Quiz &amp; Assessment Engine
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {TRACK_LABELS[selectedTrack].subtitle}
              </p>
            </div>

            {/* Mode Switcher */}
            <div
              className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 font-mono text-xs shrink-0 flex-wrap gap-0.5"
              role="group"
              aria-label="Quiz Mode"
            >
              <button
                type="button"
                onClick={() => resetAttempt(undefined, 'practice')}
                className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap ${
                  quizMode === 'practice'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('exam.modePractice')}
              </button>
              <button
                type="button"
                onClick={() => resetAttempt(undefined, 'timed')}
                className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                  quizMode === 'timed'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-cyan-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Timer className="w-3.5 h-3.5" />
                <span>{t('exam.modeTimedDrill')}</span>
              </button>
              <button
                type="button"
                onClick={() => resetAttempt(undefined, 'cert_exam')}
                className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                  quizMode === 'cert_exam'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-amber-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('exam.modeCertExam')}</span>
              </button>
            </div>
          </div>

          {quizMode !== 'cert_exam' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 font-mono text-xs">
              {(['dual', 'networking', 'maintenance', 'safety'] as QuizTrack[]).map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => resetAttempt(tr)}
                  className={`px-3 py-2 rounded-xl border text-left transition ${
                    selectedTrack === tr
                      ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-300 font-bold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="truncate">{TRACK_LABELS[tr].title}</div>
                  <div className="text-[10px] opacity-75 mt-0.5 tabular-nums">
                    {buildTrackQuestions(tr).length} Questions
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Server-Authoritative Certification Mock Exam Workspace */}
        {quizMode === 'cert_exam' ? (
          <div className="space-y-6">
            {certError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-mono text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
                <span>{certError}</span>
                <button
                  type="button"
                  onClick={() => setCertError(null)}
                  className="underline font-bold shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {!certSession && !certResult && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
                  {CERTIFICATION_EXAM_LIST.map((bp) => {
                    const active = selectedCertExam === bp.track;
                    return (
                      <button
                        key={bp.track}
                        type="button"
                        onClick={() => setSelectedCertExam(bp.track)}
                        className={`p-4 rounded-xl border text-left transition space-y-2 ${
                          active
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-slate-900 dark:text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-amber-600 dark:text-amber-400">{bp.code}</span>
                          <span className="tabular-nums text-[11px] px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                            {Math.round(bp.durationSeconds / 60)}:00
                          </span>
                        </div>
                        <div className="font-bold text-sm font-sans">
                          {language === 'fr' ? bp.titleFr : bp.titleEn}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-sans leading-relaxed">
                          {language === 'fr' ? bp.subtitleFr : bp.subtitleEn}
                        </p>
                        <div className="text-[11px] text-slate-500 tabular-nums pt-1 border-t border-slate-200 dark:border-slate-800">
                          {bp.questionCount} Qs · Pass {bp.passPercent}% · {bp.domains.length} Domains
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {CERTIFICATION_EXAM_BLUEPRINTS[selectedCertExam].domains.join(' · ')}
                  </div>
                  <button
                    type="button"
                    disabled={startingCertExam}
                    onClick={() => void handleStartCertExam()}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-mono text-xs font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{startingCertExam ? t('exam.starting') : t('exam.startOfficial')}</span>
                  </button>
                </div>
              </div>
            )}

            {certSession && !certResult && (() => {
              const activeQ = certSession.questions[certIndex] || certSession.questions[0];
              const chosen = certAnswers[activeQ.id];
              const isFlagged = Boolean(flaggedQuestionIds[activeQ.id]);
              const answeredTotal = Object.keys(certAnswers).length;

              return (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 font-mono text-xs tabular-nums">
                    <div>
                      <span className="text-amber-600 dark:text-amber-400 font-bold uppercase">
                        {certSession.title}
                      </span>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeQ.domain} · {activeQ.difficulty}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div
                        className={`inline-flex items-center gap-1.5 font-bold ${
                          certRemainingSec <= 180 ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        <span>{formatClock(certRemainingSec)}</span>
                      </div>
                      <span className="text-slate-700 dark:text-slate-300 font-bold">
                        {answeredTotal}/{certSession.questions.length}
                      </span>
                    </div>
                  </div>

                  {/* Question Navigator Strip */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                    {certSession.questions.map((q, idx) => {
                      const hasAns = typeof certAnswers[q.id] === 'number';
                      const flagged = Boolean(flaggedQuestionIds[q.id]);
                      const isCurr = idx === certIndex;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setCertIndex(idx)}
                          className={`w-8 h-8 rounded-lg border font-bold tabular-nums relative transition ${
                            isCurr
                              ? 'border-cyan-500 bg-cyan-500 text-slate-950'
                              : hasAns
                              ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500'
                          }`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Exam Question */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
                    <div className="flex items-start justify-between gap-4">
                      <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-relaxed">
                        {certIndex + 1}. {activeQ.prompt}
                      </h2>
                      <button
                        type="button"
                        onClick={() =>
                          setFlaggedQuestionIds((prev) => ({
                            ...prev,
                            [activeQ.id]: !prev[activeQ.id],
                          }))
                        }
                        className={`px-2.5 py-1.5 rounded-lg border font-mono text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                          isFlagged
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-bold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>{isFlagged ? t('exam.flagged') : t('exam.flagQuestion')}</span>
                      </button>
                    </div>

                    <div className="space-y-3">
                      {activeQ.options.map((opt, optIdx) => {
                        const isSelected = chosen === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setCertAnswers((prev) => ({ ...prev, [activeQ.id]: optIdx }))
                            }
                            className={`w-full text-left p-4 rounded-xl border transition flex items-start gap-3 ${
                              isSelected
                                ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-950 dark:text-cyan-200 font-semibold'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div className="w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 flex items-center justify-center text-xs font-mono shrink-0 mt-0.5 font-bold">
                              {String.fromCharCode(65 + optIdx)}
                            </div>
                            <span className="text-xs sm:text-sm leading-relaxed">{opt}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-xs">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={certIndex === 0}
                          onClick={() => setCertIndex((i) => Math.max(0, i - 1))}
                          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={certIndex + 1 >= certSession.questions.length}
                          onClick={() =>
                            setCertIndex((i) => Math.min(certSession.questions.length - 1, i + 1))
                          }
                          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={submittingCertExam}
                        onClick={() => void handleSubmitCertExam()}
                        className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{submittingCertExam ? t('exam.submitting') : t('exam.submitExam')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {certResult && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="w-4 h-4" />
                      <span>{t('exam.serverVerified')}</span>
                    </span>
                    <h2 className="text-2xl font-black text-slate-900 dark:text-white">
                      {certResult.passed ? 'Certification Exam Passed' : 'Exam Completed — Review Gaps'}
                    </h2>
                    <p className="text-xs font-mono text-slate-500 tabular-nums">
                      Score: {certResult.score}/{certResult.maxScore} ({certResult.percentage}%) · Pass:{' '}
                      {certResult.passPercent}% · {certResult.durationSeconds}s
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCertResult(null);
                        setCertSession(null);
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 font-mono text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      New Exam
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('progress')}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold whitespace-nowrap"
                    >
                      Open Progress
                    </button>
                  </div>
                </div>

                {certResult.issuedCertificates.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-mono text-emerald-800 dark:text-emerald-200">
                      <strong>{t('cert.earnedBannerTitle')}</strong>{' '}
                      {certResult.issuedCertificates.map((c) => `${c.title} (${c.certHash})`).join(', ')}
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('profile')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-mono text-xs font-bold whitespace-nowrap"
                    >
                      View Diploma
                    </button>
                  </div>
                )}

                <div className="space-y-2.5">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 font-bold">
                    {t('exam.domainBreakdown')}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
                    {certResult.domainBreakdown.map((d) => (
                      <div
                        key={d.domain}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold truncate">{d.domain}</span>
                          <span className="tabular-nums font-bold">
                            {d.correct}/{d.total} ({d.percentage}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              d.percentage >= 75 ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${d.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {certResult.review.map((item, idx) => (
                    <div
                      key={item.questionId}
                      className={`p-4 rounded-xl border text-xs space-y-1.5 ${
                        item.isCorrect
                          ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20'
                      }`}
                    >
                      <div className="font-bold text-slate-900 dark:text-white">
                        {idx + 1}. {item.prompt}
                      </div>
                      <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        Your answer:{' '}
                        <strong>
                          {item.selectedIndex !== null ? item.options[item.selectedIndex] : 'Unanswered'}
                        </strong>{' '}
                        · Correct: <strong>{item.options[item.correctIndex]}</strong>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
        <>
        {/* Active Quiz Progress Strip */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 font-mono text-xs tabular-nums">
          <div>
            <span className="text-cyan-700 dark:text-cyan-400 font-bold uppercase">
              {TRACK_LABELS[selectedTrack].title}
            </span>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
              Domain: {currentQ.domain} · {currentQ.difficulty}
            </div>
          </div>
          <div className="flex items-center gap-5">
            {quizMode === 'timed' && !isFinished && (
              <div
                className={`inline-flex items-center gap-1.5 font-bold ${
                  remainingSeconds <= 60 ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatClock(remainingSeconds)}</span>
              </div>
            )}
            <div className="text-right">
              <div className="text-slate-900 dark:text-white font-bold text-sm">
                Question {Math.min(currentIndex + 1, questions.length)} of {questions.length}
              </div>
              <div className="text-emerald-600 dark:text-emerald-400">
                {quizMode === 'practice'
                  ? `Score: ${liveScore}/${questions.length}`
                  : `Answered: ${answeredCount}/${questions.length}`}
              </div>
            </div>
          </div>
        </div>

        {/* Question Card or Final Summary */}
        {!isFinished ? (
          <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-mono text-slate-500">
                {quizMode === 'practice'
                  ? 'Practice Mode · Instant rationale after selection'
                  : 'Timed Exam Mode · Rationale shown upon completion'}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-relaxed">
                {currentQ.text}
              </h2>
            </div>

            <div className="space-y-3">
              {currentQ.options.map((option, idx) => {
                const isSelected = selectedOption === idx;
                const isCorrect = idx === currentQ.correctIndex;
                const revealResult = quizMode === 'practice' && isAnswered;

                let btnStyle =
                  'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700 text-slate-800 dark:text-slate-200';
                if (revealResult) {
                  if (isCorrect) {
                    btnStyle =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300 font-bold';
                  } else if (isSelected && !isCorrect) {
                    btnStyle =
                      'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-300';
                  } else {
                    btnStyle =
                      'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/20 text-slate-400 opacity-70';
                  }
                } else if (isSelected) {
                  btnStyle =
                    'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-950 dark:text-cyan-200 font-semibold';
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectOption(idx)}
                    disabled={quizMode === 'practice' && isAnswered}
                    className={`w-full text-left p-4 rounded-xl border transition flex items-start gap-3 ${btnStyle}`}
                  >
                    <div className="w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 flex items-center justify-center text-xs font-mono shrink-0 mt-0.5 font-bold">
                      {String.fromCharCode(65 + idx)}
                    </div>
                    <span className="text-xs sm:text-sm leading-relaxed">{option}</span>
                  </button>
                );
              })}
            </div>

            {quizMode === 'practice' && isAnswered && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 font-mono text-xs">
                <div className="flex items-center gap-2 font-bold text-cyan-700 dark:text-cyan-400">
                  <BookOpen className="w-4 h-4" />
                  <span>Technical Rationale &amp; Reference</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 font-sans text-xs leading-relaxed">
                  {currentQ.explanation}
                </p>
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold flex items-center gap-1.5 hover:from-emerald-400 hover:to-cyan-400 transition whitespace-nowrap"
                  >
                    <span>
                      {currentIndex + 1 === questions.length ? 'Finish & Save Results' : 'Next Question'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {quizMode === 'timed' && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-xs">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => {
                    const prevIdx = Math.max(0, currentIndex - 1);
                    setCurrentIndex(prevIdx);
                    setSelectedOption(
                      typeof answersByIndex[prevIdx] === 'number' ? answersByIndex[prevIdx] : null
                    );
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={typeof answersByIndex[currentIndex] !== 'number'}
                  onClick={handleNext}
                  className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <span>
                    {currentIndex + 1 === questions.length ? 'Submit Timed Drill' : 'Next Question'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-6">
            <div
              className={`w-16 h-16 rounded-2xl border flex items-center justify-center mx-auto ${
                finalPercentage >= 75
                  ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-50 dark:bg-amber-950 border-amber-500/40 text-amber-600 dark:text-amber-400'
              }`}
            >
              <Award className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                {finalPercentage >= 75 ? 'Assessment Passed' : 'Assessment Completed — Review Suggested'}
              </h2>
              <p className="text-slate-600 dark:text-slate-400 text-xs font-mono tabular-nums">
                Score: {liveScore} / {questions.length} ({finalPercentage}%) · Pass Threshold: 75%
              </p>
              {saveNotice && (
                <p className="text-xs font-mono text-cyan-700 dark:text-cyan-400">
                  {savingAttempt ? 'Persisting results...' : saveNotice}
                </p>
              )}

              {queuedAttempt && (
                <div className="pt-1 flex justify-center">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-mono font-bold ${
                      queuedAttempt.status === 'synced'
                        ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : queuedAttempt.status === 'failed' || queuedAttempt.status === 'conflict'
                        ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-500/40 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-50 dark:bg-amber-950/70 border-amber-500/40 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {queuedAttempt.status === 'synced' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : queuedAttempt.status === 'failed' || queuedAttempt.status === 'conflict' ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {queuedAttempt.status === 'synced'
                        ? `${t('offline.synced')} (${language === 'fr' ? 'Note officielle enregistrée' : 'Grade Synced'})`
                        : queuedAttempt.status === 'failed' || queuedAttempt.status === 'conflict'
                        ? t('offline.failed')
                        : `${t('offline.pendingSync')} (${language === 'fr' ? 'En attente' : 'Queued'})`}
                    </span>
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-center gap-3 font-mono text-xs flex-wrap">
              <button
                type="button"
                onClick={() => resetAttempt()}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retake Drill</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('progress')}
                className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center gap-2 whitespace-nowrap"
              >
                <span>Open Progress &amp; Skills</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        </>
        )}

        {/* Recent Assessment History */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-mono">
                Recent Assessment History
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Completed drills feed directly into your Engineering Competency Radar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {historyLoading ? (
            <div className="space-y-2">
              <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
              <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            </div>
          ) : historyError ? (
            <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-mono flex items-center justify-between gap-3">
              <span>{historyError}</span>
              <button
                type="button"
                onClick={() => void loadHistory()}
                className="underline font-bold shrink-0"
              >
                Retry
              </button>
            </div>
          ) : history.length === 0 ? (
            <div className="py-6 text-center text-xs font-mono text-slate-500">
              No saved quiz attempts yet. Complete any track drill above to record your first score.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 font-mono text-xs">
              {history.slice(0, 6).map((attempt) => (
                <div
                  key={attempt.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {attempt.quizTitle}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {attempt.mode.toUpperCase()} · {attempt.durationSeconds}s ·{' '}
                      {new Date(attempt.completedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {attempt.score}/{attempt.maxScore} ({attempt.percentage}%)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        attempt.passed
                          ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                          : 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                      }`}
                    >
                      {attempt.passed ? 'PASSED' : 'REVIEW'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
