import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  BookOpen,
  Terminal,
  CreditCard,
  Lock,
  X,
  Play,
  Film,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import { getOfflineLabById, OFFLINE_LAB_PACK } from '../../../shared/offlineLabs';
import {
  AuthoredLabRecord,
  CatalogCourseRecord,
  DEFAULT_BILINGUAL_CATALOG_COURSES,
  StudioClipRecord,
  firestoreService,
} from '../../services/firestoreService';
import { auth } from '../../lib/firebase';

export const CourseDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const { navigateTo, selectedCourseSlug, user, setSelectedLabId } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline } = useOffline();

  const activeSlug = slug || selectedCourseSlug || DEFAULT_BILINGUAL_CATALOG_COURSES[0].slug;
  const fallbackCourse =
    DEFAULT_BILINGUAL_CATALOG_COURSES.find((c) => c.slug === activeSlug) ||
    DEFAULT_BILINGUAL_CATALOG_COURSES[0];

  const [course, setCourse] = useState<CatalogCourseRecord>(fallbackCourse);
  const [publishedLabs, setPublishedLabs] = useState<AuthoredLabRecord[]>([]);
  const [courseClips, setCourseClips] = useState<StudioClipRecord[]>([]);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      if (!isOnline) return;
      try {
        const fetched = await firestoreService.getCatalogCourseBySlug(activeSlug);
        const resolvedCourse = fetched || fallbackCourse;
        if (active && fetched) {
          setCourse(fetched);
        }
        const trackHint =
          resolvedCourse.domain === 'Networking'
            ? 'networking'
            : resolvedCourse.domain === 'Hardware'
            ? 'maintenance'
            : 'dual';
        const clips = await firestoreService.listPublishedStudioClips(resolvedCourse.slug, trackHint);
        if (active) setCourseClips(clips);

        if (auth.currentUser && !user?.isDemoPersona) {
          const authored = await firestoreService.listPublishedAuthoredLabs();
          if (active) setPublishedLabs(authored);
        }
      } catch {
        // Fallback already populated cleanly
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [activeSlug, fallbackCourse, isOnline, user?.isDemoPersona]);

  const { cachedSnapshot } = useVisitedPageCache<{ course: CatalogCourseRecord }>({
    routeKey: `public-course-${course.slug}`,
    path: `/courses/${course.slug}`,
    title: course.titleEn,
    data: { course },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data?.course) {
      setCourse(cachedSnapshot.data.course);
    }
  }, [cachedSnapshot, isOnline]);

  const title = language === 'fr' ? course.titleFr || course.titleEn : course.titleEn;
  const description =
    language === 'fr' ? course.descriptionFr || course.descriptionEn : course.descriptionEn;
  const duration =
    language === 'fr' ? course.durationFr || course.durationEn || '8 Semaines' : course.durationEn || '8 Weeks';
  const objectives =
    language === 'fr' && course.objectivesFr?.length
      ? course.objectivesFr
      : course.objectivesEn || [];

  const syllabusModules = useMemo(() => {
    if (course.syllabusModules && course.syllabusModules.length > 0) {
      return course.syllabusModules;
    }
    return DEFAULT_BILINGUAL_CATALOG_COURSES[0].syllabusModules || [];
  }, [course.syllabusModules]);

  const resolvedLinkedLabs = useMemo(() => {
    const ids = course.linkedLabIds && course.linkedLabIds.length > 0
      ? course.linkedLabIds
      : [OFFLINE_LAB_PACK[0].id];
    return ids.map((id) => {
      const core = getOfflineLabById(id);
      if (core) {
        return {
          id: core.id,
          code: core.code,
          title: core.title[language],
          kind: core.category === 'hardware' ? 'Hardware Bench' : 'Cisco IOS CLI',
        };
      }
      const authored = publishedLabs.find((a) => a.id === id);
      return {
        id,
        code: id,
        title: authored?.title || id,
        kind: t('labs.authoredBadge'),
      };
    });
  }, [course.linkedLabIds, language, publishedLabs, t]);

  const launchLab = (labId: string) => {
    setSelectedLabId(labId);
    if (user?.status === 'active') {
      navigate(`/labs/${encodeURIComponent(labId)}`);
    } else {
      navigateTo('labs', { labId });
    }
  };

  const handleEnroll = () => {
    if (!user) {
      navigateTo('signup');
    } else {
      setCheckoutModalOpen(true);
    }
  };

  const handleCompleteCheckout = () => {
    setPaymentSuccess(true);
    setTimeout(() => {
      setCheckoutModalOpen(false);
      setPaymentSuccess(false);
      navigateTo('learn');
    }, 1200);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">
        <button
          type="button"
          onClick={() => navigateTo('courses')}
          className="inline-flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('catalog.backCatalog')}</span>
        </button>

        {/* Hero Header */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-10">
          <div className="lg:col-span-2 space-y-6">
            <div className="text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider">
              {course.cert} · {course.domain} · {course.level}
            </div>

            <h1 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
              {title}
            </h1>

            <p className="text-slate-600 dark:text-slate-300 text-sm sm:text-base leading-relaxed">
              {description}
            </p>

            {objectives.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                {objectives.map((obj, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{obj}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
              <div>
                <span className="text-slate-500 block">
                  {language === 'fr' ? 'Durée' : 'Duration'}
                </span>
                <span className="text-slate-900 dark:text-white font-bold">{duration}</span>
              </div>
              <div>
                <span className="text-slate-500 block">
                  {language === 'fr' ? 'Labos Sandbox' : 'Virtual Labs'}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  {course.labsCount ?? resolvedLinkedLabs.length}{' '}
                  {language === 'fr' ? 'Interactifs' : 'Interactive'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">
                  {language === 'fr' ? 'Évaluation' : 'Rating'}
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-bold">
                  ★ {course.rating ?? 4.9} / 5.0
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">
                  {language === 'fr' ? 'Niveau' : 'Level'}
                </span>
                <span className="text-slate-900 dark:text-white font-bold">{course.level}</span>
              </div>
            </div>
          </div>

          {/* Tuition & Launch Card */}
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <span className="text-xs font-mono text-slate-500 uppercase tracking-wider block">
                {language === 'fr' ? 'Inscription & Accès Sandbox' : 'Tuition & Sandbox Access'}
              </span>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-3xl font-extrabold text-slate-900 dark:text-white">
                  {course.price || '$149 / mo'}
                </span>
              </div>
              <ul className="space-y-2 pt-2 text-xs text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>
                    {language === 'fr'
                      ? 'Consoles Cisco IOS-XE & bancs 3D illimités'
                      : 'Unlimited Cisco IOS-XE terminal & 3D bench access'}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>
                    {language === 'fr'
                      ? 'Tuteur IA socratique contextuel & mode hors-ligne'
                      : 'Context-aware Socratic AI tutor & offline pack support'}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>
                    {language === 'fr'
                      ? 'Certificat HMAC-SHA256 vérifiable publiquement'
                      : 'Server-signed HMAC-SHA256 certificate on graduation'}
                  </span>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleEnroll}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold font-mono text-sm hover:from-emerald-400 hover:to-cyan-400 transition"
              >
                {language === 'fr' ? 'S’inscrire au Parcours' : 'Enroll in Track Now'}
              </button>
              <button
                type="button"
                onClick={() => launchLab(resolvedLinkedLabs[0].id)}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-mono text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition flex items-center justify-center gap-2"
              >
                <Terminal className="w-3.5 h-3.5 text-cyan-500" />
                <span>{t('catalog.launchLab')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Linked Interactive Sandbox Labs */}
        <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Terminal className="w-5 h-5 text-emerald-500" />
            <span>{t('catalog.linkedLabs')}</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs">
            {resolvedLinkedLabs.map((lab) => (
              <button
                key={lab.id}
                type="button"
                onClick={() => launchLab(lab.id)}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 text-left flex flex-col justify-between gap-2 transition"
              >
                <div>
                  <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-bold uppercase">
                    {lab.code} · {lab.kind}
                  </div>
                  <div className="text-slate-900 dark:text-white font-bold mt-1 line-clamp-2 font-sans text-xs">
                    {lab.title}
                  </div>
                </div>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1 text-[11px]">
                  <Play className="w-3 h-3" />
                  <span>{t('catalog.launchLab')}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Visual Walkthrough Clips from Diagram Studio */}
        {courseClips.length > 0 && (
          <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Film className="w-5 h-5 text-cyan-500" />
                <span>{t('studio.clipsHeading')}</span>
              </h2>
              <button
                type="button"
                onClick={() => navigate('/studio')}
                className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <span>{t('studio.openInStudio')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
              {courseClips.map((clip) => (
                <div
                  key={clip.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="text-slate-900 dark:text-white font-bold font-sans text-sm">
                      {clip.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {clip.preset} · {clip.aspectRatio} · {clip.durationSeconds}s
                    </div>
                    {clip.prompt && (
                      <p className="text-xs font-sans text-slate-600 dark:text-slate-300 mt-2">
                        {clip.prompt}
                      </p>
                    )}
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('/studio')}
                      className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
                    >
                      <Play className="w-3 h-3" />
                      <span>{t('studio.openInStudio')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Detailed Syllabus Breakdown */}
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-cyan-500" />
              <span>{t('catalog.syllabus')}</span>
            </h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {syllabusModules.length} {language === 'fr' ? 'Modules' : 'Modules'}
            </span>
          </div>

          <div className="space-y-4">
            {syllabusModules.map((mod, idx) => {
              const modTitle = language === 'fr' ? mod.titleFr || mod.titleEn : mod.titleEn;
              const modDur = language === 'fr' ? mod.durationFr || mod.durationEn : mod.durationEn;
              const lessons =
                language === 'fr' && mod.lessonsFr?.length ? mod.lessonsFr : mod.lessonsEn;
              const labTitle = language === 'fr' ? mod.labTitleFr || mod.labTitleEn : mod.labTitleEn;

              return (
                <div
                  key={idx}
                  className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400">
                        {language === 'fr' ? `Module ${mod.number}` : `Module ${mod.number}`}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {modTitle}
                      </h3>
                    </div>
                    <span className="text-xs font-mono text-slate-500 flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {modDur}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      {lessons.map((lesson, lIdx) => (
                        <div key={lIdx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                          <span className="text-cyan-600 dark:text-cyan-500 font-mono text-[10px] mt-0.5 tabular-nums">
                            [{lIdx + 1}]
                          </span>
                          <span>{lesson}</span>
                        </div>
                      ))}
                    </div>

                    {labTitle && (
                      <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col justify-between">
                        <div>
                          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                            <Terminal className="w-3.5 h-3.5" />
                            <span>{language === 'fr' ? 'Évaluation Pratique' : 'Hands-On Rubric Lab'}</span>
                          </div>
                          <div className="text-xs text-slate-900 dark:text-white font-medium">
                            {labTitle}
                          </div>
                        </div>
                        {mod.labId && (
                          <button
                            type="button"
                            onClick={() => launchLab(mod.labId!)}
                            className="mt-3 text-left text-[11px] font-mono font-bold text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                          >
                            <Play className="w-3 h-3" />
                            <span>{t('catalog.launchLab')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Checkout Modal */}
      {checkoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 font-mono text-xs space-y-4 text-slate-100">
            <button
              type="button"
              onClick={() => setCheckoutModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
              <CreditCard className="w-4 h-4" />
              <span>{language === 'fr' ? 'Activation du Parcours' : 'Track Enrollment Activation'}</span>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
              <div className="text-slate-400">{language === 'fr' ? 'Parcours :' : 'Track:'}</div>
              <div className="text-white font-bold">{title}</div>
              <div className="text-cyan-400 font-bold text-sm pt-1">{course.price || '$149 / mo'}</div>
            </div>

            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <Lock className="w-3 h-3 text-emerald-400" />
              <span>
                {language === 'fr'
                  ? 'Provisionnement immédiat de vos laboratoires sandbox.'
                  : 'Instant sandbox workspace provisioning.'}
              </span>
            </div>

            {!isOnline && (
              <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-300 text-[11px]">
                {t('offline.bannerOffline')}
              </div>
            )}

            {paymentSuccess ? (
              <div className="p-3 rounded-lg bg-emerald-950 border border-emerald-500/40 text-emerald-400 text-center font-bold">
                {language === 'fr' ? '✓ Inscription confirmée !' : '✓ Enrollment Confirmed!'}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleCompleteCheckout}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:from-emerald-400 hover:to-cyan-400 transition"
              >
                {language === 'fr' ? 'Confirmer & Ouvrir les Cours' : 'Confirm & Launch Course Player'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
