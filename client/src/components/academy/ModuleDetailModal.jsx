import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { X, BookOpen, FlaskConical, Award, CheckCircle2, ChevronRight, ShieldCheck, Maximize2, Minimize2, ExternalLink, AlertTriangle } from 'lucide-react';
import { fireConfetti } from '../../utils/confetti';
import { soundManager } from '../../utils/sound';
import { getLessonVisualForModule } from '../../utils/lessonVisuals';
import bokStudyEnrichment from '../../data/academy/bokStudyEnrichment.json';
import QuestionMascotCompanion from '../QuestionMascotCompanion';

const DisabilityModelClassifier = lazy(() => import('./interactives/DisabilityModelClassifier'));
const VisionContrastSimulator = lazy(() => import('./interactives/VisionContrastSimulator'));
const SemanticHtmlFixer = lazy(() => import('./interactives/SemanticHtmlFixer'));
const AriaLiveLab = lazy(() => import('./interactives/AriaLiveLab'));
const AltTextDecisionTree = lazy(() => import('./interactives/AltTextDecisionTree'));
const PdfTagTreeFixer = lazy(() => import('./interactives/PdfTagTreeFixer'));
const UniversalDesignSorter = lazy(() => import('./interactives/UniversalDesignSorter'));
const KeyboardNavigationSandbox = lazy(() => import('./interactives/KeyboardNavigationSandbox'));
const Wcag22NewCriteriaLab = lazy(() => import('./interactives/Wcag22NewCriteriaLab'));
const AssistiveTechSimulator = lazy(() => import('./interactives/AssistiveTechSimulator'));
const PlainLanguageAndLinksFixer = lazy(() => import('./interactives/PlainLanguageAndLinksFixer'));
const AccessibleTabsComboboxLab = lazy(() => import('./interactives/AccessibleTabsComboboxLab'));
const IssueSeverityTriageLab = lazy(() => import('./interactives/IssueSeverityTriageLab'));
const A11yMaturityModelAuditor = lazy(() => import('./interactives/A11yMaturityModelAuditor'));
const SpaRoutingLab = lazy(() => import('./interactives/SpaRoutingLab'));
const OcrDocumentRemediator = lazy(() => import('./interactives/OcrDocumentRemediator'));
const BuiltEnvironmentBlueprintLab = lazy(() => import('./interactives/BuiltEnvironmentBlueprintLab'));
const DisabilityEtiquetteLab = lazy(() => import('./interactives/DisabilityEtiquetteLab'));
const WcagEmAuditPlannerLab = lazy(() => import('./interactives/WcagEmAuditPlannerLab'));
const AuthoringFormatRemediator = lazy(() => import('./interactives/AuthoringFormatRemediator'));
const UdlCourseDesignerLab = lazy(() => import('./interactives/UdlCourseDesignerLab'));
const VpatProcurementAuditorLab = lazy(() => import('./interactives/VpatProcurementAuditorLab'));
const AutomatedTestingLimitationsLab = lazy(() => import('./interactives/AutomatedTestingLimitationsLab'));
const GlobalLegalCompassLab = lazy(() => import('./interactives/GlobalLegalCompassLab'));
const ActRulesLinterLab = lazy(() => import('./interactives/ActRulesLinterLab'));
const AcrobatTagsTableEditorLab = lazy(() => import('./interactives/AcrobatTagsTableEditorLab'));
const UnCrpdTreatyExplorerLab = lazy(() => import('./interactives/UnCrpdTreatyExplorerLab'));
const CrossBrowserCompatibilityLab = lazy(() => import('./interactives/CrossBrowserCompatibilityLab'));
const ManualDocumentAuditProtocolLab = lazy(() => import('./interactives/ManualDocumentAuditProtocolLab'));
const DemographicsCensusLab = lazy(() => import('./interactives/DemographicsCensusLab'));
const AdaptiveStrategiesLab = lazy(() => import('./interactives/AdaptiveStrategiesLab'));
const ExportArchitectureLab = lazy(() => import('./interactives/ExportArchitectureLab'));
const AccommodationsVsUniversalDesignLab = lazy(() => import('./interactives/AccommodationsVsUniversalDesignLab'));
const WcagPourPrinciplesLab = lazy(() => import('./interactives/WcagPourPrinciplesLab'));
const IctStandardsProcurementLab = lazy(() => import('./interactives/IctStandardsProcurementLab'));
const A11yLawsRegulationsLab = lazy(() => import('./interactives/A11yLawsRegulationsLab'));
const BusinessCaseCurbCutLab = lazy(() => import('./interactives/BusinessCaseCurbCutLab'));
const PacAutomatedAuditLab = lazy(() => import('./interactives/PacAutomatedAuditLab'));
const AccessibilitySupportedBaselineLab = lazy(() => import('./interactives/AccessibilitySupportedBaselineLab'));
const ScreenReaderSpeechTestingLab = lazy(() => import('./interactives/ScreenReaderSpeechTestingLab'));
const A11yQaRegressionMatrixLab = lazy(() => import('./interactives/A11yQaRegressionMatrixLab'));
const PlatformAtCompatibilityLab = lazy(() => import('./interactives/PlatformAtCompatibilityLab'));
const EndUserImpactScenariosLab = lazy(() => import('./interactives/EndUserImpactScenariosLab'));
const DeepWebAuditToolingLab = lazy(() => import('./interactives/DeepWebAuditToolingLab'));
const CodeRemediationArchitectLab = lazy(() => import('./interactives/CodeRemediationArchitectLab'));
const DocumentScreenReaderTestingLab = lazy(() => import('./interactives/DocumentScreenReaderTestingLab'));
const AuthoringReferenceGuideLab = lazy(() => import('./interactives/AuthoringReferenceGuideLab'));
const A11yTrainingCurriculumLab = lazy(() => import('./interactives/A11yTrainingCurriculumLab'));
const TrainingResourceLearningPathLab = lazy(() => import('./interactives/TrainingResourceLearningPathLab'));
const EnterpriseRemediationWorkflowLab = lazy(() => import('./interactives/EnterpriseRemediationWorkflowLab'));
const DocumentProductionPlanLab = lazy(() => import('./interactives/DocumentProductionPlanLab'));
const AutomatedPipelineIngestionLab = lazy(() => import('./interactives/AutomatedPipelineIngestionLab'));
const ComplexDocumentEscalationLab = lazy(() => import('./interactives/ComplexDocumentEscalationLab'));
const DocumentPolicyGovernanceLab = lazy(() => import('./interactives/DocumentPolicyGovernanceLab'));
const DocumentRegulationsProcurementLab = lazy(() => import('./interactives/DocumentRegulationsProcurementLab'));

