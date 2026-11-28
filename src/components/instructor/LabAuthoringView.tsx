import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers,
  Code2,
  Save,
  CheckCircle2,
  Flame,
  WifiOff,
  Plus,
  Trash2,
  BookOpen,
  AlertCircle,
  RefreshCw,
  Film,
  Sparkles,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { auth, getAuthHeaders } from '../../lib/firebase';
import { RoleSubNav } from '../common/RoleSubNav';
import { INSTRUCTOR_NAV_TABS } from './instructorNav';
import {
  AuthoredLabRecord,
  CatalogCourseRecord,
  DEFAULT_BILINGUAL_CATALOG_COURSES,
  firestoreService,
} from '../../services/firestoreService';
import { OFFLINE_COURSE_PACKS, OFFLINE_LAB_PACK } from '../../../shared/offlineLabs';
import { validateNetMentorYaml, type AiGeneratedQuestionItem } from '../../../shared/phase5';

const DEFAULT_YAML = `lab_id: "LAB-NET-OSPF-09"
title: "Multi-Area OSPFv2 Route Summarization & Virtual Link"
target_certification: "Cisco CCNA 200-301"
duration_minutes: 45

topology:
  routers:
    - hostname: "R1-CORE"
      area: 0
      interfaces:
        - name: "Gi0/0"
          ip: "10.0.0.1/30"
          peer: "R2-ABR:Gi0/0"
    - hostname: "R2-ABR"
      areas: [0, 1]
      interfaces:
        - name: "Gi0/0"
          ip: "10.0.0.2/30"
        - name: "Gi0/1"
          ip: "192.168.10.1/24"
          peer: "R3-EDGE:Gi0/0"

injected_fault:
  type: "MTU_MISMATCH"
  target_interface: "R2-ABR:Gi0/0"
  set_mtu: 1400 # Causes OSPF to stall in EXSTART/EXCHANGE state

rubrics:
  - id: "r1"
    description: "Diagnose OSPF adjacency hang in EXSTART state"
    points: 25
  - id: "r2"
    description: "Align MTU to 1500 on R2-ABR GigabitEthernet0/0"
    points: 35
  - id: "r3"
    description: "Verify Full/BDR neighbor adjacency via 'show ip ospf neighbor'"
    points: 40
`;

interface LabAuthoringViewProps {
  mode?: 'courses' | 'labs';
}

