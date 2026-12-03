import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  BookOpen,
  FlaskConical,
  Award,
  Search,
  CheckCircle2,
  Clock,
  Layers,
  Code,
  Eye,
  Zap,
  Image,
  FileText,
  Keyboard,
  ChevronRight,
  RotateCcw,
  Globe,
  Scan,
  Compass,
  Heart,
  ClipboardList,
  FileCode,
  Brain,
  Briefcase,
  FileSearch,
  FileEdit,
  Users,
  Sliders,
  Columns,
  Scale,
  Server
} from 'lucide-react';
import { soundManager } from '../../utils/sound';
import { getLessonVisualForModule } from '../../utils/lessonVisuals';
import { recordAcademyMilestone } from '../../utils/learnerProfile';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { ACADEMY_TRACKS, LEARNING_MODULES } from '../../data/learningModulesData';
import ModuleDetailModal from './ModuleDetailModal';
import ThemeMascotBanner from '../ThemeMascotBanner';

const STORAGE_KEY = 'a11yarcade_academy_completed';

const INTERACTIVE_FILTERS = [
  { id: 'all', label: 'All Interactives', icon: FlaskConical },
  { id: 'simulator', label: 'Visual Simulators', icon: Eye },
  { id: 'code', label: 'Code & Markup Fixers', icon: Code },
  { id: 'decision', label: 'Decision Trees & Sorters', icon: Layers },
  { id: 'pdf', label: 'PDF & Document Structure', icon: FileText }
];

