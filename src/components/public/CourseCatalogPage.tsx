import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  BookOpen,
  Clock,
  Award,
  CheckCircle2,
  ArrowRight,
  Layers,
  SlidersHorizontal,
  Edit3,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useOffline } from '../../context/OfflineContext';
import { useVisitedPageCache } from '../../hooks/useVisitedPageCache';
import {
  CatalogCourseRecord,
  DEFAULT_BILINGUAL_CATALOG_COURSES,
  firestoreService,
} from '../../services/firestoreService';

export const CourseCatalogPage: React.FC = () => {
  const navigate = useNavigate();
  const { navigateTo, setSelectedCourseSlug, user } = useAuth();
  const { language, t } = useLanguage();
  const { isOnline } = useOffline();

  const [courses, setCourses] = useState<CatalogCourseRecord[]>(DEFAULT_BILINGUAL_CATALOG_COURSES);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<string>('All');
  const [selectedCert, setSelectedCert] = useState<string>('All');

  useEffect(() => {
    let active = true;
    const loadCatalog = async () => {
      if (!isOnline) return;
      setLoading(true);
      try {
        const remote = await firestoreService.listCatalogCourses(false);
        if (!active) return;
        if (remote.length > 0) {
          const merged = new Map<string, CatalogCourseRecord>();
          DEFAULT_BILINGUAL_CATALOG_COURSES.forEach((c) => merged.set(c.slug, c));
          remote.forEach((c) => merged.set(c.slug, c));
          setCourses(Array.from(merged.values()));
        }
      } catch {
        // Keep bundled bilingual defaults on offline/guest read failures
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadCatalog();
    return () => {
      active = false;
    };
  }, [isOnline]);

  const { cachedSnapshot } = useVisitedPageCache<{ courses: CatalogCourseRecord[] }>({
    routeKey: 'public-courses',
    path: '/courses',
    title: 'Public Course & Lab Catalog',
    data: { courses },
  });

  useEffect(() => {
    if (!isOnline && cachedSnapshot?.data?.courses?.length) {
      setCourses(cachedSnapshot.data.courses);
    }
  }, [cachedSnapshot, isOnline]);

  const availableCerts = useMemo(() => {
    const set = new Set<string>(['All']);
    courses.forEach((c) => {
      if (c.cert) set.add(c.cert);
    });
    return Array.from(set);
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((course) => {
      const title = (language === 'fr' ? course.titleFr || course.titleEn : course.titleEn).toLowerCase();
      const desc = (
        language === 'fr' ? course.descriptionFr || course.descriptionEn : course.descriptionEn
      ).toLowerCase();
      const matchesSearch =
        !q || title.includes(q) || desc.includes(q) || course.cert.toLowerCase().includes(q);
      const matchesDomain = selectedDomain === 'All' || course.domain === selectedDomain;
      const matchesCert = selectedCert === 'All' || course.cert === selectedCert;
      return matchesSearch && matchesDomain && matchesCert;
    });
  }, [courses, language, searchQuery, selectedCert, selectedDomain]);

  const canManageCatalog =
    user?.status === 'active' &&
    ['instructor', 'manager', 'admin', 'system_admin'].includes(user.role || '');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header Banner */}
        <div className="border-b border-slate-200 dark:border-slate-800 pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400 mb-2">
              {language === 'fr'
                ? 'Répertoire de Formations & Compétences Certifiées'
                : 'Certification-Aligned Syllabus Directory'}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
              {t('catalog.title')}
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-2 max-w-2xl">
              {t('catalog.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {canManageCatalog && (
              <button
                type="button"
                onClick={() => navigateTo('teach_courses')}
                className="px-4 py-2.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-mono font-bold text-cyan-700 dark:text-cyan-300 inline-flex items-center gap-1.5 transition"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t('catalog.manageCatalog')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo('verify_cert')}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 transition"
            >
              {t('nav.verify')} →
            </button>
            <button
              type="button"
              onClick={() => navigateTo('for_business')}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 text-xs font-mono font-bold hover:from-emerald-400 hover:to-cyan-400 transition"
            >
              {t('nav.business')}
            </button>
          </div>
        </div>

        {/* Filters and Search Bar */}
        <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  language === 'fr'
                    ? "Rechercher par sujet (ex. 'OSPF', 'VLAN', 'Alimentation ATX')..."
                    : "Search by topic, e.g., 'OSPF', 'Motherboard', 'VLAN'..."
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-500 transition font-mono"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
              <span className="text-xs font-mono text-slate-500 uppercase tracking-wider shrink-0 flex items-center gap-1">
                <SlidersHorizontal className="w-3.5 h-3.5" />{' '}
                {language === 'fr' ? 'Domaine:' : 'Domain:'}
              </span>
              {['All', 'Hardware', 'Operating Systems', 'Networking', 'Software'].map((domain) => (
                <button
                  key={domain}
                  type="button"
                  onClick={() => setSelectedDomain(domain)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono transition shrink-0 ${
                    selectedDomain === domain
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40 font-bold'
                      : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {domain === 'All' ? t('common.all') : domain}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-slate-200 dark:border-slate-800/60">
            <span className="text-xs font-mono text-slate-500 uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Award className="w-3.5 h-3.5" /> {language === 'fr' ? 'Objectif:' : 'Target Cert:'}
            </span>
            {availableCerts.map((cert) => (
              <button
                key={cert}
                type="button"
                onClick={() => setSelectedCert(cert)}
                className={`px-3 py-1 rounded-lg text-xs font-mono transition shrink-0 ${
                  selectedCert === cert
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-bold'
                    : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cert === 'All' ? t('common.all') : cert}
              </button>
            ))}
          </div>
        </div>

        {/* Courses Grid */}
        {loading && courses.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-80 rounded-2xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => {
              const title = language === 'fr' ? course.titleFr || course.titleEn : course.titleEn;
              const desc =
                language === 'fr'
                  ? course.descriptionFr || course.descriptionEn
                  : course.descriptionEn;
              const duration =
                language === 'fr'
                  ? course.durationFr || course.durationEn || '8 Semaines'
                  : course.durationEn || '8 Weeks';
              const objectives =
                language === 'fr' && course.objectivesFr?.length
                  ? course.objectivesFr
                  : course.objectivesEn || [];

              return (
                <div
                  key={course.id}
                  className="group bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between hover:border-cyan-500/40 transition-all"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="font-bold text-cyan-700 dark:text-cyan-400">
                        {course.cert}
                      </span>
                      <span className="text-slate-500">
                        {course.domain} · {course.level}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-cyan-600 dark:group-hover:text-cyan-300 transition-colors">
                        {title}
                      </h3>
                      <p className="text-slate-600 dark:text-slate-400 text-xs mt-2 line-clamp-3 leading-relaxed">
                        {desc}
                      </p>
                    </div>

                    {objectives.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">
                          {t('catalog.objectives')}:
                        </div>
                        {objectives.slice(0, 3).map((obj, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span className="line-clamp-1">{obj}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-6 mt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {duration}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        {course.labsCount ?? course.linkedLabIds?.length ?? 8}{' '}
                        {language === 'fr' ? 'Labos Sandbox' : 'Sandbox Labs'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseSlug(course.slug);
                          navigate(`/courses/${encodeURIComponent(course.slug)}`);
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-mono text-xs font-bold transition text-center"
                      >
                        {t('catalog.viewSyllabus')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseSlug(course.slug);
                          navigate(`/courses/${encodeURIComponent(course.slug)}`);
                        }}
                        className="py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold transition flex items-center justify-center gap-1"
                      >
                        <span>{language === 'fr' ? 'S’inscrire' : 'Enroll'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredCourses.length === 0 && (
          <div className="text-center py-16 bg-white dark:bg-slate-900/40 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <Layers className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-slate-900 dark:text-white font-bold">{t('catalog.empty')}</div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedDomain('All');
                setSelectedCert('All');
              }}
              className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono text-cyan-600 dark:text-cyan-400 hover:opacity-80"
            >
              {language === 'fr' ? 'Réinitialiser les filtres' : 'Reset Filters'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