export const LabAuthoringView: React.FC<LabAuthoringViewProps> = ({ mode = 'labs' }) => {
  const { user, navigateTo } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline, enqueueInstructorLabDraft } = useOffline();

  const [authoredLabs, setAuthoredLabs] = useState<AuthoredLabRecord[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<CatalogCourseRecord[]>(
    DEFAULT_BILINGUAL_CATALOG_COURSES
  );
  const [editingCourse, setEditingCourse] = useState<CatalogCourseRecord | null>(null);
  const [savingCourse, setSavingCourse] = useState(false);

  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);
  const [trackFilter, setTrackFilter] = useState<'all' | 'networking' | 'maintenance' | 'dual'>(
    'all'
  );
  const [selectedTrack, setSelectedTrack] = useState<'networking' | 'maintenance' | 'dual'>(
    'networking'
  );
  const [labStatus, setLabStatus] = useState<'draft' | 'published'>('draft');
  const [yamlContent, setYamlContent] = useState(DEFAULT_YAML);
  const [yamlValid, setYamlValid] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const hasEditedRef = useRef(false);

  // Phase 5: Instructor AI Co-Author State
  const [aiAuthorMode, setAiAuthorMode] = useState<'yaml_lab' | 'quiz_questions'>('yaml_lab');
  const [aiTopic, setAiTopic] = useState('OSPFv2 EXSTART MTU mismatch on multi-area ABR trunk');
  const [aiDifficulty, setAiDifficulty] = useState<'Beginner' | 'Intermediate' | 'Hard'>('Intermediate');
  const [aiCount, setAiCount] = useState(4);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    mode: 'yaml_lab' | 'quiz_questions';
    title?: string;
    yamlContent?: string;
    summaryEn: string;
    summaryFr: string;
    questions?: AiGeneratedQuestionItem[];
    yamlValidation?: ReturnType<typeof validateNetMentorYaml> | null;
    offlineFallback?: boolean;
  } | null>(null);
  const [copiedQuizJson, setCopiedQuizJson] = useState(false);

  const loadLabs = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [list, coursesRemote] = await Promise.all([
        firestoreService.listAuthoredLabs(),
        mode === 'courses'
          ? firestoreService.listCatalogCourses(true).catch(() => [])
          : Promise.resolve([] as CatalogCourseRecord[]),
      ]);
      setAuthoredLabs(list);
      if (mode === 'courses' && coursesRemote.length > 0) {
        const merged = new Map<string, CatalogCourseRecord>();
        DEFAULT_BILINGUAL_CATALOG_COURSES.forEach((c) => merged.set(c.id, c));
        coursesRemote.forEach((c) => merged.set(c.id, c));
        setCatalogCourses(Array.from(merged.values()));
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to fetch authored YAML labs from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOnline, mode]);

  useEffect(() => {
    void loadLabs();
  }, [loadLabs]);

  const handleSaveCatalogCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse || !user?.id) return;
    setSavingCourse(true);
    setSaveBanner(null);
    try {
      const saved = await firestoreService.saveCatalogCourse({
        ...editingCourse,
        updatedBy: user.id,
      });
      setCatalogCourses((prev) => {
        const filtered = prev.filter((c) => c.id !== saved.id);
        return [saved, ...filtered];
      });
      setEditingCourse(null);
      setSaveBanner(
        language === 'fr'
          ? `Formation « ${saved.titleFr || saved.titleEn} » enregistrée dans catalog_courses.`
          : `Saved course "${saved.titleEn}" (${saved.published ? 'PUBLISHED' : 'DRAFT'}) to catalog_courses.`
      );
    } catch (err) {
      setSaveBanner(err instanceof Error ? err.message : 'Failed to save catalog course.');
    } finally {
      setSavingCourse(false);
    }
  };

  const { cachedSnapshot, isUsingCachedSnapshot } = useVisitedPageCache<{
    yamlContent: string;
    authoredLabs: AuthoredLabRecord[];
  }>({
    routeKey: 'staff-instructor-lab-authoring',
    path: mode === 'courses' ? '/teach/courses' : '/teach/labs',
    title: mode === 'courses' ? 'Curriculum & Courses Studio' : 'YAML Lab Topology Studio',
    data: { yamlContent, authoredLabs },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data && !hasEditedRef.current) {
      if (cachedSnapshot.data.yamlContent) {
        setYamlContent(cachedSnapshot.data.yamlContent);
        const val = cachedSnapshot.data.yamlContent;
        setYamlValid(
          val.includes('lab_id:') && val.includes('topology:') && val.includes('rubrics:')
        );
      }
      if (Array.isArray(cachedSnapshot.data.authoredLabs)) {
        setAuthoredLabs(cachedSnapshot.data.authoredLabs);
      }
      setLoading(false);
    }
  }, [cachedSnapshot, isOnline]);

  const parsedPreview = useMemo(() => {
    const idMatch = yamlContent.match(/lab_id:\s*"?([^"\n]+)"?/);
    const titleMatch = yamlContent.match(/title:\s*"?([^"\n]+)"?/);
    const certMatch = yamlContent.match(/target_certification:\s*"?([^"\n]+)"?/);
    const faultMatch = yamlContent.match(/type:\s*"?([^"\n]+)"?/);
    const hostnames = Array.from(yamlContent.matchAll(/hostname:\s*"?([^"\n]+)"?/g)).map(
      (m) => m[1].trim()
    );
    return {
      labId: (idMatch?.[1] || 'LAB-NET-OSPF-09').trim(),
      title: (titleMatch?.[1] || 'Custom YAML Lab Topology').trim(),
      targetCert: (certMatch?.[1] || 'Cisco CCNA 200-301').trim(),
      faultType: (faultMatch?.[1] || 'NONE_CONFIGURED').trim(),
      hostnames: hostnames.length > 0 ? hostnames : ['NODE-A', 'NODE-B'],
    };
  }, [yamlContent]);

  const handleYamlChange = (val: string) => {
    hasEditedRef.current = true;
    setYamlContent(val);
    setYamlValid(val.includes('lab_id:') && val.includes('topology:') && val.includes('rubrics:'));
  };

  const handleSelectLab = (lab: AuthoredLabRecord) => {
    hasEditedRef.current = true;
    setSelectedLabId(lab.id);
    setYamlContent(lab.yamlContent);
    setSelectedTrack(lab.track || 'networking');
    setLabStatus(lab.status === 'published' ? 'published' : 'draft');
    setYamlValid(
      lab.yamlContent.includes('lab_id:') &&
        lab.yamlContent.includes('topology:') &&
        lab.yamlContent.includes('rubrics:')
    );
    if (mode === 'courses') {
      navigateTo('teach_labs');
    }
  };

  const handleNewDraft = () => {
    hasEditedRef.current = true;
    const suffix = Date.now().toString(36).toUpperCase().slice(-4);
    setSelectedLabId(null);
    setLabStatus('draft');
    setYamlContent(DEFAULT_YAML.replace('LAB-NET-OSPF-09', `LAB-NET-OSPF-${suffix}`));
    setYamlValid(true);
  };

  const handleSave = async (overrideStatus?: 'draft' | 'published') => {
    if (!yamlValid) return;
    setSaving(true);
    setSaveBanner(null);
    const nextStatus = overrideStatus || labStatus;
    const targetId = selectedLabId || parsedPreview.labId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const existing = authoredLabs.find((l) => l.id === targetId);

    try {
      if (isOnline && user?.id) {
        const saved = await firestoreService.saveAuthoredLab({
          id: targetId,
          title: parsedPreview.title,
          track: selectedTrack,
          targetCert: parsedPreview.targetCert,
          yamlContent,
          status: nextStatus,
          authorUid: existing?.authorUid || user.id,
          authorName: existing?.authorName || user.name || user.email || 'Instructor',
          createdAt: existing?.createdAt,
        });
        setSelectedLabId(saved.id);
        setLabStatus(saved.status === 'published' ? 'published' : 'draft');
        setAuthoredLabs((prev) => {
          const filtered = prev.filter((item) => item.id !== saved.id);
          return [saved, ...filtered];
        });
      }

      await enqueueInstructorLabDraft({
        labDraftId: targetId,
        title: parsedPreview.title,
        yamlContent,
      });

      setSaveSuccess(true);
      setSaveBanner(
        isOnline
          ? `Saved "${parsedPreview.title}" (${nextStatus.toUpperCase()}) to Firestore authored_labs.`
          : `Saved "${targetId}" locally and queued offline for automatic sync on reconnect.`
      );
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      setSaveBanner(
        err instanceof Error ? err.message : 'Unable to save YAML topology to Firestore.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (lab: AuthoredLabRecord) => {
    const nextStatus = lab.status === 'published' ? 'draft' : 'published';
    try {
      const updated = await firestoreService.saveAuthoredLab({
        ...lab,
        status: nextStatus,
      });
      setAuthoredLabs((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setSaveBanner(`Updated "${updated.title}" status to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      setSaveBanner(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleDeleteLab = async (lab: AuthoredLabRecord) => {
    try {
      await firestoreService.deleteAuthoredLab(lab.id);
      setAuthoredLabs((prev) => prev.filter((row) => row.id !== lab.id));
      if (selectedLabId === lab.id) {
        setSelectedLabId(null);
      }
      setSaveBanner(`Deleted authored lab "${lab.title}".`);
    } catch (err) {
      setSaveBanner(err instanceof Error ? err.message : 'Unable to delete authored lab.');
    }
  };

  const handleGenerateAiAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) return;
    if (!auth.currentUser) {
      setAiError(
        language === 'fr'
          ? 'Veuillez vous connecter avec un compte Firebase Instructeur pour utiliser le co-auteur IA.'
          : 'Please sign in with a Firebase Instructor account to invoke the Gemini AI co-author.'
      );
      return;
    }
    setAiGenerating(true);
    setAiError(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/instructor/ai-author', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: aiAuthorMode,
          topic: aiTopic.trim(),
          track: selectedTrack,
          difficulty: aiDifficulty,
          count: aiCount,
          language,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setAiError(data.error || 'Unable to generate AI authoring draft.');
        return;
      }
      setAiResult({
        mode: data.mode === 'quiz_questions' ? 'quiz_questions' : 'yaml_lab',
        title: data.title,
        yamlContent: data.yamlContent,
        summaryEn: data.summaryEn || '',
        summaryFr: data.summaryFr || '',
        questions: Array.isArray(data.questions) ? data.questions : undefined,
        yamlValidation:
          data.yamlValidation ||
          (typeof data.yamlContent === 'string' ? validateNetMentorYaml(data.yamlContent) : null),
        offlineFallback: Boolean(data.offlineFallback),
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI co-author request failed.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleLoadGeneratedYaml = () => {
    if (!aiResult?.yamlContent) return;
    setSelectedLabId(null);
    setLabStatus('draft');
    handleYamlChange(aiResult.yamlContent);
    setSaveBanner(
      language === 'fr'
        ? 'Topologie YAML générée par Gemini chargée dans l’éditeur. Cliquez sur Save Draft ou Publish Lab pour persister.'
        : 'Loaded Gemini-generated YAML topology into the editor. Save Draft or Publish Lab to persist.'
    );
  };

  const handleCopyQuizJson = async () => {
    if (!aiResult?.questions) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(aiResult.questions, null, 2));
      setCopiedQuizJson(true);
      setTimeout(() => setCopiedQuizJson(false), 2000);
    } catch {
      // Clipboard unavailable in sandbox
    }
  };

  const filteredLabs = useMemo(
    () =>
      authoredLabs.filter((l) => trackFilter === 'all' || (l.track || 'networking') === trackFilter),
    [authoredLabs, trackFilter]
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2 text-xs font-mono font-medium text-cyan-700 dark:text-cyan-400">
              <span className="inline-flex items-center gap-2">
                {mode === 'courses' ? (
                  <BookOpen className="w-3.5 h-3.5" />
                ) : (
                  <Code2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {mode === 'courses'
                    ? 'CURRICULUM & COURSE BLUEPRINTS'
                    : 'YAML LAB TOPOLOGY STUDIO'}
                </span>
              </span>
              {isUsingCachedSnapshot && cachedSnapshot && (
                <>
                  <span className="text-slate-400 dark:text-slate-600">·</span>
                  <span className="text-amber-600 dark:text-amber-300 inline-flex items-center gap-1.5">
                    <WifiOff className="w-3 h-3" />
                    <span>Offline Copy</span>
                  </span>
                </>
              )}
            </div>
            <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {mode === 'courses'
                ? 'Curriculum Modules & Authored Labs'
                : 'YAML Lab Topology & Fault Authoring Studio'}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-1">
              {mode === 'courses'
                ? 'Manage course curriculum packs, publish authored lab topologies to learner tracks, and coordinate diagram animations.'
                : 'Define declarative network topologies, inject deterministic hardware/routing faults, and co-author bilingual scenarios with Gemini.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
            <button
              type="button"
              onClick={() => navigateTo('studio')}
              className="px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition flex items-center gap-1.5"
            >
              <Film className="w-4 h-4" />
              <span>Diagram Studio</span>
            </button>
            {mode === 'labs' && (
              <button
                type="button"
                onClick={handleNewDraft}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>New Draft</span>
              </button>
            )}
          </div>
        </div>

        <RoleSubNav
          tabs={INSTRUCTOR_NAV_TABS}
          activeView={mode === 'courses' ? 'teach_courses' : 'teach_labs'}
          rightSlot={
            <button
              type="button"
              onClick={() => void loadLabs()}
              className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white font-mono text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          }
        />

        {loadError && (
          <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-950/30 text-rose-200 font-mono text-xs flex items-center justify-between gap-4">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{loadError}</span>
            </span>
            <button
              type="button"
              onClick={() => void loadLabs()}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {saveBanner && (
          <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 text-emerald-300 font-mono text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {saveBanner}
            </span>
            <button onClick={() => setSaveBanner(null)} className="underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        {mode === 'courses' ? (
          <div className="space-y-6 font-mono text-xs">
            {/* Public Catalog Courses Manager */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    {t('portal.coursesMgr')} ({catalogCourses.length})
                  </h2>
                  <p className="text-slate-400 font-sans text-xs">
                    {language === 'fr'
                      ? 'Publiez ou modifiez les formations bilingues du catalogue public et associez vos labos YAML publiés.'
                      : 'Publish bilingual public courses and attach core or published YAML sandbox labs.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditingCourse({
                      id: `course-${Date.now().toString(36)}`,
                      slug: `custom-track-${Date.now().toString(36)}`,
                      domain: 'Networking',
                      cert: 'Cisco CCNA',
                      level: 'Intermediate',
                      durationEn: '6 Weeks',
                      durationFr: '6 Semaines',
                      labsCount: 12,
                      price: '$159 / mo',
                      titleEn: 'New Engineering Track',
                      titleFr: 'Nouveau Parcours Ingénierie',
                      descriptionEn: 'Hands-on sandbox curriculum backed by NetMentor YAML rubrics.',
                      descriptionFr: 'Programme pratique avec laboratoires évalués YAML.',
                      linkedLabIds: ['lab-vlan-trunking-01'],
                      published: true,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{language === 'fr' ? 'Nouvelle Formation' : 'New Catalog Course'}</span>
                </button>
              </div>

              {editingCourse && (
                <form
                  onSubmit={(e) => void handleSaveCatalogCourse(e)}
                  className="p-4 rounded-2xl bg-slate-950 border border-cyan-500/40 space-y-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Title (EN)</label>
                      <input
                        required
                        value={editingCourse.titleEn}
                        onChange={(e) =>
                          setEditingCourse({ ...editingCourse, titleEn: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Titre (FR)</label>
                      <input
                        value={editingCourse.titleFr || ''}
                        onChange={(e) =>
                          setEditingCourse({ ...editingCourse, titleFr: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">URL Slug</label>
                      <input
                        required
                        value={editingCourse.slug}
                        onChange={(e) =>
                          setEditingCourse({ ...editingCourse, slug: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <select
                      value={editingCourse.domain}
                      onChange={(e) =>
                        setEditingCourse({
                          ...editingCourse,
                          domain: e.target.value as CatalogCourseRecord['domain'],
                        })
                      }
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                    >
                      <option value="Networking">Networking</option>
                      <option value="Hardware">Hardware</option>
                      <option value="Operating Systems">Operating Systems</option>
                      <option value="Software">Software</option>
                    </select>
                    <input
                      value={editingCourse.cert}
                      onChange={(e) =>
                        setEditingCourse({ ...editingCourse, cert: e.target.value })
                      }
                      placeholder="Certification (e.g. Cisco CCNA)"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                    />
                    <input
                      value={editingCourse.durationEn || ''}
                      onChange={(e) =>
                        setEditingCourse({ ...editingCourse, durationEn: e.target.value })
                      }
                      placeholder="Duration (e.g. 8 Weeks)"
                      className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                    />
                    <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingCourse.published}
                        onChange={(e) =>
                          setEditingCourse({ ...editingCourse, published: e.target.checked })
                        }
                      />
                      <span>{language === 'fr' ? 'Publié au catalogue' : 'Published in Catalog'}</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <textarea
                      rows={2}
                      value={editingCourse.descriptionEn}
                      onChange={(e) =>
                        setEditingCourse({ ...editingCourse, descriptionEn: e.target.value })
                      }
                      placeholder="English summary..."
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                    />
                    <textarea
                      rows={2}
                      value={editingCourse.descriptionFr || ''}
                      onChange={(e) =>
                        setEditingCourse({ ...editingCourse, descriptionFr: e.target.value })
                      }
                      placeholder="Résumé en français..."
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-slate-400 uppercase">
                      {t('catalog.linkedLabs')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        ...OFFLINE_LAB_PACK.map((l) => ({ id: l.id, label: l.code })),
                        ...authoredLabs
                          .filter((a) => a.status === 'published')
                          .map((a) => ({ id: a.id, label: `${a.id} (YAML)` })),
                      ].map((labOpt) => {
                        const checked = (editingCourse.linkedLabIds || []).includes(labOpt.id);
                        return (
                          <button
                            key={labOpt.id}
                            type="button"
                            onClick={() => {
                              const current = editingCourse.linkedLabIds || [];
                              const next = checked
                                ? current.filter((x) => x !== labOpt.id)
                                : [...current, labOpt.id];
                              setEditingCourse({ ...editingCourse, linkedLabIds: next });
                            }}
                            className={`px-2.5 py-1 rounded border text-[11px] ${
                              checked
                                ? 'bg-emerald-950 border-emerald-500 text-emerald-300 font-bold'
                                : 'bg-slate-900 border-slate-800 text-slate-400'
                            }`}
                          >
                            {labOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingCourse(null)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                    >
                      {language === 'fr' ? 'Annuler' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={savingCourse}
                      className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                    >
                      {savingCourse
                        ? language === 'fr'
                          ? 'Enregistrement...'
                          : 'Saving...'
                        : language === 'fr'
                        ? 'Enregistrer dans Firestore'
                        : 'Save to Firestore'}
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {catalogCourses.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-cyan-400 font-bold uppercase">{c.cert}</span>
                        <span
                          className={
                            c.published ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'
                          }
                        >
                          {c.published ? 'PUBLISHED' : 'DRAFT'}
                        </span>
                      </div>
                      <div className="text-white font-bold text-sm font-sans">
                        {language === 'fr' ? c.titleFr || c.titleEn : c.titleEn}
                      </div>
                      <div className="text-slate-400 text-[11px]">
                        Slug: {c.slug} · {c.linkedLabIds?.length || 0} linked labs
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingCourse(c)}
                      className="pt-2 text-left text-cyan-400 hover:underline text-[11px] font-bold"
                    >
                      {language === 'fr' ? 'Modifier / Lier Labos →' : 'Edit & Link Labs →'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Offline & Core Course Packs */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="font-bold text-white text-base">
                  Core Certification Course Modules ({OFFLINE_COURSE_PACKS.length})
                </span>
                <span className="text-slate-400">Synced with Offline Course Engine</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {OFFLINE_COURSE_PACKS.map((pack) => (
                  <div
                    key={pack.id}
                    className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-cyan-400 font-bold uppercase text-[10px]">
                        {pack.certBadge}
                      </span>
                      <span className="text-slate-500 text-[10px] tabular-nums">
                        {pack.lessons.length} Lessons
                      </span>
                    </div>
                    <div className="text-white font-bold text-sm font-sans">{pack.title[language]}</div>
                    <p className="text-slate-400 font-sans text-xs">
                      {pack.lessons[0]?.summary?.[language] ||
                        pack.lessons.map((l) => l.title[language]).join(' • ')}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo('teach_labs')}
                      className="pt-2 text-cyan-400 hover:underline text-[11px] font-bold"
                    >
                      Author Linked Lab →
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Authored Labs by Track */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Published &amp; Draft Lab Modules ({filteredLabs.length})
                  </h2>
                  <p className="text-slate-400 font-sans text-xs">
                    Toggle publication visibility or open any topology directly in the YAML Studio.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'networking', 'maintenance', 'dual'] as const).map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      onClick={() => setTrackFilter(tr)}
                      className={`px-3 py-1.5 rounded-lg border uppercase text-[10px] font-bold transition ${
                        trackFilter === tr
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {tr}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {[1, 2].map((r) => (
                    <div
                      key={r}
                      className="h-16 rounded-xl bg-slate-950 border border-slate-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredLabs.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3">
                  <div className="text-white font-bold text-sm">
                    No Authored Lab Topologies Found
                  </div>
                  <p className="text-slate-400 font-sans max-w-md mx-auto">
                    Create your first declarative YAML lab scenario to assign it to a certification curriculum track.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateTo('teach_labs')}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                  >
                    Open YAML Lab Studio
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredLabs.map((lab) => (
                    <div
                      key={lab.id}
                      className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold text-sm">{lab.title}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold border ${
                              lab.status === 'published'
                                ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                                : 'bg-amber-950 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {lab.status || 'draft'}
                          </span>
                        </div>
                        <div className="text-slate-400 text-[11px]">
                          ID: {lab.id} • Track: {(lab.track || 'networking').toUpperCase()} • Cert:{' '}
                          {lab.targetCert || 'CCNA'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(lab)}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 font-bold"
                        >
                          {lab.status === 'published' ? 'Revert to Draft' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectLab(lab)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                        >
                          Edit YAML
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* YAML Labs Authoring Studio */
          <div className="space-y-6 font-mono text-xs">
            {/* Gemini AI Lab & Exam Co-Author */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    <span>{t('author.aiTitle')}</span>
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-sans mt-0.5">
                    {language === 'fr'
                      ? 'Générez des scénarios YAML conformes au validateur ou des questions d’examen bilingues EN/FR via Gemini.'
                      : 'Generate validator-checked NetMentor YAML topologies or bilingual EN/FR exam items via Gemini.'}
                  </p>
                </div>

                <div className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setAiAuthorMode('yaml_lab')}
                    className={`px-3 py-1 rounded-lg font-bold transition ${
                      aiAuthorMode === 'yaml_lab'
                        ? 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t('author.yamlMode')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiAuthorMode('quiz_questions')}
                    className={`px-3 py-1 rounded-lg font-bold transition ${
                      aiAuthorMode === 'quiz_questions'
                        ? 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t('author.quizMode')}
                  </button>
                </div>
              </div>

              <form onSubmit={(e) => void handleGenerateAiAuthor(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-6 space-y-1">
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase">
                    {language === 'fr' ? 'Sujet Technique / Panne' : 'Scenario Topic / Fault Prompt'}
                  </label>
                  <input
                    type="text"
                    required
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder={
                      aiAuthorMode === 'yaml_lab'
                        ? 'e.g. Native VLAN 99 mismatch + STP root election on 2 switches'
                        : 'e.g. ATX12V +12V rail tolerance & POST 0x55 DIMM triage'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-sans text-xs focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase">
                    {language === 'fr' ? 'Niveau' : 'Difficulty'}
                  </label>
                  <select
                    value={aiDifficulty}
                    onChange={(e) =>
                      setAiDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Hard')
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>

                {aiAuthorMode === 'quiz_questions' && (
                  <div className="md:col-span-1 space-y-1">
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase">
                      Qty
                    </label>
                    <select
                      value={aiCount}
                      onChange={(e) => setAiCount(Number(e.target.value))}
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums"
                    >
                      <option value={2}>2</option>
                      <option value={4}>4</option>
                      <option value={6}>6</option>
                    </select>
                  </div>
                )}

                <div className={aiAuthorMode === 'quiz_questions' ? 'md:col-span-3' : 'md:col-span-4'}>
                  <button
                    type="submit"
                    disabled={aiGenerating || !isOnline}
                    className="w-full px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-2 transition"
                  >
                    {aiGenerating ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{aiGenerating ? (language === 'fr' ? 'Génération...' : 'Generating...') : t('author.generate')}</span>
                  </button>
                </div>
              </form>

              {aiError && (
                <div className="p-3 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200 text-xs">
                  {aiError}
                </div>
              )}

              {aiResult && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-slate-700 dark:text-slate-200 font-sans text-xs">
                      <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400 mr-2">
                        {aiResult.offlineFallback ? 'LOCAL FALLBACK' : 'GEMINI 4 HYDROGEN'}
                      </span>
                      {language === 'fr' ? aiResult.summaryFr : aiResult.summaryEn}
                    </div>
                    {aiResult.mode === 'yaml_lab' && aiResult.yamlContent && (
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-bold ${
                            aiResult.yamlValidation?.valid
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          {aiResult.yamlValidation?.valid ? '✓ DSL Validated' : '⚠ Review Keys'}
                        </span>
                        <button
                          type="button"
                          onClick={handleLoadGeneratedYaml}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                        >
                          {t('author.loadEditor')}
                        </button>
                      </div>
                    )}
                    {aiResult.mode === 'quiz_questions' && aiResult.questions && (
                      <button
                        type="button"
                        onClick={() => void handleCopyQuizJson()}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1.5"
                      >
                        {copiedQuizJson ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedQuizJson ? 'Copied JSON' : 'Copy Bilingual JSON'}</span>
                      </button>
                    )}
                  </div>

                  {aiResult.mode === 'quiz_questions' && aiResult.questions && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {aiResult.questions.map((q, qIdx) => {
                        const qText = language === 'fr' ? q.questionFr || q.questionEn : q.questionEn;
                        const opts = language === 'fr' && q.optionsFr?.length ? q.optionsFr : q.optionsEn;
                        return (
                          <div
                            key={q.id || qIdx}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                          >
                            <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-bold uppercase">
                              {q.domain} · {q.difficulty}
                            </div>
                            <div className="text-slate-900 dark:text-white font-sans font-bold text-xs">
                              {qIdx + 1}. {qText}
                            </div>
                            <ul className="space-y-1 font-sans text-[11px]">
                              {opts.map((opt, oIdx) => (
                                <li
                                  key={oIdx}
                                  className={
                                    oIdx === q.correctIndex
                                      ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }
                                >
                                  {String.fromCharCode(65 + oIdx)}. {opt}
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Saved Authored Labs Bar */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300 font-bold uppercase text-[11px]">
                  Firestore Authored Lab Library ({authoredLabs.length})
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedTrack}
                    onChange={(e) =>
                      setSelectedTrack(e.target.value as 'networking' | 'maintenance' | 'dual')
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200"
                  >
                    <option value="networking">Track: Networking</option>
                    <option value="maintenance">Track: Maintenance</option>
                    <option value="dual">Track: Dual</option>
                  </select>
                  <span
                    className={`text-xs px-2.5 py-1.5 rounded-lg border ${
                      yamlValid
                        ? 'bg-emerald-950 text-emerald-400 border-emerald-500/30'
                        : 'bg-rose-950 text-rose-400 border-rose-500/30'
                    }`}
                  >
                    {yamlValid ? '✓ DSL Valid' : '⚠ Missing lab_id/topology/rubrics'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSave('draft')}
                    disabled={!yamlValid || saving}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-white font-bold disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSave('published')}
                    disabled={!yamlValid || saving}
                    className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saveSuccess ? 'Published!' : 'Publish Lab'}</span>
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="h-10 rounded-xl bg-slate-950 border border-slate-800 animate-pulse" />
              ) : authoredLabs.length === 0 ? (
                <div className="text-slate-500 text-[11px]">
                  No saved labs yet in Firestore. Edit the YAML spec below and click Save Draft or Publish Lab.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {authoredLabs.map((lab) => {
                    const isSelected = selectedLabId === lab.id;
                    return (
                      <div
                        key={lab.id}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                          isSelected
                            ? 'bg-cyan-950/60 border-cyan-500/60 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectLab(lab)}
                          className="text-left hover:text-white"
                        >
                          <span className="font-bold">{lab.id}</span>
                          <span className="ml-2 text-[10px] text-slate-400 uppercase">
                            [{lab.status || 'draft'}]
                          </span>
                        </button>
                        {(lab.authorUid === user?.id ||
                          user?.role === 'admin' ||
                          user?.role === 'system_admin') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteLab(lab)}
                            title="Delete authored lab"
                            className="text-slate-500 hover:text-rose-400 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2-Column Studio */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Left Column: YAML Code Editor */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between text-slate-400">
                  <div className="flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-cyan-400" />
                    <span className="text-white font-bold">topology_spec.yaml</span>
                  </div>
                  <span className="text-[10px] text-slate-500">YAML DSL v2.4</span>
                </div>

                <textarea
                  value={yamlContent}
                  onChange={(e) => handleYamlChange(e.target.value)}
                  rows={24}
                  className="w-full bg-slate-950 text-slate-200 p-4 font-mono text-xs leading-relaxed focus:outline-none resize-none selection:bg-cyan-900 selection:text-white"
                  spellCheck={false}
                />
              </div>

              {/* Right Column: Dynamic Topology Preview & Fault Card */}
              <div className="space-y-6">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-400" />
                      <span className="font-bold text-white text-sm">
                        Topology Spec Preview
                      </span>
                    </div>
                    <span className="text-[10px] text-cyan-400">{parsedPreview.targetCert}</span>
                  </div>

                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-4">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Lab ID:</span>
                      <span className="text-white font-bold">{parsedPreview.labId}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-4 py-4">
                      {parsedPreview.hostnames.map((host, idx) => (
                        <React.Fragment key={host}>
                          <div className="p-4 rounded-xl bg-slate-900 border border-cyan-500/40 text-center space-y-1">
                            <div className="w-10 h-10 rounded-lg bg-cyan-950 text-cyan-400 flex items-center justify-center mx-auto font-bold">
                              N{idx + 1}
                            </div>
                            <div className="text-white font-bold text-xs">{host}</div>
                          </div>
                          {idx < parsedPreview.hostnames.length - 1 && (
                            <div className="h-0.5 w-12 bg-amber-400/70" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-amber-950/30 border border-amber-500/40 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-amber-400 font-bold text-xs">
                    <Flame className="w-4 h-4" />
                    <span>
                      Fault Profile: {parsedPreview.faultType}
                    </span>
                  </div>
                  <p className="text-slate-300 font-sans text-xs leading-relaxed">
                    Parsed topology fault injection will execute deterministically when learners launch{' '}
                    <span className="font-mono text-white">{parsedPreview.labId}</span> in the interactive CLI or hardware sandbox.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
