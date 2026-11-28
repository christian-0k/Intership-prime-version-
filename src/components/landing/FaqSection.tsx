import React, { useState } from 'react';
import { FAQ_ITEMS } from '../../data/platformData';
import { useLanguage } from '../../context/LanguageContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { ChevronDown } from 'lucide-react';

export const FaqSection: React.FC = () => {
  const { language: lang } = useLanguage();
  const { cms } = usePlatformConfig();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const items =
    cms.faqs && cms.faqs.length > 0
      ? cms.faqs.map((faq) => ({
          id: faq.id,
          question: lang === 'fr' ? faq.questionFr || faq.questionEn : faq.questionEn,
          answer: lang === 'fr' ? faq.answerFr || faq.answerEn : faq.answerEn,
        }))
      : FAQ_ITEMS.map((item, idx) => ({ id: `faq-def-${idx}`, ...item }));

  const toggleAccordion = (idx: number) => {
    setOpenIndex(openIndex === idx ? null : idx);
  };

  return (
    <section className="py-16 md:py-24 bg-slate-50/50 dark:bg-slate-900/30 border-t border-slate-200 dark:border-slate-800 transition-colors">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="text-xs font-semibold tracking-wide uppercase text-cyan-600 dark:text-cyan-400 mb-2">
            Frequently Asked Questions
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white" style={{ textWrap: 'balance' }}>
            Everything You Need to Know About NetForge Labs
          </h2>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={item.id || idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition-colors"
              >
                <button
                  onClick={() => toggleAccordion(idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm sm:text-base text-slate-900 dark:text-white hover:text-cyan-600 dark:hover:text-cyan-400 transition-colors"
                >
                  <span>{item.question}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-cyan-500' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/80 pt-3">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