export default function LearningModulesAcademy({ onPracticeSection }) {
  const [selectedTrack, setSelectedTrack] = useState('all'); // 'all' | 'cpacc' | 'was' | 'ads'
  const [interactiveFilter, setInteractiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeModule, setActiveModule] = useState(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const resetModalRef = useRef(null);
  useFocusTrap(showResetConfirm, resetModalRef, () => setShowResetConfirm(false));
  const [completedModules, setCompletedModules] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(completedModules));
    } catch (e) {
      console.warn('Failed to save academy progress to localStorage', e);
    }
  }, [completedModules]);

  const handleCompleteModule = (moduleId) => {
    if (!completedModules.includes(moduleId)) {
      setCompletedModules(prev => [...prev, moduleId]);
      recordAcademyMilestone(moduleId, 50);
    }
  };

  const handleResetProgress = () => {
    soundManager.playClick();
    setShowResetConfirm(true);
  };

  const confirmResetProgress = () => {
    soundManager.playClick();
    setCompletedModules([]);
    setShowResetConfirm(false);
  };

  const filteredModules = useMemo(() => {
    return LEARNING_MODULES.filter(mod => {
      // Track match
      if (selectedTrack !== 'all' && mod.cert.toLowerCase() !== selectedTrack.toLowerCase()) {
        return false;
      }

      // Interactive type match
      if (interactiveFilter === 'simulator') {
        if (!['vision-contrast-simulator', 'keyboard-navigation-sandbox', 'assistive-tech-simulator', 'built-environment-blueprint-lab', 'adaptive-strategies-lab', 'screen-reader-speech-testing-lab', 'platform-at-compatibility-lab', 'document-screen-reader-testing-lab'].includes(mod.interactiveType)) {
          return false;
        }
      } else if (interactiveFilter === 'code') {
        if (!['semantic-html-fixer', 'aria-live-lab', 'wcag22-new-criteria-lab', 'accessible-tabs-combobox-lab', 'spa-routing-lab', 'act-rules-linter-lab', 'cross-browser-compatibility-lab', 'a11y-qa-regression-matrix-lab', 'deep-web-audit-tooling-lab', 'code-remediation-architect-lab', 'automated-pipeline-ingestion-lab', 'complex-document-escalation-lab'].includes(mod.interactiveType)) {
          return false;
        }
      } else if (interactiveFilter === 'decision') {
        if (!['model-classifier', 'alt-text-decision-tree', 'universal-design-sorter', 'issue-severity-triage-lab', 'a11y-maturity-model-auditor', 'disability-etiquette-lab', 'wcag-em-audit-planner-lab', 'udl-course-designer-lab', 'vpat-procurement-auditor-lab', 'global-legal-compass-lab', 'uncrpd-treaty-explorer-lab', 'demographics-census-lab', 'accommodations-vs-universal-design-lab', 'wcag-pour-principles-lab', 'ict-standards-procurement-lab', 'accessibility-supported-baseline-lab', 'end-user-impact-scenarios-lab', 'a11y-training-curriculum-lab', 'training-resource-learning-path-lab', 'document-policy-governance-lab', 'document-regulations-procurement-lab', 'a11y-laws-regulations-lab', 'business-case-curb-cut-lab'].includes(mod.interactiveType)) {
          return false;
        }
      } else if (interactiveFilter === 'pdf') {
        if (!['pdf-tag-tree-fixer', 'plain-language-links-fixer', 'ocr-document-remediator', 'authoring-format-remediator', 'automated-testing-limitations-lab', 'acrobat-tags-table-editor-lab', 'manual-document-audit-protocol-lab', 'export-architecture-lab', 'document-screen-reader-testing-lab', 'authoring-reference-guide-lab', 'enterprise-remediation-workflow-lab', 'document-production-plan-lab', 'automated-pipeline-ingestion-lab', 'complex-document-escalation-lab', 'pac-automated-audit-lab'].includes(mod.interactiveType)) {
          return false;
        }
      }

      // Search match
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const text = `${mod.title} ${mod.summary} ${mod.sectionId} ${mod.domainLabel} ${mod.cert} ${(mod.keyConcepts || []).map(c => c.title).join(' ')}`.toLowerCase();
        if (!text.includes(q)) return false;
      }

      return true;
    });
  }, [selectedTrack, interactiveFilter, searchQuery]);

  const totalModules = LEARNING_MODULES.length;
  const completedCount = completedModules.length;
  const progressPercent = Math.round((completedCount / totalModules) * 100);

  const getLabIcon = (type) => {
    switch (type) {
      case 'model-classifier':
      case 'universal-design-sorter':
      case 'issue-severity-triage-lab':
      case 'a11y-maturity-model-auditor':
        return <Layers size={14} color="var(--arcade-purple)" />;
      case 'vision-contrast-simulator':
      case 'assistive-tech-simulator':
        return <Eye size={14} color="var(--arcade-cyan)" />;
      case 'semantic-html-fixer':
      case 'wcag22-new-criteria-lab':
      case 'accessible-tabs-combobox-lab':
        return <Code size={14} color="var(--arcade-green)" />;
      case 'aria-live-lab':
        return <Zap size={14} color="var(--arcade-gold)" />;
      case 'alt-text-decision-tree':
        return <Image size={14} color="var(--arcade-amber)" />;
      case 'pdf-tag-tree-fixer':
      case 'plain-language-links-fixer':
        return <FileText size={14} color="var(--arcade-amber)" />;
      case 'keyboard-navigation-sandbox':
        return <Keyboard size={14} color="var(--arcade-cyan)" />;
      case 'spa-routing-lab':
        return <Globe size={14} color="var(--arcade-cyan)" />;
      case 'ocr-document-remediator':
        return <Scan size={14} color="var(--arcade-amber)" />;
      case 'built-environment-blueprint-lab':
        return <Compass size={14} color="var(--arcade-green)" />;
      case 'disability-etiquette-lab':
        return <Heart size={14} color="var(--arcade-purple)" />;
      case 'wcag-em-audit-planner-lab':
        return <ClipboardList size={14} color="var(--arcade-green)" />;
      case 'authoring-format-remediator':
        return <FileCode size={14} color="var(--arcade-amber)" />;
      case 'udl-course-designer-lab':
        return <Brain size={14} color="var(--arcade-purple)" />;
      case 'vpat-procurement-auditor-lab':
        return <Briefcase size={14} color="var(--arcade-cyan)" />;
      case 'automated-testing-limitations-lab':
        return <FileSearch size={14} color="var(--arcade-amber)" />;
      case 'global-legal-compass-lab':
        return <Globe size={14} color="var(--arcade-cyan)" />;
      case 'act-rules-linter-lab':
        return <Code size={14} color="var(--arcade-green)" />;
      case 'acrobat-tags-table-editor-lab':
        return <FileEdit size={14} color="var(--arcade-amber)" />;
      case 'uncrpd-treaty-explorer-lab':
        return <Globe size={14} color="var(--arcade-cyan)" />;
      case 'cross-browser-compatibility-lab':
        return <Layers size={14} color="var(--arcade-purple)" />;
      case 'manual-document-audit-protocol-lab':
        return <FileSearch size={14} color="var(--arcade-amber)" />;
      case 'demographics-census-lab':
        return <Users size={14} color="var(--arcade-cyan)" />;
      case 'adaptive-strategies-lab':
        return <Sliders size={14} color="var(--arcade-green)" />;
      case 'export-architecture-lab':
        return <Columns size={14} color="var(--arcade-amber)" />;
      case 'accommodations-vs-universal-design-lab':
        return <Scale size={14} color="var(--arcade-cyan)" />;
      case 'wcag-pour-principles-lab':
        return <Compass size={14} color="var(--arcade-green)" />;
      case 'ict-standards-procurement-lab':
      case 'document-regulations-procurement-lab':
        return <Server size={14} color="var(--arcade-cyan)" />;
      case 'a11y-laws-regulations-lab':
      case 'document-policy-governance-lab':
        return <Scale size={14} color="var(--arcade-cyan)" />;
      case 'business-case-curb-cut-lab':
      case 'enterprise-remediation-workflow-lab':
      case 'document-production-plan-lab':
        return <Briefcase size={14} color="var(--arcade-purple)" />;
      case 'pac-automated-audit-lab':
      case 'automated-pipeline-ingestion-lab':
      case 'deep-web-audit-tooling-lab':
        return <FileSearch size={14} color="var(--arcade-amber)" />;
      case 'accessibility-supported-baseline-lab':
      case 'a11y-qa-regression-matrix-lab':
      case 'code-remediation-architect-lab':
        return <Code size={14} color="var(--arcade-green)" />;
      case 'screen-reader-speech-testing-lab':
      case 'document-screen-reader-testing-lab':
      case 'platform-at-compatibility-lab':
        return <Eye size={14} color="var(--arcade-cyan)" />;
      case 'end-user-impact-scenarios-lab':
      case 'a11y-training-curriculum-lab':
      case 'training-resource-learning-path-lab':
        return <Users size={14} color="var(--arcade-purple)" />;
      case 'authoring-reference-guide-lab':
      case 'complex-document-escalation-lab':
        return <FileText size={14} color="var(--arcade-amber)" />;
      default:
        return <FlaskConical size={14} color="var(--arcade-cyan)" />;
    }
  };

  const getLabLabel = (type) => {
    switch (type) {
      case 'model-classifier':
        return 'Disability Models Classifier';
      case 'vision-contrast-simulator':
        return 'Vision & Contrast Lab';
      case 'semantic-html-fixer':
        return 'Semantic HTML DOM Fixer';
      case 'aria-live-lab':
        return 'ARIA Live Region Lab';
      case 'alt-text-decision-tree':
        return 'Alt-Text Decision Tree';
      case 'pdf-tag-tree-fixer':
        return 'PDF Tag Tree Remediator';
      case 'universal-design-sorter':
        return 'Universal Design Sorter';
      case 'keyboard-navigation-sandbox':
        return 'Keyboard Focus Sandbox';
      case 'wcag22-new-criteria-lab':
        return 'WCAG 2.2 New Criteria Lab';
      case 'assistive-tech-simulator':
        return 'Assistive Technology Simulator';
      case 'plain-language-links-fixer':
        return 'Plain Language & Links Lab';
      case 'accessible-tabs-combobox-lab':
        return 'W3C APG Accessible Tabs Lab';
      case 'issue-severity-triage-lab':
        return 'Defect Severity Triage Lab';
      case 'a11y-maturity-model-auditor':
        return 'Enterprise Maturity Auditor';
      case 'spa-routing-lab':
        return 'SPA Focus & Routing Lab';
      case 'ocr-document-remediator':
        return 'PDF OCR & Glyph Remediator';
      case 'built-environment-blueprint-lab':
        return 'Built Environment Blueprint Lab';
      case 'disability-etiquette-lab':
        return 'Disability Etiquette Simulator';
      case 'wcag-em-audit-planner-lab':
        return 'WCAG-EM Audit Planner Lab';
      case 'authoring-format-remediator':
        return 'Source Format Remediator';
      case 'udl-course-designer-lab':
        return 'UDL Course Designer Lab';
      case 'vpat-procurement-auditor-lab':
        return 'VPAT & Procurement Auditor';
      case 'automated-testing-limitations-lab':
        return 'Testing Limitations Lab';
      case 'global-legal-compass-lab':
        return 'Global Legal Compass Lab';
      case 'act-rules-linter-lab':
        return 'W3C ACT Rules Linter Lab';
      case 'acrobat-tags-table-editor-lab':
        return 'Acrobat Tags & Table Editor';
      case 'uncrpd-treaty-explorer-lab':
        return 'UN CRPD & Treaties Explorer';
      case 'cross-browser-compatibility-lab':
        return 'Cross-Browser A11y Matrix';
      case 'manual-document-audit-protocol-lab':
        return 'Manual PDF Audit Protocol';
      case 'demographics-census-lab':
        return 'Demographics & Aging Simulator';
      case 'adaptive-strategies-lab':
        return 'Adaptive Strategies & Input Lab';
      case 'export-architecture-lab':
        return 'InDesign & Word Architecture Lab';
      case 'accommodations-vs-universal-design-lab':
        return 'Accommodations vs Universal Design';
      case 'wcag-pour-principles-lab':
        return 'WCAG POUR Principles Lab';
      case 'ict-standards-procurement-lab':
        return 'ICT Standards & Procurement';
      case 'accessibility-supported-baseline-lab':
        return 'Accessibility-Supported Baseline Lab';
      case 'screen-reader-speech-testing-lab':
        return 'Screen Reader Rotor Simulator';
      case 'a11y-qa-regression-matrix-lab':
        return 'A11y QA Pipeline Matrix';
      case 'platform-at-compatibility-lab':
        return 'Alternative AT Hardware Lab';
      case 'end-user-impact-scenarios-lab':
        return 'Ethical User Testing Protocol Lab';
      case 'deep-web-audit-tooling-lab':
        return 'DevTools A11y Tree Inspector';
      case 'code-remediation-architect-lab':
        return 'Enterprise Code Remediation Architect';
      case 'document-screen-reader-testing-lab':
        return 'PDF Screen Reader Virtual Buffer Lab';
      case 'authoring-reference-guide-lab':
        return 'Authoring Style Guide Builder';
      case 'a11y-training-curriculum-lab':
        return 'Training Curriculum Architect';
      case 'training-resource-learning-path-lab':
        return 'A11y Resource Hub & Champions Lab';
      case 'enterprise-remediation-workflow-lab':
        return 'Enterprise Remediation Workflow Lab';
      case 'document-production-plan-lab':
        return 'Document Production Capacity Planner';
      case 'automated-pipeline-ingestion-lab':
        return 'Automated Document Pipeline Auditor';
      case 'complex-document-escalation-lab':
        return 'Complex Formats & MathML Lab';
      case 'document-policy-governance-lab':
        return 'Document Policy Governance Lab';
      case 'document-regulations-procurement-lab':
        return 'Document Software Procurement Lab';
      case 'a11y-laws-regulations-lab':
        return 'Accessibility Laws & Regulations Lab';
      case 'business-case-curb-cut-lab':
        return 'Curb-Cut Effect & Business Case Lab';
      case 'pac-automated-audit-lab':
        return 'PAC 2024 PDF/UA Automated Audit Lab';
      default:
        return 'Interactive Lab';
    }
  };

  const handleCloseModal = useCallback(() => {
    setActiveModule(null);
  }, []);

  return (
    <div style={{ maxWidth: '1380px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '6rem' }}>
      {/* Marquee Header Banner */}
      <section aria-labelledby="academy-marquee-title" className="marquee-hero-card">
        <div aria-hidden="true" style={{ position: 'absolute', top: '-3rem', right: '-3rem', width: '12rem', height: '12rem', background: 'rgba(192, 132, 252, 0.12)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />
        <div aria-hidden="true" style={{ position: 'absolute', bottom: '-3rem', left: '-3rem', width: '12rem', height: '12rem', background: 'rgba(56, 189, 248, 0.12)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #c084fc', color: '#e9d5ff', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(192, 132, 252, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span>🌟</span>
              <span>IAAP BODY OF KNOWLEDGE CURRICULUM</span>
            </span>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #38bdf8', color: '#7dd3fc', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(56, 189, 248, 0.1)' }}>
              CPACC · WAS · ADS
            </span>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #10b981', color: '#6ee7b7', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span>🔬</span>
              <span>HANDS-ON INTERACTIVE LABS</span>
            </span>
          </div>

          <h1 id="academy-marquee-title" style={{ fontSize: '2.25rem', fontWeight: 900, letterSpacing: '-0.02em', margin: 0, textTransform: 'uppercase' }}>
            Digital Accessibility <span style={{ color: 'var(--arcade-cyan)' }}>Learning Modules</span>
          </h1>
          <p style={{ marginTop: '0.75rem', fontSize: '1rem', lineHeight: 1.6, color: 'var(--text-secondary)', maxWidth: '840px' }}>
            Master the official IAAP Bodies of Knowledge through deep conceptual lessons, visual simulators, live code and tag tree fixers, decision trees, and knowledge-check assessments.
          </p>

          <div style={{ marginTop: '1.25rem' }}>
            <ThemeMascotBanner
              pose="academy"
              isLcp={true}
              contextBadge="[55 INTERACTIVE MODULES]"
              customMessage="Welcome to the Learning Modules Academy! Pick any CPACC, WAS, or ADS module below to explore interactive labs and test your mastery with me!"
            />
          </div>

          {/* Overall Academy Progress Bar */}
          <div style={{ marginTop: '1.5rem', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', maxWidth: '640px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Award size={18} color="var(--arcade-gold)" />
                <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Academy Curriculum Mastery
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--arcade-green)' }}>
                  {completedCount} of {totalModules} Modules ({progressPercent}%)
                </span>
                {completedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetProgress}
                    aria-label="Reset Academy Progress"
                    title="Reset Academy Progress"
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.2rem', display: 'flex', alignItems: 'center' }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.06)', borderRadius: '4px', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${progressPercent}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #38bdf8 0%, #10b981 100%)',
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Certification Tracks Filter Tabs */}
      <section aria-labelledby="tracks-filter-title">
        <h2 id="tracks-filter-title" className="sr-only">Certification Track Filters</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          {ACADEMY_TRACKS.map(track => {
            const isSelected = selectedTrack === track.id;
            return (
              <button
                key={track.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  soundManager.playClick();
                  setSelectedTrack(track.id);
                }}
                style={{
                  background: isSelected ? track.bg : 'var(--bg-surface)',
                  border: isSelected ? `2px solid ${track.color}` : '1px solid var(--border-color)',
                  borderRadius: '8px',
                  padding: '1.25rem',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: track.color }}>
                    {track.badge}
                  </span>
                  {isSelected && (
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: track.color }} aria-hidden="true" />
                  )}
                </div>
                <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>
                  {track.name}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {track.desc}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search and Interactive Filter Bar */}
      <section style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '1rem 1.25rem' }}>
        {/* Search Input */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.4rem 0.75rem', minWidth: '280px', flex: 1 }}>
          <label htmlFor="academy-module-search" className="visually-hidden">
            Search concepts, sections, and modules
          </label>
          <Search size={16} color="var(--text-muted)" aria-hidden="true" />
          <input
            id="academy-module-search"
            name="academyModuleSearch"
            type="search"
            aria-label="Search concepts, sections, and modules"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search concepts, sections (e.g. 'Social Model', 'WCAG', 'PDF/UA')..."
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              fontSize: '0.85rem',
              width: '100%'
            }}
          />
        </div>

        {/* Interactive Lab Type Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', marginRight: '0.25rem' }}>
            LAB TYPE:
          </span>
          {INTERACTIVE_FILTERS.map(filter => {
            const isFilterActive = interactiveFilter === filter.id;
            const Icon = filter.icon;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={isFilterActive}
                onClick={() => {
                  soundManager.playClick();
                  setInteractiveFilter(filter.id);
                }}
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: '4px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: isFilterActive ? '1px solid var(--arcade-cyan)' : '1px solid var(--border-color)',
                  background: isFilterActive ? 'rgba(56, 189, 248, 0.2)' : 'var(--bg-surface-elevated)',
                  color: isFilterActive ? 'var(--arcade-cyan)' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <Icon size={12} aria-hidden="true" />
                <span>{filter.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Modules Grid */}
      <section aria-label="Available Teaching Modules">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
            <span>Curriculum Sections </span>
            <span role="status" aria-live="polite" aria-atomic="true">
              ({filteredModules.length} Modules Available)
            </span>
          </h2>
        </div>

        {filteredModules.length === 0 ? (
          <div style={{ background: 'var(--bg-surface)', border: '1px dashed var(--border-color)', borderRadius: '8px', padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            <p style={{ margin: 0, fontSize: '1rem' }}>No modules match your current filter and search query.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedTrack('all');
                setInteractiveFilter('all');
                setSearchQuery('');
              }}
              className="primary-btn"
              style={{ marginTop: '1rem', padding: '0.5rem 1rem', fontSize: '0.85rem' }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.25rem' }}>
            {filteredModules.map(mod => {
              const isCompleted = completedModules.includes(mod.id);
              const certColor = mod.cert === 'CPACC' ? '#38bdf8' : mod.cert === 'WAS' ? '#10b981' : '#f59e0b';

              return (
                <div
                  key={mod.id}
                  className="card"
                  style={{
                    background: 'var(--bg-surface)',
                    border: isCompleted ? '1px solid var(--arcade-green)' : '1px solid var(--border-color)',
                    borderRadius: '8px',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem',
                    position: 'relative',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                  }}
                >
                  {/* Card Visual Illustration Banner */}
                  <div
                    style={{
                      margin: '-1.25rem -1.25rem 0 -1.25rem',
                      height: '124px',
                      overflow: 'hidden',
                      borderBottom: '1px solid var(--border-color)',
                      borderTopLeftRadius: '7px',
                      borderTopRightRadius: '7px',
                      background: '#0b1326'
                    }}
                  >
                    <img
                      src={getLessonVisualForModule(mod).src}
                      alt=""
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>

                  {/* Card Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.15rem 0.5rem', borderRadius: '4px', background: `${certColor}20`, color: certColor, border: `1px solid ${certColor}` }}>
                        {mod.cert} · {mod.sectionId}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: '0.15rem 0.4rem' }}>
                        {mod.badge}
                      </span>
                    </div>

                    {isCompleted ? (
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--arcade-green)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <CheckCircle2 size={16} />
                        <span>Completed</span>
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <Clock size={12} />
                        <span>{mod.estimatedMinutes} min</span>
                      </span>
                    )}
                  </div>

                  {/* Title & Summary */}
                  <div>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                      {mod.title}
                    </h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.4rem', lineHeight: 1.5 }}>
                      {mod.summary}
                    </p>
                  </div>

                  {/* Interactive Lab Callout */}
                  <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: 'var(--bg-surface-elevated)', border: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: 'auto' }}>
                    {getLabIcon(mod.interactiveType)}
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                      Interactive: <strong style={{ color: 'var(--text-primary)' }}>{getLabLabel(mod.interactiveType)}</strong>
                    </span>
                  </div>

                  {/* Launch CTA Button */}
                  <button
                    type="button"
                    aria-label={`${isCompleted ? 'Review Module & Lab' : 'Start Learning Module'}: ${mod.title}`}
                    onClick={() => {
                      soundManager.playClick();
                      setActiveModule(mod);
                    }}
                    className="primary-btn"
                    style={{
                      padding: '0.65rem 1rem',
                      fontSize: '0.85rem',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      width: '100%',
                      marginTop: '0.25rem'
                    }}
                  >
                    <BookOpen size={16} aria-hidden="true" />
                    <span>{isCompleted ? 'Review Module & Lab' : 'Start Learning Module'}</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Module Modal Runner */}
      {activeModule && (
        <ModuleDetailModal
          module={activeModule}
          isCompleted={completedModules.includes(activeModule.id)}
          onClose={handleCloseModal}
          onComplete={handleCompleteModule}
          onPracticeSection={onPracticeSection}
        />
      )}

      {/* Accessible Focus-Trapped Reset Progress Confirmation Dialog */}
      {showResetConfirm && (
        <div
          role="presentation"
          onClick={(e) => { if (e.target === e.currentTarget) setShowResetConfirm(false); }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 10000
          }}
        >
          <div
            ref={resetModalRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="academy-reset-title"
            aria-describedby="academy-reset-desc"
            className="card"
            style={{ width: '100%', maxWidth: '460px', padding: '1.75rem', border: '2px solid var(--arcade-crimson)' }}
          >
            <h2 id="academy-reset-title" style={{ margin: '0 0 0.65rem 0', fontSize: '1.25rem', fontWeight: 900 }}>
              Reset Academy Module Progress?
            </h2>
            <p id="academy-reset-desc" style={{ margin: '0 0 1.5rem 0', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              This will clear your completed Academy module checkmarks on this browser so you can study them fresh.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => { soundManager.playClick(); setShowResetConfirm(false); }}
                style={{ minHeight: '44px', padding: '0.5rem 1.1rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={confirmResetProgress}
                style={{ minHeight: '44px', padding: '0.5rem 1.25rem', background: 'var(--arcade-crimson)', borderColor: 'var(--arcade-crimson)', color: '#ffffff' }}
              >
                Reset Progress
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
