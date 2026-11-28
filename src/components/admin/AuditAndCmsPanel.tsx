import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileCode2,
  Lock,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { UserProfile } from '../../types/auth';
import { AuditLogRecord, LandingCmsConfig } from '../../types/governance';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  adminGovernanceService,
  downloadTextFile,
  exportRowsToCsv,
} from '../../services/adminGovernanceService';

interface Props {
  currentUser: UserProfile | null;
  auditLogs: AuditLogRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const AuditAndCmsPanel: React.FC<Props> = ({
  currentUser,
  auditLogs,
  onRefresh,
  onNotify,
}) => {
  const { cms, applyCmsUpdate } = usePlatformConfig();
  const { language, t } = useLanguage();
  const [cmsDraft, setCmsDraft] = useState<LandingCmsConfig>(cms);
  const [busy, setBusy] = useState(false);

  // Audit filter state
  const [auditSearch, setAuditSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AuditLogRecord['status']>('all');

  useEffect(() => {
    setCmsDraft(cms);
  }, [cms]);

  const isSysAdmin = currentUser?.role === 'system_admin';

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        (l.reason || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, statusFilter]);

  const handlePublishCms = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await adminGovernanceService.saveCms(currentUser, cmsDraft);
      applyCmsUpdate(saved);
      onNotify('Bilingual public landing CMS content published live.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to publish CMS', true);
    } finally {
      setBusy(false);
    }
  };

  const addFaqItem = () => {
    setCmsDraft((prev) => ({
      ...prev,
      faqs: [
        ...prev.faqs,
        {
          id: `faq-${Date.now().toString(36)}`,
          questionEn: 'New FAQ Question',
          questionFr: 'Nouvelle Question FAQ',
          answerEn: 'Detailed answer in English.',
          answerFr: 'Réponse détaillée en français.',
        },
      ],
    }));
  };

  const addTestimonial = () => {
    setCmsDraft((prev) => ({
      ...prev,
      testimonials: [
        ...prev.testimonials,
        {
          id: `t-${Date.now().toString(36)}`,
          name: 'Alumni Engineer',
          roleEn: 'Network Specialist',
          roleFr: 'Spécialiste Réseau',
          company: 'Tech Corp',
          quoteEn: 'Hands-on labs built real confidence.',
          quoteFr: 'Les laboratoires pratiques m’ont donné une vraie maîtrise.',
          impactMetricEn: 'Certified in 8 weeks',
          impactMetricFr: 'Certifié en 8 semaines',
        },
      ],
    }));
  };

  return (
    <div className="space-y-6">
      {/* 1. Immutable Append-Only Audit Ledger */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-500" />
              <span>
                {language === 'fr'
                  ? `Registre d'Audit Sécurité & Gouvernance (${filteredLogs.length})`
                  : `Immutable Security & Governance Audit Ledger (${filteredLogs.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">{t('sysadmin.immutableNote')}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                exportRowsToCsv(
                  'netmentor-audit-ledger.csv',
                  filteredLogs as unknown as Array<Record<string, unknown>>
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              onClick={() =>
                downloadTextFile('netmentor-audit-ledger.json', JSON.stringify(filteredLogs, null, 2))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder={
                language === 'fr'
                  ? "Filtrer le journal d'audit par acteur, action, cible ou motif..."
                  : 'Filter audit trail by actor, action, target, or reason...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AuditLogRecord['status'])}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
          >
            <option value="all">{language === 'fr' ? 'Résultat : Tous' : 'Outcome: All'}</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="WARN">WARN</option>
            <option value="DENIED">DENIED</option>
            <option value="FAIL">FAIL</option>
          </select>
        </div>

        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left text-xs font-mono">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 sticky top-0 bg-white dark:bg-slate-900">
              <tr>
                <th className="py-2 pr-3">{language === 'fr' ? 'Horodatage' : 'Timestamp'}</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Acteur' : 'Actor'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Cible & Motif' : 'Target & Reason'}</th>
                <th className="py-2 pr-3">{language === 'fr' ? 'Statut' : 'Status'}</th>
                <th className="py-2">{language === 'fr' ? 'Signature HMAC' : 'HMAC Signature'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    {language === 'fr'
                      ? "Aucun événement d'audit correspondant."
                      : 'No matching audit events recorded.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-3 tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 font-bold text-slate-900 dark:text-white">{log.action}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{log.actor}</td>
                    <td className="py-2 pr-3 font-sans">
                      <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {log.target}
                      </div>
                      {log.reason && <div className="text-slate-500">{log.reason}</div>}
                    </td>
                    <td className="py-2 pr-3 font-bold">
                      <span
                        className={
                          log.status === 'SUCCESS'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : log.status === 'WARN'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 text-[11px] text-slate-500">{log.merkleHash.slice(0, 18)}...</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Bilingual Public Landing CMS CRUD */}
      <form
        onSubmit={handlePublishCms}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-cyan-500" />
              <span>
                {language === 'fr'
                  ? 'CMS Bilingue Page Publique (site_config/landing)'
                  : 'Bilingual Public Landing CMS (site_config/landing)'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-mono">
              {language === 'fr'
                ? 'Les modifications se propagent en direct sur le Hero, le Programme, les Témoignages et les FAQ (EN & FR).'
                : 'Edits propagate live to Hero, Featured Curriculum, Testimonials, and FAQs in EN & FR.'}
            </p>
          </div>
          {isSysAdmin && (
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-mono font-bold whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Publier CMS en Direct' : 'Publish Live CMS'}</span>
            </button>
          )}
        </div>

        {/* Hero Banner Fields */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr' ? 'Bannière Hero & Annonces' : 'Hero Banner & Announcements'}
            </h3>
            <label className="text-xs flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isSysAdmin}
                checked={cmsDraft.banner.enabled}
                onChange={(e) =>
                  setCmsDraft({
                    ...cmsDraft,
                    banner: { ...cmsDraft.banner, enabled: e.target.checked },
                  })
                }
              />
              <span>{language === 'fr' ? "Afficher le badge d'annonce" : 'Show Announcement Badge'}</span>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              disabled={!isSysAdmin}
              value={cmsDraft.banner.badgeEn}
              onChange={(e) =>
                setCmsDraft({ ...cmsDraft, banner: { ...cmsDraft.banner, badgeEn: e.target.value } })
              }
              placeholder="Badge (EN)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              disabled={!isSysAdmin}
              value={cmsDraft.banner.badgeFr}
              onChange={(e) =>
                setCmsDraft({ ...cmsDraft, banner: { ...cmsDraft.banner, badgeFr: e.target.value } })
              }
              placeholder="Badge (FR)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              disabled={!isSysAdmin}
              value={cmsDraft.banner.title1En}
              onChange={(e) =>
                setCmsDraft({ ...cmsDraft, banner: { ...cmsDraft.banner, title1En: e.target.value } })
              }
              placeholder="Hero Line 1 (EN)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              disabled={!isSysAdmin}
              value={cmsDraft.banner.title1Fr}
              onChange={(e) =>
                setCmsDraft({ ...cmsDraft, banner: { ...cmsDraft.banner, title1Fr: e.target.value } })
              }
              placeholder="Hero Line 1 (FR)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              disabled={!isSysAdmin}
              value={cmsDraft.banner.subtitleEn}
              onChange={(e) =>
                setCmsDraft({ ...cmsDraft, banner: { ...cmsDraft.banner, subtitleEn: e.target.value } })
              }
              placeholder="Subtitle (EN)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              disabled={!isSysAdmin}
              value={cmsDraft.banner.subtitleFr}
              onChange={(e) =>
                setCmsDraft({ ...cmsDraft, banner: { ...cmsDraft.banner, subtitleFr: e.target.value } })
              }
              placeholder="Subtitle (FR)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        {/* Testimonials Editor */}
        <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr'
                ? `Témoignages Mis en Avant (${cmsDraft.testimonials.length})`
                : `Featured Testimonials (${cmsDraft.testimonials.length})`}
            </h3>
            {isSysAdmin && (
              <button
                type="button"
                onClick={addTestimonial}
                className="inline-flex items-center gap-1 text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> {language === 'fr' ? 'Ajouter Témoignage' : 'Add Testimonial'}
              </button>
            )}
          </div>
          <div className="space-y-2">
            {cmsDraft.testimonials.map((item, idx) => (
              <div
                key={item.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2 text-xs"
              >
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={item.name}
                  onChange={(e) => {
                    const next = [...cmsDraft.testimonials];
                    next[idx] = { ...item, name: e.target.value };
                    setCmsDraft({ ...cmsDraft, testimonials: next });
                  }}
                  placeholder="Name"
                  className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={item.quoteEn}
                  onChange={(e) => {
                    const next = [...cmsDraft.testimonials];
                    next[idx] = { ...item, quoteEn: e.target.value };
                    setCmsDraft({ ...cmsDraft, testimonials: next });
                  }}
                  placeholder="Quote (EN)"
                  className="md:col-span-4 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={item.quoteFr}
                  onChange={(e) => {
                    const next = [...cmsDraft.testimonials];
                    next[idx] = { ...item, quoteFr: e.target.value };
                    setCmsDraft({ ...cmsDraft, testimonials: next });
                  }}
                  placeholder="Quote (FR)"
                  className="md:col-span-5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {isSysAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setCmsDraft({
                        ...cmsDraft,
                        testimonials: cmsDraft.testimonials.filter((_, i) => i !== idx),
                      })
                    }
                    className="md:col-span-1 text-rose-600 dark:text-rose-400 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* FAQ Editor */}
        <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold uppercase text-slate-500">
              {language === 'fr' ? `FAQ Publiques (${cmsDraft.faqs.length})` : `Public FAQs (${cmsDraft.faqs.length})`}
            </h3>
            {isSysAdmin && (
              <button
                type="button"
                onClick={addFaqItem}
                className="inline-flex items-center gap-1 text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> {language === 'fr' ? 'Ajouter FAQ' : 'Add FAQ'}
              </button>
            )}
          </div>
          <div className="space-y-2">
            {cmsDraft.faqs.map((faq, idx) => (
              <div
                key={faq.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2 text-xs"
              >
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={faq.questionEn}
                  onChange={(e) => {
                    const next = [...cmsDraft.faqs];
                    next[idx] = { ...faq, questionEn: e.target.value };
                    setCmsDraft({ ...cmsDraft, faqs: next });
                  }}
                  placeholder="Question (EN)"
                  className="md:col-span-3 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={faq.answerEn}
                  onChange={(e) => {
                    const next = [...cmsDraft.faqs];
                    next[idx] = { ...faq, answerEn: e.target.value };
                    setCmsDraft({ ...cmsDraft, faqs: next });
                  }}
                  placeholder="Answer (EN)"
                  className="md:col-span-4 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={faq.questionFr}
                  onChange={(e) => {
                    const next = [...cmsDraft.faqs];
                    next[idx] = { ...faq, questionFr: e.target.value };
                    setCmsDraft({ ...cmsDraft, faqs: next });
                  }}
                  placeholder="Question (FR)"
                  className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  disabled={!isSysAdmin}
                  value={faq.answerFr}
                  onChange={(e) => {
                    const next = [...cmsDraft.faqs];
                    next[idx] = { ...faq, answerFr: e.target.value };
                    setCmsDraft({ ...cmsDraft, faqs: next });
                  }}
                  placeholder="Answer (FR)"
                  className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {isSysAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setCmsDraft({
                        ...cmsDraft,
                        faqs: cmsDraft.faqs.filter((_, i) => i !== idx),
                      })
                    }
                    className="md:col-span-1 text-rose-600 dark:text-rose-400 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
};