export default function ModuleDetailModal({ module, onClose, onComplete, isCompleted, onPracticeSection }) {
  const [activeTab, setActiveTab] = useState('STUDY'); // 'STUDY' | 'LAB' | 'QUIZ'
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizScore, setQuizScore] = useState(0);

  const modalRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previouslyFocusedElementRef = useRef(null);
  const tabRefs = useRef([]);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus trap management and Escape key dismissal
  useEffect(() => {
    previouslyFocusedElementRef.current = document.activeElement;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab') {
        if (!modalRef.current) return;
        const focusableElements = Array.from(
          modalRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter(el => {
          if (el.closest('[hidden]')) return false;
          return el.offsetParent !== null || el.offsetWidth > 0 || el.offsetHeight > 0;
        });

        if (focusableElements.length === 0) {
          e.preventDefault();
          return;
        }

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement || document.activeElement === modalRef.current) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocusedElementRef.current && typeof previouslyFocusedElementRef.current.focus === 'function') {
        previouslyFocusedElementRef.current.focus();
      }
    };
  }, []); // Run ONLY once on mount to prevent stealing focus on parent re-render

  if (!module) return null;
  const bokEnrichment = bokStudyEnrichment[module.sectionId] || null;

  const handleTabChange = (tab) => {
    soundManager.playClick();
    setActiveTab(tab);
  };

  const handleTabKeyDown = (e, index) => {
    let nextIdx = index;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextIdx = (index + 1) % 3;
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nextIdx = (index - 1 + 3) % 3;
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextIdx = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextIdx = 2;
    }
    if (nextIdx !== index) {
      const tabIds = ['STUDY', 'LAB', 'QUIZ'];
      handleTabChange(tabIds[nextIdx]);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const handleSelectQuizOption = (qId, optionId) => {
    if (quizSubmitted) return;
    soundManager.playClick();
    setQuizAnswers(prev => ({
      ...prev,
      [qId]: optionId
    }));
  };

  const handleGradeQuiz = () => {
    soundManager.playClick();
    let score = 0;
    (module.knowledgeCheck || []).forEach(q => {
      if (quizAnswers[q.id] === q.answer) {
        score++;
      }
    });
    setQuizScore(score);
    setQuizSubmitted(true);

    if (score === module.knowledgeCheck.length) {
      soundManager.playCorrect();
      fireConfetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
      onComplete(module.id);
    } else {
      soundManager.playIncorrect();
    }
  };

  const handleResetQuiz = () => {
    soundManager.playClick();
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizScore(0);
  };

  const handleQuizOptionKeyDown = (e, qId, options, currentOptIdx) => {
    if (quizSubmitted) return;
    let nextIdx = currentOptIdx;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      nextIdx = (currentOptIdx + 1) % options.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      nextIdx = (currentOptIdx - 1 + options.length) % options.length;
    }
    if (nextIdx !== currentOptIdx) {
      const nextOpt = options[nextIdx];
      handleSelectQuizOption(qId, nextOpt.id);
      const targetBtn = document.getElementById(`quiz-opt-${qId}-${nextOpt.id}`);
      targetBtn?.focus();
    }
  };

  const renderInteractive = () => {
    switch (module.interactiveType) {
      case 'model-classifier':
        return <DisabilityModelClassifier />;
      case 'vision-contrast-simulator':
        return (
          <VisionContrastSimulator
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => {
              soundManager.playClick();
              setIsFullscreen((v) => !v);
            }}
          />
        );
      case 'semantic-html-fixer':
        return <SemanticHtmlFixer />;
      case 'aria-live-lab':
        return <AriaLiveLab />;
      case 'alt-text-decision-tree':
        return <AltTextDecisionTree />;
      case 'pdf-tag-tree-fixer':
        return <PdfTagTreeFixer />;
      case 'universal-design-sorter':
        return <UniversalDesignSorter />;
      case 'keyboard-navigation-sandbox':
        return <KeyboardNavigationSandbox />;
      case 'wcag22-new-criteria-lab':
        return <Wcag22NewCriteriaLab />;
      case 'assistive-tech-simulator':
        return <AssistiveTechSimulator />;
      case 'plain-language-links-fixer':
        return <PlainLanguageAndLinksFixer />;
      case 'accessible-tabs-combobox-lab':
        return <AccessibleTabsComboboxLab />;
      case 'issue-severity-triage-lab':
        return <IssueSeverityTriageLab />;
      case 'a11y-maturity-model-auditor':
        return <A11yMaturityModelAuditor />;
      case 'spa-routing-lab':
        return <SpaRoutingLab />;
      case 'ocr-document-remediator':
        return <OcrDocumentRemediator />;
      case 'built-environment-blueprint-lab':
        return <BuiltEnvironmentBlueprintLab />;
      case 'disability-etiquette-lab':
        return <DisabilityEtiquetteLab />;
      case 'wcag-em-audit-planner-lab':
        return <WcagEmAuditPlannerLab />;
      case 'authoring-format-remediator':
        return <AuthoringFormatRemediator />;
      case 'udl-course-designer-lab':
        return <UdlCourseDesignerLab />;
      case 'vpat-procurement-auditor-lab':
        return <VpatProcurementAuditorLab />;
      case 'automated-testing-limitations-lab':
        return <AutomatedTestingLimitationsLab />;
      case 'global-legal-compass-lab':
        return <GlobalLegalCompassLab />;
      case 'act-rules-linter-lab':
        return <ActRulesLinterLab />;
      case 'acrobat-tags-table-editor-lab':
        return <AcrobatTagsTableEditorLab />;
      case 'uncrpd-treaty-explorer-lab':
        return <UnCrpdTreatyExplorerLab />;
      case 'cross-browser-compatibility-lab':
        return <CrossBrowserCompatibilityLab />;
      case 'manual-document-audit-protocol-lab':
        return <ManualDocumentAuditProtocolLab />;
      case 'demographics-census-lab':
        return <DemographicsCensusLab />;
      case 'adaptive-strategies-lab':
        return <AdaptiveStrategiesLab />;
      case 'export-architecture-lab':
        return <ExportArchitectureLab />;
      case 'accommodations-vs-universal-design-lab':
        return <AccommodationsVsUniversalDesignLab />;
      case 'wcag-pour-principles-lab':
        return <WcagPourPrinciplesLab />;
      case 'ict-standards-procurement-lab':
        return <IctStandardsProcurementLab />;
      case 'a11y-laws-regulations-lab':
        return <A11yLawsRegulationsLab />;
      case 'business-case-curb-cut-lab':
        return <BusinessCaseCurbCutLab />;
      case 'pac-automated-audit-lab':
        return <PacAutomatedAuditLab />;
      case 'accessibility-supported-baseline-lab':
        return <AccessibilitySupportedBaselineLab />;
      case 'screen-reader-speech-testing-lab':
        return <ScreenReaderSpeechTestingLab />;
      case 'a11y-qa-regression-matrix-lab':
        return <A11yQaRegressionMatrixLab />;
      case 'platform-at-compatibility-lab':
        return <PlatformAtCompatibilityLab />;
      case 'end-user-impact-scenarios-lab':
        return <EndUserImpactScenariosLab />;
      case 'deep-web-audit-tooling-lab':
        return <DeepWebAuditToolingLab />;
      case 'code-remediation-architect-lab':
        return <CodeRemediationArchitectLab />;
      case 'document-screen-reader-testing-lab':
        return <DocumentScreenReaderTestingLab />;
      case 'authoring-reference-guide-lab':
        return <AuthoringReferenceGuideLab />;
      case 'a11y-training-curriculum-lab':
        return <A11yTrainingCurriculumLab />;
      case 'training-resource-learning-path-lab':
        return <TrainingResourceLearningPathLab />;
      case 'enterprise-remediation-workflow-lab':
        return <EnterpriseRemediationWorkflowLab />;
      case 'document-production-plan-lab':
        return <DocumentProductionPlanLab />;
      case 'automated-pipeline-ingestion-lab':
        return <AutomatedPipelineIngestionLab />;
      case 'complex-document-escalation-lab':
        return <ComplexDocumentEscalationLab />;
      case 'document-policy-governance-lab':
        return <DocumentPolicyGovernanceLab />;
      case 'document-regulations-procurement-lab':
        return <DocumentRegulationsProcurementLab />;
      default:
        return <DisabilityModelClassifier />;
    }
  };

  const certColor = module.cert === 'CPACC' ? '#38bdf8' : module.cert === 'WAS' ? '#10b981' : '#f59e0b';

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(4, 8, 16, 0.88)',
        backdropFilter: 'blur(6px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isFullscreen ? 0 : '1rem',
        overscrollBehavior: 'contain',
        animation: 'fadeIn 0.15s ease'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="module-modal-title"
        style={{
          background: 'var(--bg-primary)',
          border: isFullscreen ? 'none' : `2px solid ${certColor}`,
          borderRadius: isFullscreen ? 0 : '12px',
          maxWidth: isFullscreen ? '100vw' : '1080px',
          width: isFullscreen ? '100vw' : '100%',
          height: isFullscreen ? '100vh' : 'auto',
          maxHeight: isFullscreen ? '100vh' : '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: isFullscreen ? 'none' : '0 20px 40px rgba(0,0,0,0.7)',
          overflow: 'hidden',
          overscrollBehavior: 'contain'
        }}
      >
        {/* Modal Top Bar */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            background: 'var(--bg-surface)',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem'
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ padding: '0.2rem 0.6rem', borderRadius: '4px', background: `${certColor}25`, border: `1px solid ${certColor}`, color: certColor, fontSize: '0.75rem', fontWeight: 800 }}>
                {module.cert} · {module.sectionId}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {module.domainLabel}
              </span>
              {isCompleted && (
                <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.5rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.2)', color: '#10b981', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <CheckCircle2 size={12} />
                  <span>Completed</span>
                </span>
              )}
            </div>

            <h2 id="module-modal-title" style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
              {module.title}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
            <button
              type="button"
              aria-pressed={isFullscreen}
              onClick={() => {
                soundManager.playClick();
                setIsFullscreen((v) => !v);
              }}
              aria-label={isFullscreen ? 'Exit full screen' : 'Expand module to full screen'}
              title={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
              style={{
                background: isFullscreen ? `${certColor}25` : 'var(--bg-surface-elevated)',
                border: `1px solid ${isFullscreen ? certColor : 'var(--border-color)'}`,
                color: isFullscreen ? certColor : 'var(--text-primary)',
                borderRadius: '6px',
                padding: '0.4rem 0.65rem',
                minHeight: '36px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.78rem',
                fontWeight: 700,
                transition: 'all 0.15s ease'
              }}
            >
              {isFullscreen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
              <span>{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
            </button>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close learning module"
              style={{
                background: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-muted)',
                borderRadius: '6px',
                padding: '0.4rem',
                minHeight: '36px',
                minWidth: '36px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.15s ease'
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Module section tabs"
          style={{
            display: 'flex',
            background: 'var(--bg-surface-elevated)',
            borderBottom: '1px solid var(--border-color)',
            padding: '0 1.5rem'
          }}
        >
          <button
            ref={(el) => (tabRefs.current[0] = el)}
            type="button"
            role="tab"
            id="modal-tab-study"
            aria-selected={activeTab === 'STUDY'}
            aria-controls="modal-panel-study"
            tabIndex={activeTab === 'STUDY' ? 0 : -1}
            onClick={() => handleTabChange('STUDY')}
            onKeyDown={(e) => handleTabKeyDown(e, 0)}
            style={{
              padding: '0.85rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: 'pointer',
              border: 'none',
              borderBottom: activeTab === 'STUDY' ? `3px solid ${certColor}` : '3px solid transparent',
              background: 'transparent',
              color: activeTab === 'STUDY' ? certColor : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <BookOpen size={16} aria-hidden="true" />
            <span>1. Core Concepts & Guide</span>
          </button>

          <button
            ref={(el) => (tabRefs.current[1] = el)}
            type="button"
            role="tab"
            id="modal-tab-lab"
            aria-selected={activeTab === 'LAB'}
            aria-controls="modal-panel-lab"
            tabIndex={activeTab === 'LAB' ? 0 : -1}
            onClick={() => handleTabChange('LAB')}
            onKeyDown={(e) => handleTabKeyDown(e, 1)}
            style={{
              padding: '0.85rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: 'pointer',
              border: 'none',
              borderBottom: activeTab === 'LAB' ? `3px solid ${certColor}` : '3px solid transparent',
              background: 'transparent',
              color: activeTab === 'LAB' ? certColor : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <FlaskConical size={16} aria-hidden="true" />
            <span>2. Hands-on Interactive Lab</span>
          </button>

          <button
            ref={(el) => (tabRefs.current[2] = el)}
            type="button"
            role="tab"
            id="modal-tab-quiz"
            aria-selected={activeTab === 'QUIZ'}
            aria-controls="modal-panel-quiz"
            tabIndex={activeTab === 'QUIZ' ? 0 : -1}
            onClick={() => handleTabChange('QUIZ')}
            onKeyDown={(e) => handleTabKeyDown(e, 2)}
            style={{
              padding: '0.85rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: 'pointer',
              border: 'none',
              borderBottom: activeTab === 'QUIZ' ? `3px solid ${certColor}` : '3px solid transparent',
              background: 'transparent',
              color: activeTab === 'QUIZ' ? certColor : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <Award size={16} aria-hidden="true" />
            <span>3. Knowledge Check ({module.knowledgeCheck?.length || 0} Questions)</span>
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* TAB 1: STUDY GUIDE */}
          <div
            role="tabpanel"
            id="modal-panel-study"
            aria-labelledby="modal-tab-study"
            tabIndex={0}
            hidden={activeTab !== 'STUDY'}
            style={{ display: activeTab === 'STUDY' ? 'flex' : 'none', flexDirection: 'column', gap: '1.5rem', outline: 'none' }}
          >
            {/* Bespoke Lesson Visual Illustration */}
            {(() => {
              const visual = getLessonVisualForModule(module);
              return (
                <figure
                  style={{
                    margin: 0,
                    background: 'var(--bg-surface)',
                    border: '2px solid var(--border-color)',
                    borderRadius: '10px',
                    overflow: 'hidden'
                  }}
                >
                  <img
                    src={visual.src}
                    alt={visual.alt}
                    loading="lazy"
                    style={{
                      display: 'block',
                      width: '100%',
                      maxHeight: '290px',
                      objectFit: 'cover',
                      background: '#0b1326'
                    }}
                  />
                  <figcaption
                    style={{
                      padding: '0.65rem 1rem',
                      fontSize: '0.82rem',
                      color: 'var(--text-secondary)',
                      background: 'var(--bg-surface-elevated)',
                      borderTop: '1px solid var(--border-color)',
                      lineHeight: 1.45
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)' }}>Visual Guide:</strong> {visual.caption}
                  </figcaption>
                </figure>
              );
            })()}

            {/* Summary Banner */}
            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '1.25rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 800, color: certColor, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Section Summary
              </span>
              <p style={{ margin: '0.4rem 0 0 0', fontSize: '1rem', lineHeight: 1.6, color: 'var(--text-primary)' }}>
                {module.summary}
              </p>
              <div style={{ marginTop: '0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Source: <strong>{module.citation}</strong>
              </div>
            </div>

            {/* Learning Objectives */}
            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={18} color="var(--arcade-green)" />
                <span>Learning Objectives</span>
              </h3>
              <ul style={{ margin: '0.75rem 0 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                {(module.learningObjectives || []).map((obj, idx) => (
                  <li key={idx} style={{ lineHeight: 1.5 }}>{obj}</li>
                ))}
              </ul>
            </div>

            {/* Key Concepts Deep Dive */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                Detailed Theoretical Concepts
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.75rem' }}>
                {(module.keyConcepts || []).map((concept, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--bg-surface-elevated)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '6px',
                      padding: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem'
                    }}
                  >
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: certColor }}>
                      {concept.title}
                    </h4>
                    <p style={{ margin: 0, fontSize: '0.85rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
                      {concept.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Exam Tip Alert */}
            {module.examTips && (
              <div style={{ padding: '1.25rem', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid #f59e0b', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#f59e0b', textTransform: 'uppercase' }}>
                  💡 IAAP Exam Strategy & Trap Alerts
                </span>
                <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                  {module.examTips}
                </p>
              </div>
            )}

            {/* BoK Deep-Dive Study Guide (sourced directly from official IAAP BoK & W3C specs) */}
            {bokEnrichment && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                {bokEnrichment.keyTerms?.length > 0 && (
                  <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '1rem 1.25rem' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: certColor, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.55rem' }}>
                      🏷️ Key BoK Terminology & Exam Topics
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      {bokEnrichment.keyTerms.map((term) => (
                        <span
                          key={term}
                          style={{
                            padding: '0.22rem 0.6rem',
                            borderRadius: '999px',
                            background: 'var(--bg-surface-elevated)',
                            border: '1px solid var(--border-color)',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            color: 'var(--text-primary)'
                          }}
                        >
                          {term}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {bokEnrichment.deepDiveNotes?.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                      📚 Official BoK Deep-Dive Reference Notes
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: isFullscreen ? 'repeat(auto-fit, minmax(360px, 1fr))' : '1fr', gap: '0.75rem' }}>
                      {bokEnrichment.deepDiveNotes.map((note, idx) => (
                        <div
                          key={idx}
                          style={{
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-color)',
                            borderLeft: `4px solid ${certColor}`,
                            borderRadius: '6px',
                            padding: '1rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.4rem'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <h4 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                              {note.title}
                            </h4>
                            {note.locator && (
                              <span style={{ fontSize: '0.72rem', fontFamily: "'Space Mono', monospace", color: certColor }}>
                                {note.locator}
                              </span>
                            )}
                          </div>
                          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
                            {note.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {bokEnrichment.examDistinctions?.length > 0 && (
                  <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.5)', borderRadius: '8px', padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--arcade-crimson, #ef4444)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <AlertTriangle size={17} aria-hidden="true" />
                      <span>Common Exam Distinctions &amp; Misconceptions</span>
                    </h3>
                    <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.88rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
                      {bokEnrichment.examDistinctions.map((pitfall, idx) => (
                        <li key={idx}>{pitfall}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {bokEnrichment.officialSources?.length > 0 && (
                  <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      🔗 Official BoK &amp; Primary Standards Sources
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      {bokEnrichment.officialSources.map((src) => (
                        <div
                          key={src.sourceId}
                          style={{
                            padding: '0.75rem 0.9rem',
                            borderRadius: '6px',
                            background: 'var(--bg-surface-elevated)',
                            border: '1px solid var(--border-color)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.3rem'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                              {src.title} {src.version ? `(${src.version})` : ''}
                            </strong>
                            {src.url && (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem',
                                  fontSize: '0.78rem',
                                  fontWeight: 800,
                                  color: certColor,
                                  textDecoration: 'underline'
                                }}
                              >
                                <span>Open Official Spec</span>
                                <ExternalLink size={13} aria-hidden="true" />
                              </a>
                            )}
                          </div>
                          {src.locators?.length > 0 && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                              <strong>Referenced Sections:</strong> {src.locators.join(' • ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Next Step CTA + Practice Section Bridge */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', paddingTop: '0.5rem' }}>
              {module.sectionId && typeof onPracticeSection === 'function' ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPracticeSection({
                      certTrack: (module.cert || 'all').toLowerCase(),
                      sectionId: module.sectionId,
                      title: module.title
                    });
                  }}
                  className="secondary-btn"
                  style={{ padding: '0.6rem 1.25rem', fontSize: '0.85rem', borderColor: 'var(--arcade-cyan)' }}
                >
                  🎯 Practice {module.sectionId} Questions
                </button>
              ) : <span />}

              <button
                type="button"
                onClick={() => handleTabChange('LAB')}
                className="primary-btn"
                style={{ padding: '0.65rem 1.5rem', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
              >
                <span>Proceed to Interactive Lab</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* TAB 2: INTERACTIVE LAB */}
          <div
            role="tabpanel"
            id="modal-panel-lab"
            aria-labelledby="modal-tab-lab"
            tabIndex={0}
            hidden={activeTab !== 'LAB'}
            style={{ display: activeTab === 'LAB' ? 'flex' : 'none', flexDirection: 'column', gap: '1.5rem', outline: 'none' }}
          >
            <Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: '3rem',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: '0.9rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.75rem'
                  }}
                >
                  <FlaskConical size={24} color="var(--arcade-cyan)" className="animate-spin" aria-hidden="true" />
                  <span>Loading interactive laboratory environment...</span>
                </div>
              }
            >
              {activeTab === 'LAB' && renderInteractive()}
            </Suspense>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
              <button
                type="button"
                onClick={() => handleTabChange('STUDY')}
                className="secondary-btn"
                style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
              >
                ← Back to Study Guide
              </button>
              <button
                type="button"
                onClick={() => handleTabChange('QUIZ')}
                className="primary-btn"
                style={{ padding: '0.6rem 1.25rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <span>Take Knowledge Check</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* TAB 3: KNOWLEDGE CHECK */}
          <div
            role="tabpanel"
            id="modal-panel-quiz"
            aria-labelledby="modal-tab-quiz"
            tabIndex={0}
            hidden={activeTab !== 'QUIZ'}
            style={{ display: activeTab === 'QUIZ' ? 'flex' : 'none', flexDirection: 'column', gap: '1.5rem', outline: 'none' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                  Module Mastery Assessment
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>
                  Score 100% on these questions to master this Body of Knowledge section.
                </p>
              </div>

              {quizSubmitted && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}
                >
                  <div style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: quizScore === module.knowledgeCheck.length ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)', color: quizScore === module.knowledgeCheck.length ? '#10b981' : '#ef4444', fontWeight: 800, fontSize: '0.9rem' }}>
                    Score: {quizScore} / {module.knowledgeCheck.length} {quizScore === module.knowledgeCheck.length ? '— Perfect!' : '— Try again!'}
                  </div>
                  <button
                    type="button"
                    onClick={handleResetQuiz}
                    className="secondary-btn"
                    style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                  >
                    Retry Quiz
                  </button>
                </div>
              )}
            </div>

            {/* Questions List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {(module.knowledgeCheck || []).map((q, qIdx) => {
                const selected = quizAnswers[q.id];
                const isCorrect = selected === q.answer;

                return (
                  <fieldset
                    key={q.id}
                    role="radiogroup"
                    aria-labelledby={`q-stem-${q.id}`}
                    style={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      padding: '1.25rem',
                      margin: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem'
                    }}
                  >
                    <legend
                      id={`q-stem-${q.id}`}
                      style={{
                        display: 'flex',
                        gap: '0.5rem',
                        alignItems: 'flex-start',
                        padding: 0,
                        margin: 0,
                        width: '100%'
                      }}
                    >
                      <span style={{ fontWeight: 800, color: certColor, fontSize: '0.9rem' }}>
                        Q{qIdx + 1}.
                      </span>
                      <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                        {q.question}
                      </span>
                    </legend>

                    <QuestionMascotCompanion
                      question={{
                        ...q,
                        certification: module.cert,
                        topic: module.title,
                        section_id: module.sectionId
                      }}
                      isAnswered={quizSubmitted}
                      isCorrect={isCorrect}
                      compact={true}
                    />

                    {/* Options (deterministically rotated per question index so modules never cluster all answers on one letter) */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}>
                      {(() => {
                        const rawOpts = Array.isArray(q.options) ? q.options : [];
                        const seed = String(module.id || '').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
                        const shift = rawOpts.length > 1 ? (seed + qIdx) % rawOpts.length : 0;
                        const displayOptions = shift === 0
                          ? rawOpts
                          : [...rawOpts.slice(shift), ...rawOpts.slice(0, shift)];
                        const slotLetters = ['A', 'B', 'C', 'D'];
                        return displayOptions.map((opt, optIdx) => {
                          const isOptionSelected = selected === opt.id;
                          const isOptionCorrect = q.answer === opt.id;
                          // Roving tabindex: if an option is selected, only that option has tabIndex=0. Otherwise opt 0 has tabIndex=0.
                          const isFocusable = selected ? isOptionSelected : optIdx === 0;
                          const displayLetter = slotLetters[optIdx] || opt.id;

                          let bg = 'var(--bg-surface-elevated)';
                          let border = '1px solid var(--border-color)';
                          let color = 'var(--text-secondary)';

                          if (quizSubmitted) {
                            if (isOptionCorrect) {
                              bg = 'rgba(16, 185, 129, 0.2)';
                              border = '2px solid #10b981';
                              color = '#10b981';
                            } else if (isOptionSelected && !isCorrect) {
                              bg = 'rgba(239, 68, 68, 0.2)';
                              border = '2px solid #ef4444';
                              color = '#ef4444';
                            }
                          } else if (isOptionSelected) {
                            bg = `${certColor}20`;
                            border = `2px solid ${certColor}`;
                            color = certColor;
                          }

                          return (
                            <button
                              key={opt.id}
                              id={`quiz-opt-${q.id}-${opt.id}`}
                              type="button"
                              role="radio"
                              aria-checked={isOptionSelected}
                              tabIndex={isFocusable ? 0 : -1}
                              onClick={() => handleSelectQuizOption(q.id, opt.id)}
                              onKeyDown={(e) => handleQuizOptionKeyDown(e, q.id, displayOptions, optIdx)}
                              disabled={quizSubmitted}
                              style={{
                                padding: '0.75rem 1rem',
                                borderRadius: '6px',
                                background: bg,
                                border: border,
                                color: color,
                                textAlign: 'left',
                                cursor: quizSubmitted ? 'default' : 'pointer',
                                fontSize: '0.85rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              <span style={{ fontWeight: 800, width: '20px' }}>
                                {displayLetter}.
                              </span>
                              <span style={{ flex: 1, lineHeight: 1.4 }}>
                                {opt.text}
                              </span>

                              {/* Accessible Non-Color Indicators */}
                              {quizSubmitted && isOptionCorrect && (
                                <span
                                  style={{
                                    marginLeft: 'auto',
                                    fontWeight: 800,
                                    fontSize: '0.8rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    color: '#10b981',
                                    padding: '0.2rem 0.5rem',
                                    background: 'rgba(16, 185, 129, 0.15)',
                                    borderRadius: '4px'
                                  }}
                                >
                                  <CheckCircle2 size={15} aria-hidden="true" />
                                  <span>{isOptionSelected ? 'Your Choice (Correct)' : 'Correct Answer'}</span>
                                </span>
                              )}
                              {quizSubmitted && isOptionSelected && !isOptionCorrect && (
                                <span
                                  style={{
                                    marginLeft: 'auto',
                                    fontWeight: 800,
                                    fontSize: '0.8rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    color: '#ef4444',
                                    padding: '0.2rem 0.5rem',
                                    background: 'rgba(239, 68, 68, 0.15)',
                                    borderRadius: '4px'
                                  }}
                                >
                                  <span>✕ Your Choice</span>
                                </span>
                              )}
                            </button>
                          );
                        });
                      })()}
                    </div>

                    {/* Explanation Reveal */}
                    {quizSubmitted && (
                      <div
                        style={{
                          marginTop: '0.5rem',
                          padding: '0.75rem 1rem',
                          borderRadius: '6px',
                          background: isCorrect ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                          borderLeft: `4px solid ${isCorrect ? '#10b981' : '#ef4444'}`,
                          fontSize: '0.85rem',
                          lineHeight: 1.5,
                          color: 'var(--text-primary)'
                        }}
                      >
                        <strong>{isCorrect ? 'Correct! ' : 'Explanation: '}</strong>
                        {q.explanation}
                      </div>
                    )}
                  </fieldset>
                );
              })}
            </div>

            {/* Quiz Submit Button */}
            {!quizSubmitted ? (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleGradeQuiz}
                  disabled={Object.keys(quizAnswers).length < module.knowledgeCheck.length}
                  className="primary-btn"
                  style={{
                    padding: '0.75rem 2rem',
                    fontSize: '0.95rem',
                    fontWeight: 800,
                    opacity: Object.keys(quizAnswers).length === module.knowledgeCheck.length ? 1 : 0.5,
                    cursor: Object.keys(quizAnswers).length === module.knowledgeCheck.length ? 'pointer' : 'not-allowed'
                  }}
                >
                  Submit Knowledge Check
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => handleTabChange('LAB')}
                  className="secondary-btn"
                  style={{ padding: '0.6rem 1.25rem', fontSize: '0.85rem' }}
                >
                  ← Review Interactive Lab
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  {module.sectionId && typeof onPracticeSection === 'function' && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPracticeSection({
                          certTrack: (module.cert || 'all').toLowerCase(),
                          sectionId: module.sectionId,
                          title: module.title
                        });
                      }}
                      className="secondary-btn"
                      style={{ padding: '0.6rem 1.25rem', fontSize: '0.85rem', borderColor: 'var(--arcade-cyan)' }}
                    >
                      🎯 Practice {module.sectionId} Questions
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    className="primary-btn"
                    style={{ padding: '0.6rem 1.5rem', fontSize: '0.85rem' }}
                  >
                    Done / Return to Academy
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
