import {
  annotationChange,
  applyItem,
  applyLinks,
  createAnnotationHistory,
} from './annotationHistory.js';
import { snapSelection } from './smartSelection.js';
import { questionProjectId } from './projectScope.js';
import { MODES } from './readerModes.js';
import { zoomShortcut } from '../shared/zoomShortcut.js';
import PanelHandle from './PanelHandle.jsx';
import { getDefaultPrompt } from './defaultPrompts.js';
import { useReaderZoom } from './useReaderZoom.js';
import { captureReadingPosition, pageAt } from './readingPosition.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Document, pdfjs } from 'react-pdf';
import PdfPages from './PdfPages.jsx';
import { annotationRectAt } from './pdfAnnotationRects.js';
import RichText from './RichText.jsx';
import AnswerMessage from './AnswerMessage.jsx';
import AnnotationEditor from './AnnotationEditor.jsx';
import HighlightTools from './HighlightTools.jsx';
import { selectionGeometry } from './highlightRange.js';
import SelectionToolbar from './SelectionToolbar.jsx';
import {
  annotationQuestion,
  clearDraft,
  clearDocumentDrafts,
  draftsFor,
  draftKey,
  highlightColor,
} from './annotationDrafts.js';
import ProjectNotesPanel from './ProjectNotesPanel.jsx';
import PinnedRegion from './PinnedRegion.jsx';
import PdfReferencePreview from './PdfReferencePreview.jsx';
import CitationPreview from './CitationPreview.jsx';
import ArticleReader from './ArticleReader.jsx';
import ArticleShare from './ArticleShare.jsx';
import OriginalWebpage from './OriginalWebpage.jsx';
import { articleBlob, readArticle } from './articleFormat.js';
import ProviderSettings, { BrowserProviderSettings } from './ProviderSettings.jsx';
import Appearance, { DarkModeButton } from './Appearance.jsx';
import { UpdateNotice } from './UpdateSettings.jsx';
import LibraryTree from './LibraryTree.jsx';
import LibraryView from './LibraryView.jsx';
import { usePanelLayout } from './usePanelLayout.js';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import {
  Undo2,
  Redo2,
  ArrowDownToLine,
  ArrowRight,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Highlighter,
  LibraryBig,
  Plus,
  Search,
  Settings2,
  Sparkles,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
  Layers3,
  FolderPlus,
  Globe,
  FolderKanban,
  StickyNote,
  GripVertical,
  ImagePlus,
  ScanEye,
  Save,
  Keyboard,
  Maximize2,
  ChevronUp,
} from 'lucide-react';
import {
  savePdf,
  getPdf,
  deletePdf,
  saveImage,
  getImage,
  deleteImage,
  getPaperText,
  savePaperText,
} from './storage.js';
import { projectReadme } from './projectNotes.js';
import { usePdfWriteBack } from './usePdfWriteBack.js';
import { readPdfAnnotations } from './pdfAnnotations.js';
import { askWithPaperCache } from './paperRequest.js';
import { GROQ_MODELS as ANSWER_MODELS } from '../shared/models.js';

// PDF.js uses Uint8Array.toHex in a few paths; older Chromium builds need this.
if (!Uint8Array.prototype.toHex) {
  Uint8Array.prototype.toHex = function () {
    return Array.from(this, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };
}
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const SAMPLE = {
  id: 'sample',
  name: 'Understanding Variational Inference',
  subtitle: 'A PaperReader sample paper',
  added: 'Sample paper',
};
const GUIDE_PAPER = {
  id: 'guide-scaling',
  name: 'Scaling Inherently Interpretable Language Models',
  subtitle: 'Guide Labs Team · 119 pages',
  added: 'Featured paper',
};
const INITIAL_DOCS = [SAMPLE];

function readJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function uid() {
  return crypto.randomUUID();
}
function imageDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
function ellipsis(value, length = 48) {
  if (value.length > length) {
    return `${value.slice(0, length).trim()}…`;
  } else {
    return value;
  }
}
function annotationSummary(item) {
  const getItemNoteItemNote = () => {
    if (item.note && item.note !== item.text) {
      return item.note;
    }
    return '';
  };

  const getItemTags = () => {
    if (item.tags?.length) {
      return `Tags: ${item.tags.join(', ')}`;
    }
    return '';
  };

  return [`> ${item.text}`, getItemNoteItemNote(), getItemTags()].filter(Boolean).join('\n\n');
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export default function App() {
  const getZenModeClassName = () => {
    if (zenMode) {
      return ' zen-mode';
    }
    return '';
  };

  const getLeftOpenClassName = () => {
    if (visibleTree) {
      return '';
    }
    return 'collapsed';
  };

  const renderDocThreads = () => {
    if (docThreads.length) {
      return (
        <div className="thread-list">
          {docThreads.map((thread) => {
            const getThreadIdThreadIdClassName = () => {
              if (threadId === thread.id) {
                return 'active';
              }
              return '';
            };

            const getDocsFindDocDoc2 = () => {
              if (docs.find((doc) => doc.id === thread.docId)?.kind === 'article') {
                return '§';
              }
              return 'p.';
            };

            const getThreadBusy = () => {
              if (thread.busy) {
                return ' · Thinking…';
              }
              return '';
            };

            const Icon = MODES[thread.mode]?.icon || Sparkles;
            return (
              <div className={`thread-item ${getThreadIdThreadIdClassName()}`} key={thread.id}>
                <button onClick={() => jumpToThread(thread)}>
                  <span className={`thread-icon ${MODES[thread.mode]?.color}`}>
                    <Icon size={15} />
                  </span>
                  <span>
                    <strong>{thread.title}</strong>
                    <small>
                      {MODES[thread.mode]?.short} · {getDocsFindDocDoc2()} {thread.page}
                      {getThreadBusy()}
                    </small>
                  </span>
                </button>
                <button
                  className="delete-item"
                  title={`Delete ${thread.title}`}
                  aria-label={`Delete ${thread.title}`}
                  onClick={() => removeThread(thread.id)}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="empty-doubts">
        <p>No questions yet.</p>
        <span>Select a passage or ask in AI chat.</span>
      </div>
    );
  };

  const renderDocAnnotations = () => {
    if (docAnnotations.length) {
      return (
        <div className="annotation-list">
          {docAnnotations.map((item) => {
            const getIsArticle3 = () => {
              if (isArticle) {
                return '§';
              }
              return 'p.';
            };

            const getItemEmbedded = () => {
              if (item.embedded) {
                return ` · PDF ${item.kind}`;
              }
              return '';
            };

            const getItemNoteItemNote2 = () => {
              if (item.note && item.note !== item.text) {
                return ` · ${ellipsis(item.note, 55)}`;
              }
              return '';
            };

            const getItemTags2 = () => {
              if (item.tags?.length) {
                return ` · ${item.tags.join(', ')}`;
              }
              return '';
            };
            return (
              <div className="annotation-item" key={item.id}>
                <button onClick={() => jumpToAnnotation(item)} title="Jump to annotation">
                  <span className={`annotation-dot annotation-${item.color}`} />
                  <span>
                    <strong>{ellipsis(item.text, 70)}</strong>
                    <small>
                      {getIsArticle3()} {item.page}
                      {getItemEmbedded()}
                      {getItemNoteItemNote2()}
                      {getItemTags2()}
                    </small>
                  </span>
                </button>
                <button
                  className="annotation-edit"
                  onClick={() => {
                    editMark(item);
                  }}
                  title="Edit annotation"
                  aria-label="Edit annotation"
                >
                  <StickyNote size={14} />
                </button>
              </div>
            );
          })}
        </div>
      );
    }
    return <p className="annotation-empty">Select text to highlight or add a note.</p>;
  };

  const getBackupBusy = () => {
    if (backupBusy) {
      return 'Working…';
    }
    return 'Export';
  };

  const getReaderControlsHiddenClassName = () => {
    if (readerControlsHidden) {
      return ' controls-hidden';
    }
    return '';
  };

  const getHasActiveDocClassName = () => {
    if (!showingDocument) {
      return ' empty-reader-toolbar';
    }
    return '';
  };

  const getHasActiveDoc2 = () => {
    if (showingDocument) {
      return activeDoc.name;
    }
    return 'No paper open';
  };

  const getHasActiveDoc3 = () => {
    if (showingDocument) {
      return activeDoc.subtitle;
    }
    return 'Your papers are safe in the library.';
  };

  const getIsArticle2 = () => {
    if (isArticle) {
      return '§ ';
    }
    return '';
  };

  const getRegionModeClassName = () => {
    if (regionMode) {
      return 'active';
    }
    return '';
  };

  const getIsArticleTitle = () => {
    if (isArticle) {
      return 'Download saved article';
    }
    return 'Download original PDF';
  };

  const getIsArticlePlaceholder = () => {
    if (isArticle) {
      return 'Search this article';
    }
    return 'Search this paper';
  };

  const getOriginalViewClassName = () => {
    if (originalView) {
      return ' original-mode';
    }
    return '';
  };

  const getRegionModeClassName2 = () => {
    if (regionMode) {
      return ' region-mode';
    }
    return '';
  };

  const getHoveredAnnotationAboveStyle = () => {
    if (hoveredAnnotation.above) {
      return hoveredAnnotation.top - 16;
    }
    return hoveredAnnotation.top;
  };

  const getHoveredAnnotationAboveStyle2 = () => {
    if (hoveredAnnotation.above) {
      return 'translateY(-100%)';
    }
    return undefined;
  };

  const getHoveredAnnotationItemEmbedded = () => {
    if (hoveredAnnotation.item.embedded) {
      return `PDF ${hoveredAnnotation.item.kind.toUpperCase()}`;
    }
    return 'YOUR ANNOTATION';
  };

  const getSidebarOpenClassName = () => {
    if (sidebarOpen && showingDocument) {
      return '';
    }
    return 'closed';
  };

  function researchModeRequiresDeep() {
    return ['search', 'literature'].includes(activeThread?.mode || mode);
  }

  const getAnswerDepthDeepTitle = () => {
    if (researchModeRequiresDeep())
      return 'This mode includes external research. Choose Ask AI for document-only answers.';
    if (answerDepth === 'deep') {
      return 'Deep research enabled. Click for document-only answers.';
    }
    return 'Quick document-only answers. Click to enable deep research.';
  };

  const getAnswerDepthDeep = () => {
    if (researchModeRequiresDeep() || answerDepth === 'deep') {
      return 'Deep';
    }
    return 'Quick';
  };

  const getActiveThreadProjectId = () => {
    if (activeThread?.projectId) {
      return projects.find((project) => project.id === activeThread.projectId)?.name || 'project';
    }
    return activeProject?.name;
  };

  const getImportKindArticle = () => {
    if (importKind === 'article') {
      return 'Save a public blog, tutorial, documentation page, or webpage as a readable article. Select passages to ask questions or add annotations.';
    }
    return 'Paste an arXiv link or paper ID, or upload a PDF.';
  };

  const getImportKindArticle2 = () => {
    if (importKind === 'article') {
      return 'ARTICLE URL';
    }
    return 'ARXIV LINK OR PAPER ID';
  };

  const getImportKindArticlePlaceholder = () => {
    if (importKind === 'article') {
      return 'https://example.com/research-post';
    }
    return 'https://arxiv.org/abs/2502.09992';
  };

  const getImportKindArticle3 = () => {
    if (importKind === 'article') {
      return 'For login-only or JavaScript pages, save the loaded page as HTML in your browser, then import it below.';
    }
    return 'Abstract, PDF and HTML links work, including specific versions.';
  };

  const renderImportBusy = () => {
    const getImportKindArticle4 = () => {
      if (importKind === 'article') {
        return 'Save article';
      }
      return 'Import from arXiv';
    };

    if (importBusy) {
      return (
        <>
          <span className="spinner" /> Importing…
        </>
      );
    }
    return (
      <>
        <Plus size={16} /> {getImportKindArticle4()}
      </>
    );
  };

  const renderDesktopApp = () => {
    if (desktopApp) {
      return (
        <ProviderSettings
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          onSaved={refreshProviderState}
          answerModel={answerModel}
          setAnswerModel={setAnswerModel}
          availableAnswerModels={availableAnswerModels}
          promptPreferences={{ prompts: defaultPrompts, onChange: setDefaultPrompts }}
          inferencePreferences={{
            providerPriority,
            setProviderPriority,
            groqModel,
            setGroqModel,
            groqModels: ANSWER_MODELS,
            customProvider,
          }}
          freeOnlyMode={freeOnlyMode}
          freeUsage={freeUsage}
          refreshFreeUsage={refreshFreeUsage}
        />
      );
    }
    return (
      <BrowserProviderSettings
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        customProvider={customProvider}
        freeOnlyMode={freeOnlyMode}
        serverKey={serverKey}
        apiKey={key}
        setApiKey={setKey}
        freeUsage={freeUsage}
        refreshFreeUsage={refreshFreeUsage}
        answerModel={answerModel}
        setAnswerModel={setAnswerModel}
        availableAnswerModels={availableAnswerModels}
        promptPreferences={{ prompts: defaultPrompts, onChange: setDefaultPrompts }}
        inferencePreferences={{
          providerPriority,
          setProviderPriority,
          groqModel,
          setGroqModel,
          groqModels: ANSWER_MODELS,
          customProvider,
        }}
      />
    );
  };

  function renderDocumentIcon() {
    if (showingDocument) {
      if (isArticle) {
        return <Globe size={18} />;
      }
      return <FileText size={18} />;
    }
    return <BookOpenText size={18} />;
  }

  function getSearchStatus() {
    if (searchBusy) {
      return 'Searching…';
    }
    if (searchError) {
      return 'Search failed';
    }
    if (!paperSearch.trim()) {
      return '';
    }
    if (searchMatches.length) {
      return `${searchMatchIndex + 1}/${searchMatches.length} pages`;
    }
    return 'No matches';
  }

  function getQuestionPlaceholder() {
    const getIsArticle = () => {
      if (isArticle) {
        return 'article';
      }
      return 'paper';
    };

    if (activeThread) {
      return 'Ask a follow-up about this doubt…';
    }
    if (draftSelection) {
      return 'Write your question about the selected text…';
    }
    return `Ask anything about this ${getIsArticle()}…`;
  }

  function getQuestionContextLabel() {
    if (activeThread) {
      return `Using ${locationLabel.toLowerCase()} ${activeThread.page} + this thread`;
    }
    if (draftSelection) {
      return `Selected text · ${locationLabel.toLowerCase()} ${draftSelection.page}`;
    }
    return `Using ${locationLabel.toLowerCase()} ${page} context`;
  }

  // Library and projects
  const [docs, setDocs] = useState(() => readJSON('paperlens:docs', INITIAL_DOCS));
  const [projects, setProjects] = useState(() => readJSON('paperlens:projects', []));
  const [folderSources, setFolderSources] = useState(() => readJSON('paperlens:folderSources', []));
  const [folderSyncBusy, setFolderSyncBusy] = useState(false);
  const [folderSyncError, setFolderSyncError] = useState('');
  const folderSyncLock = useRef(false);
  const [projectId, setProjectId] = useState(
    () => localStorage.getItem('paperlens:activeProject') || '',
  );
  const [sidebarSections, setSidebarSections] = useState(() =>
    readJSON('paperlens:sidebarSections', {
      projects: true,
      notes: false,
      savedAnswers: false,
      library: true,
      doubts: true,
      annotations: false,
    }),
  );
  const [treeFolders, setTreeFolders] = useState(() =>
    readJSON('paperlens:treeFolders', { general: true }),
  );
  const sectionOpen = (name) => sidebarSections[name] !== false;
  const toggleSection = (name) =>
    setSidebarSections((current) => ({ ...current, [name]: current[name] === false }));
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [manageProjectId, setManageProjectId] = useState('');
  const [noteProjectByMessage, setNoteProjectByMessage] = useState({});
  const [noteSaving, setNoteSaving] = useState({});
  const [noteErrors, setNoteErrors] = useState({});
  // Active document and reading position
  const [docId, setDocId] = useState(() => localStorage.getItem('paperlens:active') ?? SAMPLE.id);
  const [openTabs, setOpenTabs] = useState(() => {
    const getDocId = () => {
      if (docId) {
        return [docId];
      }
      return [];
    };

    const getDocIdDocsSomeDoc = () => {
      if (docId && docs.some((doc) => doc.id === docId)) {
        return [docId];
      }
      return [];
    };
    return [
      ...new Set([
        ...readJSON('paperlens:tabs', getDocId()).filter((id) => docs.some((doc) => doc.id === id)),
        ...getDocIdDocsSomeDoc(),
      ]),
    ];
  });
  const [workspaceView, setWorkspaceView] = useState('reader');
  const [browseTreeOpen, setBrowseTreeOpen] = useState(false);
  const [pdfFile, setPdfFile] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [managedPdfOverlay, setManagedPdfOverlay] = useState(null);
  const overlayPdfLoad = useRef(null);
  const [article, setArticle] = useState(null);
  const [articleView, setArticleView] = useState(() => {
    if (window.paperlensDesktop?.showWebpage) {
      return 'original';
    } else {
      return 'reader';
    }
  });
  const webpageInput = useRef(null);
  const [importKind, setImportKind] = useState('paper');
  const [libraryKind, setLibraryKind] = useState('all');
  const [libraryStatus, setLibraryStatus] = useState('all');
  const [librarySort, setLibrarySort] = useState('recent');
  const [pdfRevision, setPdfRevision] = useState(0);
  const [pageRatio, setPageRatio] = useState(1.414);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(() => readJSON('paperlens:reading', {})[docId]?.page || 1);
  const [zoom, setZoom] = useState(() => readJSON('paperlens:reading', {})[docId]?.zoom || 1);
  // Doubts, annotations, and the question composer
  const [threads, setThreads] = useState(() =>
    readJSON('paperlens:threads', []).map((thread) => ({ ...thread, busy: false })),
  );
  const pdfWriteBack = usePdfWriteBack();
  const [annotations, setAnnotations] = useState(() => readJSON('paperlens:annotations', []));
  const [annotationHistory] = useState(createAnnotationHistory);
  const [annotationDraft, setAnnotationDraft] = useState(null);
  const [showAnnotationAI, setShowAnnotationAI] = useState(false);
  const [readerControlsHidden, setReaderControlsHidden] = useState(() =>
    readJSON('paperlens:readerControlsHidden', false),
  );
  const [pdfReference, setPdfReference] = useState(null);
  const pdfReferenceBounds = useRef(null);
  useEffect(() => {
    if (!pdfReference) pdfReferenceBounds.current = null;
  }, [pdfReference]);
  const pdfHandle = useRef(null);
  pdfHandle.current = pdf;
  const [annotationProjectId, setAnnotationProjectId] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [askProject, setAskProject] = useState(false);
  const [hoveredAnnotation, setHoveredAnnotation] = useState(null);
  const [activeMark, setActiveMark] = useState(null);
  const closeMark = useCallback(() => setActiveMark(null), []);

  const annotationHoverTimer = useRef(null);
  useEffect(() => () => clearTimeout(annotationHoverTimer.current), []);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [pdfExportBusy, setPdfExportBusy] = useState(false);
  const [threadId, setThreadId] = useState(
    () => readJSON('paperlens:reading', {})[docId]?.threadId || null,
  );
  const [selection, setSelection] = useState(null);
  const selectionMenuRef = useRef(null);
  const [answerSelection, setAnswerSelection] = useState(null);
  const [regionMode, setRegionMode] = useState(false);
  const [regionDrag, setRegionDrag] = useState(null);
  const regionStart = useRef(null);
  const [pins, setPins] = useState([]);
  function pinRegion(item) {
    const rect = item.rects[0];
    const width = Math.min(440, window.innerWidth * 0.42);
    const height = Math.min(520, Math.max(250, 50 + (width * pageRatio * rect.h) / rect.w));
    const offset = (pins.filter((pin) => pin.docId === item.docId).length % 6) * 28;
    const bounds = {
      current: { width, height, left: window.innerWidth - width - 18 - offset, top: 92 + offset },
    };
    setPins((current) => [
      ...current,
      { id: uid(), docId: item.docId, page: item.page, rect, bounds },
    ]);
    setAnnotationDraft(null);
  }

  const [draftSelection, setDraftSelection] = useState(
    () => readJSON('paperlens:reading', {})[docId]?.draftSelection || null,
  );
  const [composer, setComposer] = useState(
    () => readJSON('paperlens:reading', {})[docId]?.composer || '',
  );
  const [attachments, setAttachments] = useState([]);
  const [imageUrls, setImageUrls] = useState({});
  const [attachmentError, setAttachmentError] = useState('');
  const [pageImageBusy, setPageImageBusy] = useState(false);
  const [mode, setMode] = useState(
    () => readJSON('paperlens:reading', {})[docId]?.mode || 'explain',
  );
  // Inference preferences and provider status
  const [providerPriority, setProviderPriority] = useState(
    () => localStorage.getItem('paperlens:providerPriority') || 'openrouter',
  );
  const [groqModel, setGroqModel] = useState(
    () => localStorage.getItem('paperlens:groqModel') || 'qwen/qwen3.8-27b',
  );
  const [defaultPrompts, setDefaultPrompts] = useState(() =>
    readJSON('paperlens:defaultPrompts', {}),
  );
  useEffect(() => {
    localStorage.setItem('paperlens:defaultPrompts', JSON.stringify(defaultPrompts));
  }, [defaultPrompts]);
  const [answerDepth, setAnswerDepth] = useState(
    () => localStorage.getItem('paperlens:answerDepth') || 'quick',
  );
  const askControllers = useRef(new Map());
  const [streamViews, setStreamViews] = useState({});
  useEffect(() => {
    localStorage.setItem('paperlens:providerPriority', providerPriority);
  }, [providerPriority]);
  useEffect(() => {
    localStorage.setItem('paperlens:groqModel', groqModel);
  }, [groqModel]);
  useEffect(() => {
    localStorage.setItem('paperlens:answerDepth', answerDepth);
  }, [answerDepth]);
  const [answerModel, setAnswerModel] = useState(
    () => localStorage.getItem('paperlens:answerModel') || ANSWER_MODELS[0].id,
  );
  const [availableAnswerModels, setAvailableAnswerModels] = useState(ANSWER_MODELS);
  const [freeOnlyMode, setFreeOnlyMode] = useState(false);
  const [customProvider, setCustomProvider] = useState(false);
  const [desktopApp, setDesktopApp] = useState(false);
  const [freeUsage, setFreeUsage] = useState(null);
  const [answerFontSize, setAnswerFontSize] = useState(() =>
    Math.max(12, Math.min(24, Number(localStorage.getItem('paperlens:explanationFontSize')) || 16)),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('appearance');
  const openSettings = (tab = 'appearance') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };
  const [addPaperOpen, setAddPaperOpen] = useState(false);
  const [arxivInput, setArxivInput] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [key, setKey] = useState(() => {
    if (window.paperlensDesktop) {
      return '';
    } else {
      return sessionStorage.getItem('paperlens:groqKey') || '';
    }
  });
  const [serverKey, setServerKey] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 750);
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 1050);
  const { fittedLibraryWidth, fittedCompanionWidth, beginPanelResize } = usePanelLayout({
    leftOpen,
    sidebarOpen,
  });
  const [zenMode, setZenMode] = useState(false);
  useEffect(() => {
    window.paperlensDesktop?.setZenMode?.(zenMode).catch(() => {});
  }, [zenMode]);
  const [docError, setDocError] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [paperSearch, setPaperSearch] = useState('');
  const [evidenceFocus, setEvidenceFocus] = useState(null);
  const [citationPreview, setCitationPreview] = useState(null);
  const citationPreviewBounds = useRef(null);
  useEffect(() => {
    if (!citationPreview) citationPreviewBounds.current = null;
  }, [citationPreview]);
  const [paperSearchOpen, setPaperSearchOpen] = useState(false);
  const [searchMatches, setSearchMatches] = useState([]);
  const [searchMatchIndex, setSearchMatchIndex] = useState(0);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [navigationTarget, setNavigationTarget] = useState(() => ({
    docId,
    page,
    ...readJSON('paperlens:reading', {})[docId]?.position,
    restore: true,
    stamp: 0,
  }));
  const [pageWidth, setPageWidth] = useState(650);
  const fileInput = useRef(null);
  const imageInput = useRef(null);
  const loadingImages = useRef(new Set());
  const backupInput = useRef(null);
  const readerRef = useRef(null);
  const textareaRef = useRef(null);
  const conversationRef = useRef(null);
  const paperTextCache = useRef(new Map());
  const paperRefsCache = useRef(new Map());
  const readingState = useRef(null);
  readingState.current ??= readJSON('paperlens:reading', {});
  const doubtDrafts = useRef(null);
  doubtDrafts.current ??= readJSON('paperlens:doubtDrafts', {});
  const currentDocId = useRef(docId);
  const libraryDocsRef = useRef(docs);
  libraryDocsRef.current = docs;
  const searchRequest = useRef(0);
  const pendingSearchJump = useRef(null);
  const pendingAnnotationJump = useRef(null);
  const draggedTab = useRef(null);
  const scannedPdfAnnotations = useRef(new Set());
  const scrollFrame = useRef(null);
  const matchingPages = useMemo(
    () => new Set(searchMatches.map((match) => match.page)),
    [searchMatches],
  );
  const activeDoc = docs.find((d) => d.id === docId) || SAMPLE;
  const canWritePdf = Boolean(activeDoc.sourceFolderId && window.paperlensDesktop?.writeLibraryPdf);
  const writePdfAnnotations = canWritePdf && pdfWriteBack.enabled[docId];
  const writePdfError = pdfWriteBack.errors[docId];
  const hasActiveDoc = docs.some((d) => d.id === docId);
  const activeProject = projects.find((project) => project.id === projectId) || null;
  const docThreads = useMemo(
    () => threads.filter((t) => t.docId === docId).sort((a, b) => b.createdAt - a.createdAt),
    [threads, docId],
  );
  const docAnnotations = useMemo(
    () =>
      annotations
        .filter((item) => item.docId === docId)
        .sort((a, b) => a.page - b.page || a.createdAt - b.createdAt),
    [annotations, docId],
  );
  const unfinished = useMemo(
    () =>
      annotationDraft
        ? []
        : draftsFor(docId).filter(
            ({ item }) => !item.id || docAnnotations.some((a) => a.id === item.id),
          ),
    [docId, annotationDraft, docAnnotations],
  );
  const annotationsByPage = useMemo(
    () =>
      annotations
        .filter((item) => item.docId === docId)
        .reduce((pages, item) => {
          (pages[item.page] ||= []).push(item);
          return pages;
        }, {}),
    [annotations, docId],
  );
  const selectedThread =
    threads.find(
      (t) =>
        t.id === threadId &&
        (t.docId === docId ||
          (t.projectId &&
            projects.find((project) => project.id === t.projectId)?.paperIds?.includes(docId))),
    ) || null;
  let activeThread;
  if (selectedThread) {
    activeThread = { ...selectedThread, ...streamViews[selectedThread.id] };
  } else {
    activeThread = null;
  }
  const isArticle = activeDoc.kind === 'article';
  const readerReady = Boolean(pdf || article);
  const originalView = Boolean(
    article &&
    article.sourceUrl &&
    window.paperlensDesktop?.showWebpage &&
    articleView === 'original',
  );
  const browsingLibrary = workspaceView === 'library' && !zenMode;
  const showingHome = !browsingLibrary && (!hasActiveDoc || workspaceView === 'home');
  useEffect(closeMark, [docId, zoom, pageWidth, originalView, docAnnotations, closeMark]);
  const showingDocument = !browsingLibrary && !showingHome;
  const { rememberReaderPosition, changeZoom } = useReaderZoom(
    readerRef,
    zoom,
    setZoom,
    pageWidth,
    docId,
    showingDocument && !originalView,
  );
  let visibleTree = leftOpen;
  if (browsingLibrary) {
    visibleTree = browseTreeOpen;
  }
  let libraryWorkspaceClass = '';
  if (browsingLibrary) {
    libraryWorkspaceClass = ' browsing-library';
  }
  const [editorFallback, setEditorFallback] = useState(false);
  useEffect(() => {
    if (!annotationDraft) setEditorFallback(false);
  }, [annotationDraft]);
  const nativeEditor = Boolean(
    originalView &&
    annotationDraft &&
    annotationDraft.docId === docId &&
    !editorFallback &&
    window.paperlensDesktop?.editWebpageNote,
  );
  const webpageHidden = Boolean(
    !showingDocument ||
    settingsOpen ||
    (annotationDraft && !nativeEditor) ||
    addPaperOpen ||
    projectModalOpen ||
    manageProjectId ||
    shortcutsOpen ||
    citationPreview ||
    pdfReference,
  );
  let locationLabel;
  if (isArticle) {
    locationLabel = 'Section';
  } else {
    locationLabel = 'Page';
  }
  const hasKey = Boolean(key || serverKey);

  // Persist the existing workspace format
  useEffect(() => {
    localStorage.setItem('paperlens:docs', JSON.stringify(docs));
  }, [docs]);
  useEffect(() => {
    localStorage.setItem('paperlens:projects', JSON.stringify(projects));
  }, [projects]);
  useEffect(() => {
    localStorage.setItem('paperlens:folderSources', JSON.stringify(folderSources));
  }, [folderSources]);
  useEffect(() => {
    const assigned = new Set();
    let changed = false;
    const normalized = projects.map((project) => {
      const paperIds = (project.paperIds || []).filter((id) => {
        if (assigned.has(id)) {
          changed = true;
          return false;
        }
        assigned.add(id);
        return true;
      });
      if (paperIds.length === (project.paperIds || []).length) {
        return project;
      } else {
        return { ...project, paperIds };
      }
    });
    if (changed) {
      setProjects(normalized);
    }
  }, [projects]);
  useEffect(() => {
    localStorage.setItem('paperlens:treeFolders', JSON.stringify(treeFolders));
  }, [treeFolders]);
  useEffect(() => {
    localStorage.setItem('paperlens:activeProject', projectId);
  }, [projectId]);
  useEffect(() => {
    localStorage.setItem('paperlens:readerControlsHidden', JSON.stringify(readerControlsHidden));
  }, [readerControlsHidden]);
  useEffect(() => {
    localStorage.setItem('paperlens:threads', JSON.stringify(threads));
  }, [threads]);
  useEffect(() => {
    localStorage.setItem('paperlens:annotations', JSON.stringify(annotations));
  }, [annotations]);
  useEffect(() => {
    localStorage.setItem('paperlens:sidebarSections', JSON.stringify(sidebarSections));
  }, [sidebarSections]);
  useEffect(() => {
    localStorage.setItem('paperlens:active', docId);
  }, [docId]);
  useEffect(() => {
    localStorage.setItem('paperlens:tabs', JSON.stringify(openTabs));
  }, [openTabs]);
  useEffect(() => {
    readingState.current[docId] = {
      ...readingState.current[docId],
      page,
      zoom,
      threadId,
      composer,
      mode,
      draftSelection,
    };
    localStorage.setItem('paperlens:reading', JSON.stringify(readingState.current));
  }, [docId, page, zoom, threadId, composer, mode, draftSelection]);
  useEffect(() => {
    doubtDrafts.current[`${docId}:${threadId || 'new'}`] = composer;
    localStorage.setItem('paperlens:doubtDrafts', JSON.stringify(doubtDrafts.current));
  }, [docId, threadId, composer]);
  useEffect(() => {
    if (!window.paperlensDesktop) {
      sessionStorage.setItem('paperlens:groqKey', key);
    }
  }, [key]);
  useEffect(() => {
    localStorage.setItem('paperlens:answerModel', answerModel);
  }, [answerModel]);
  useEffect(() => {
    localStorage.setItem('paperlens:explanationFontSize', String(answerFontSize));
  }, [answerFontSize]);
  useEffect(() => {
    for (const id of new Set(
      threads.flatMap((thread) => thread.messages.flatMap((message) => message.imageIds || [])),
    )) {
      if (imageUrls[id] || loadingImages.current.has(id)) {
        continue;
      }
      loadingImages.current.add(id);
      getImage(id)
        .then((blob) => {
          if (blob) {
            setImageUrls((current) => ({ ...current, [id]: URL.createObjectURL(blob) }));
          }
        })
        .catch(() => {})
        .finally(() => loadingImages.current.delete(id));
    }
  }, [threads, imageUrls]);
  // Provider configuration
  const refreshFreeUsage = () =>
    fetch('/api/free-usage')
      .then((response) => {
        if (response.ok) {
          return response.json();
        } else {
          return null;
        }
      })
      .then((usage) => {
        if (usage) {
          setFreeUsage(usage);
        }
      })
      .catch(() => {});
  const refreshProviderState = async () => {
    const d = await fetch('/api/health').then((r) => r.json());
    setServerKey(Boolean(d.serverKeyConfigured));
    setFreeOnlyMode(Boolean(d.freeOnly));
    setCustomProvider(Boolean(d.compatibleConfigured));
    setDesktopApp(Boolean(d.desktop));
    if (d.compatibleConfigured) {
      const data = await fetch('/api/models')
        .then((r) => r.json())
        .catch(() => ({}));
      if (data.models?.length) {
        setAvailableAnswerModels(data.models);
        setAnswerModel(data.models[0].id);
      }
    } else if (d.freeOnly) {
      refreshFreeUsage();
      setAvailableAnswerModels([{ id: 'openrouter/free', name: 'Automatic · OpenRouter Free' }]);
      setAnswerModel((current) => {
        if (current.endsWith(':free') || current === 'openrouter/free') {
          return current;
        } else {
          return 'openrouter/free';
        }
      });
      const data = await fetch('/api/models')
        .then((r) => r.json())
        .catch(() => ({}));
      if (data.models?.length) {
        setAvailableAnswerModels([
          { id: 'openrouter/free', name: 'Automatic · OpenRouter Free' },
          ...data.models.filter((item) => item.id !== 'openrouter/free'),
        ]);
      }
    } else {
      setAvailableAnswerModels(ANSWER_MODELS);
      setAnswerModel((current) => {
        if (ANSWER_MODELS.some((item) => item.id === current)) {
          return current;
        } else {
          return ANSWER_MODELS[0].id;
        }
      });
    }
  };
  useEffect(() => {
    refreshProviderState().catch(() => {});
    return window.paperlensDesktop?.onOpenProviderSettings((tab) =>
      openSettings(tab || 'providers'),
    );
  }, []);
  useEffect(() => {
    let cancelled = false;
    let objectUrl;
    setSelection(null);
    setDocError('');
    setArticle(null);
    if (!docId || !docs.some((doc) => doc.id === docId)) {
      setPdf(null);
      setPdfFile(null);
      return () => {
        cancelled = true;
      };
    }
    if (docId === 'sample') {
      setPdfFile('/sample-paper.pdf');
      return;
    }
    setPdf(null);
    setPdfFile(null);
    loadLibraryFile(docId)
      .then(async (blob) => {
        if (cancelled) {
          return;
        }
        if (!blob) {
          setDocError('This document is missing from local storage. Please import it again.');
          return;
        }
        if (activeDoc.kind === 'article') {
          const saved = await readArticle(blob);
          if (cancelled) {
            return;
          }
          setArticle(saved);
          setPages(saved.sections.length);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setPdfFile(objectUrl);
      })
      .catch((error) => {
        if (!cancelled) {
          setDocError(error.message || 'Unable to open this document.');
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [docId, pdfRevision]);
  useEffect(() => {
    if (!readerRef.current) {
      return;
    }
    const resize = new ResizeObserver(([entry]) => {
      rememberReaderPosition();
      setPageWidth(Math.max(1, Math.floor(entry.contentRect.width)));
    });
    resize.observe(readerRef.current);
    return () => resize.disconnect();
  }, [rememberReaderPosition]);
  useEffect(() => {
    if (!readerReady || navigationTarget.docId !== docId) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const root = readerRef.current;
      if (
        article &&
        navigationTarget.page === 1 &&
        navigationTarget.yRatio === undefined &&
        evidenceFocus?.docId !== docId
      ) {
        root?.scrollTo({ top: 0 });
        return;
      }
      const target = root?.querySelector(`[data-pdf-page="${navigationTarget.page}"]`);
      if (target) {
        const getNavigationTargetRestore = () => {
          if (navigationTarget.restore) {
            return 0;
          }
          return 16;
        };

        const bounds = (target.querySelector('.pdf-page-frame') || target).getBoundingClientRect();
        root.scrollTo({
          top:
            bounds.top -
            root.getBoundingClientRect().top +
            root.scrollTop +
            bounds.height * (navigationTarget.yRatio || 0) -
            getNavigationTargetRestore(),
          behavior: 'instant',
        });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [navigationTarget, pdf, article, docId]);
  const latestQuestionId = activeThread?.messages.findLast(
    (message) => message.role === 'user',
  )?.id;
  useEffect(() => {
    setAnswerSelection(null);
  }, [docId, threadId, sidebarOpen]);
  useEffect(() => {
    const dismiss = () => {
      const selected = window.getSelection();
      const node = selected?.anchorNode;
      let element;
      if (node?.nodeType === Node.ELEMENT_NODE) {
        element = node;
      } else {
        element = node?.parentElement;
      }
      if (
        !selected?.rangeCount ||
        selected.isCollapsed ||
        !selected.toString().trim() ||
        !readerRef.current?.contains(selected.anchorNode) ||
        !readerRef.current?.contains(selected.focusNode)
      ) {
        setSelection((current) => {
          if (current) {
            return null;
          } else {
            return current;
          }
        });
      }
      if (!selected?.toString().trim() || !element?.closest('.conversation .answer-content')) {
        setAnswerSelection((current) => {
          if (current) {
            return null;
          } else {
            return current;
          }
        });
      }
    };
    document.addEventListener('selectionchange', dismiss);
    return () => document.removeEventListener('selectionchange', dismiss);
  }, []);
  useLayoutEffect(() => {
    const root = conversationRef.current;
    const question =
      latestQuestionId && root?.querySelector(`[data-message-id="${latestQuestionId}"]`);
    if (question) {
      root.scrollTop +=
        question.getBoundingClientRect().top - root.getBoundingClientRect().top - 16;
    }
  }, [latestQuestionId, threadId]);

  useEffect(() => {
    const onKey = (event) => {
      if (
        event.key === 'Escape' &&
        !document.querySelector('[aria-modal="true"],.modal-backdrop')
      ) {
        if (citationPreview) {
          setCitationPreview(null);
          return;
        }
        if (pdfReference) {
          setPdfReference(null);
          return;
        }
      }
      if (event.target.closest?.('.floating-preview')) {
        return;
      }
      const modifier = event.metaKey || event.ctrlKey;
      if (
        modifier &&
        !event.altKey &&
        !document.querySelector('[aria-modal="true"],.modal-backdrop')
      ) {
        const key = event.key.toLowerCase();
        if (
          showingDocument &&
          (key === 'z' || key === 'y') &&
          !event.target.isContentEditable &&
          !event.target.closest?.('input,textarea,select,[role="textbox"]')
        ) {
          event.preventDefault();
          handleHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
          return;
        }
        let tabIndex;
        if (/^[1-9]$/.test(event.key)) {
          tabIndex = Number(event.key) - 1;
        } else {
          tabIndex = -1;
        }
        if (
          tabIndex >= 0 &&
          openTabs[tabIndex] &&
          !event.target.closest?.('input,textarea,select,[contenteditable="true"]')
        ) {
          event.preventDefault();
          openPaper(openTabs[tabIndex]);
          return;
        }
        const direction = zoomShortcut(event);
        if (direction !== null) {
          event.preventDefault();
          changeZoom(direction);
          return;
        }
      }
      if ((event.metaKey || event.ctrlKey) && ['f', 'k'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        if (browsingLibrary) {
          document.querySelector('.library-workspace input')?.focus();
          return;
        }
        if (!showingDocument) {
          return;
        }
        setPaperSearchOpen(true);
        setTimeout(() => document.querySelector('.paper-find input')?.focus(), 0);
      }
      if (event.key === 'Escape') {
        setRegionMode(false);
        setRegionDrag(null);
        regionStart.current = null;
        setAnswerSelection(null);
        setZenMode(false);
        setSelection(null);
        setMenuOpen(false);
        setSettingsOpen(false);
        setShortcutsOpen(false);
        setAnnotationDraft(null);
        setPaperSearchOpen(false);
        if (!importBusy) {
          setAddPaperOpen(false);
        }
      }
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target.closest?.('input,textarea,select,[contenteditable="true"]') ||
        document.querySelector('.modal-backdrop,[role="dialog"]')
      ) {
        return;
      }
      if (!showingDocument) {
        return;
      }
      const actions = {
        j: () => goToPage(page + 1),
        k: () => goToPage(page - 1),
        '/': () => {
          setPaperSearchOpen(true);
          setTimeout(() => document.querySelector('.paper-find input')?.focus(), 0);
        },
        n: () => (selection ? handleSelectionShortcut('Comment') : startBlank('explain')),
        h: () => handleSelectionShortcut('Highlight'),
        '[': () => setLeftOpen((open) => !open),
        ']': () => setSidebarOpen((open) => !open),
        z: () => setZenMode((active) => !active),
        '?': () => setShortcutsOpen(true),
      };
      const shortcut = event.key.toLowerCase();
      if (Object.hasOwn(actions, shortcut)) {
        event.preventDefault();
        if (!event.repeat || !['n', 'h'].includes(shortcut)) actions[shortcut]();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    changeZoom,
    importBusy,
    page,
    pages,
    pdf,
    selection,
    docId,
    openTabs,
    browsingLibrary,
    showingDocument,
    citationPreview,
    pdfReference,
  ]);
  useEffect(() => {
    return window.paperlensDesktop?.onReaderZoom?.((direction) => {
      if (
        [-1, 0, 1].includes(direction) &&
        !document.querySelector('.modal-backdrop,[aria-modal="true"]')
      ) {
        changeZoom(direction);
      }
    });
  }, [changeZoom]);
  // Projects and linked computer folders
  const createProject = (event) => {
    event.preventDefault();
    const name = projectName.trim();
    if (!name) {
      return;
    }
    const project = { id: uid(), name, paperIds: [], notes: '', entries: [] };
    setProjects((current) => [project, ...current]);
    setProjectId(project.id);
    setProjectName('');
    setProjectModalOpen(false);
    setManageProjectId(project.id);
  };
  const toggleProjectPaper = (targetProjectId, paperId) =>
    setProjects((current) =>
      current.map((project) => {
        const paperIds = project.paperIds || [];
        if (project.id === targetProjectId) {
          const getPaperIds = () => {
            if (paperIds.includes(paperId)) {
              return paperIds.filter((id) => id !== paperId);
            }
            return [...paperIds, paperId];
          };

          return {
            ...project,
            paperIds: getPaperIds(),
          };
        }
        return { ...project, paperIds: paperIds.filter((id) => id !== paperId) };
      }),
    );
  const movePaperToFolder = (paperId, targetProjectId = '') =>
    setProjects((current) =>
      current.map((project) => {
        const paperIds = (project.paperIds || []).filter((id) => id !== paperId);
        if (project.id === targetProjectId) {
          return { ...project, paperIds: [...paperIds, paperId] };
        } else {
          return { ...project, paperIds };
        }
      }),
    );
  const toggleTreeFolder = (folderId) =>
    setTreeFolders((current) => ({ ...current, [folderId]: current[folderId] === false }));
  const syncComputerFolder = async (scan) => {
    if (!scan?.folder) {
      return;
    }
    setFolderSources((current) => {
      if (current.some((folder) => folder.id === scan.folder.id)) {
        return current.map((folder) => {
          if (folder.id === scan.folder.id) {
            return scan.folder;
          } else {
            return folder;
          }
        });
      } else {
        return [...current, scan.folder];
      }
    });
    const updates = [];
    for (const file of scan.files || []) {
      const old = libraryDocsRef.current.find((doc) => doc.id === file.id);
      if (old?.sourceModifiedAt === file.modifiedAt) {
        continue;
      }
      const bytes = await window.paperlensDesktop.readLibraryPdf(file.id);
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      await savePdf(file.id, blob);
      updates.push({
        ...(old || {}),
        ...file,
        id: file.id,
        kind: 'paper',
        addedAt: old?.addedAt || Date.now(),
        status: old?.status || 'unread',
        sourceFolderId: scan.folder.id,
        sourceFolderName: scan.folder.name,
        sourceRelativePath: file.relativePath,
        sourceModifiedAt: file.modifiedAt,
      });
      paperTextCache.current.delete(file.id);
      paperRefsCache.current.delete(file.id);
    }
    if (updates.length) {
      const updateById = new Map(updates.map((doc) => [doc.id, doc]));
      const merged = [
        ...updateById.values(),
        ...libraryDocsRef.current.filter((doc) => !updateById.has(doc.id)),
      ];
      libraryDocsRef.current = merged;
      setDocs((current) => [
        ...updateById.values(),
        ...current.filter((doc) => !updateById.has(doc.id)),
      ]);
      if (updates.some((doc) => doc.id === currentDocId.current)) {
        setPdfRevision((value) => value + 1);
      }
    }
  };
  const addComputerFolder = async () => {
    if (!window.paperlensDesktop?.chooseLibraryFolder || folderSyncLock.current) {
      return;
    }
    folderSyncLock.current = true;
    setFolderSyncBusy(true);
    setFolderSyncError('');
    try {
      const scan = await window.paperlensDesktop.chooseLibraryFolder();
      if (scan) {
        await syncComputerFolder(scan);
      }
    } catch (error) {
      setFolderSyncError(error.message || 'Could not add this folder.');
    } finally {
      folderSyncLock.current = false;
      setFolderSyncBusy(false);
    }
  };
  const refreshComputerFolder = async (folderId) => {
    if (!window.paperlensDesktop?.scanLibraryFolder || folderSyncLock.current) {
      return;
    }
    folderSyncLock.current = true;
    setFolderSyncBusy(true);
    setFolderSyncError('');
    try {
      await syncComputerFolder(await window.paperlensDesktop.scanLibraryFolder(folderId));
    } catch (error) {
      setFolderSyncError(error.message || 'Could not scan this folder.');
    } finally {
      folderSyncLock.current = false;
      setFolderSyncBusy(false);
    }
  };
  useEffect(() => {
    if (!window.paperlensDesktop?.scanLibraryFolders) {
      return undefined;
    }
    let mounted = true;
    const refresh = async () => {
      if (folderSyncLock.current) {
        return;
      }
      folderSyncLock.current = true;
      setFolderSyncBusy(true);
      try {
        const scans = await window.paperlensDesktop.scanLibraryFolders();
        for (const scan of scans) {
          if (!mounted) {
            return;
          }
          await syncComputerFolder(scan);
        }
        if (mounted) {
          setFolderSyncError('');
        }
      } catch (error) {
        if (mounted) {
          setFolderSyncError(error.message || 'Could not refresh computer folders.');
        }
      } finally {
        folderSyncLock.current = false;
        if (mounted) {
          setFolderSyncBusy(false);
        }
      }
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      mounted = false;
      window.removeEventListener('focus', refresh);
    };
  }, []);
  const forgetComputerFolder = async (folderId) => {
    try {
      await window.paperlensDesktop.removeLibraryFolder(folderId);
      setFolderSources((current) => current.filter((folder) => folder.id !== folderId));
      setDocs((current) =>
        current.map((doc) => {
          if (doc.sourceFolderId === folderId) {
            return (({
              sourceFolderId,
              sourceFolderName,
              sourceRelativePath,
              sourceModifiedAt,
              ...rest
            }) => rest)(doc);
          } else {
            return doc;
          }
        }),
      );
    } catch (error) {
      setFolderSyncError(error.message || 'Could not remove this folder link.');
    }
  };
  const updateProjectNotes = (targetProjectId, notes) =>
    setProjects((current) =>
      current.map((project) => {
        if (project.id === targetProjectId) {
          return { ...project, notes };
        } else {
          return project;
        }
      }),
    );
  const saveAnswerToNotes = async (message, thread) => {
    const targetId = noteProjectByMessage[message.id] || projectId;
    if (
      !targetId ||
      noteSaving[message.id] ||
      projects
        .find((project) => project.id === targetId)
        ?.entries?.some((entry) => entry.messageId === message.id)
    ) {
      return;
    }
    const index = thread.messages.findIndex((item) => item.id === message.id);
    const question =
      thread.messages
        .slice(0, index)
        .reverse()
        .find((item) => item.role === 'user')?.content || thread.title;
    setNoteSaving((current) => ({ ...current, [message.id]: true }));
    setNoteErrors((current) => ({ ...current, [message.id]: '' }));
    try {
      const response = await fetch('/api/notes/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          model: answerModel,
          answer: message.content,
          question,
          paper: docs.find((doc) => doc.id === thread.docId)?.name || 'Paper',
          page: thread.page,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.summary) {
        throw new Error(result.error || 'Could not shorten the answer.');
      }
      const entry = {
        id: uid(),
        messageId: message.id,
        paperId: thread.docId,
        question,
        summary: result.summary,
        page: thread.page,
        savedAt: Date.now(),
      };
      setProjects((current) =>
        current.map((project) => {
          if (project.id === targetId) {
            return {
              ...project,
              paperIds: [...new Set([...(project.paperIds || []), thread.docId])],
              entries: [...(project.entries || []), entry],
            };
          } else {
            return {
              ...project,
              paperIds: (project.paperIds || []).filter((id) => id !== thread.docId),
            };
          }
        }),
      );
      setProjectId(targetId);
      setSidebarSections((current) => ({
        ...current,
        projects: true,
        notes: true,
        savedAnswers: true,
      }));
      setLeftOpen(true);
    } catch (error) {
      setNoteErrors((current) => ({
        ...current,
        [message.id]: error.message || 'Could not save this note.',
      }));
    } finally {
      if (freeOnlyMode) {
        refreshFreeUsage();
      }
      setNoteSaving((current) => ({ ...current, [message.id]: false }));
    }
  };
  const downloadProjectReadme = (project) => {
    const blob = new Blob([projectReadme(project, docs)], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, 'README.md');
  };
  const shareProject = async () => {
    if (!activeProject || backupBusy) {
      return;
    }
    setBackupBusy(true);
    setBackupError('');
    try {
      const { createProjectExport } = await import('./libraryBackup.js');
      const ids = new Set(activeProject.paperIds || []);
      const projectDocs = docs.filter((doc) => ids.has(doc.id));
      const papers = [];
      for (const doc of projectDocs) {
        let blob;
        if (doc.id === SAMPLE.id) {
          blob = await fetch('/sample-paper.pdf').then((response) => response.blob());
        } else {
          blob = await getPdf(doc.id);
        }
        if (!blob && doc.id === GUIDE_PAPER.id) {
          const response = await fetch('/scaling-inherently-interpretable-language-models.pdf');
          if (response.ok) {
            blob = await response.blob();
          }
        }
        if (!blob) {
          throw new Error(`The saved document for ${doc.name} is missing.`);
        }
        papers.push({ id: doc.id, blob });
      }
      const sharedProject = {
        ...activeProject,
        paperIds: projectDocs.map((doc) => doc.id),
        entries: (activeProject.entries || []).map(({ messageId, ...entry }) => entry),
        readme: projectReadme(activeProject, projectDocs),
      };
      const state = {
        'paperlens:docs': JSON.stringify(projectDocs),
        'paperlens:projects': JSON.stringify([sharedProject]),
        'paperlens:annotations': JSON.stringify(annotations.filter((item) => ids.has(item.docId))),
      };
      const bundle = await createProjectExport(state, papers, sharedProject);
      downloadBlob(bundle, `${activeProject.name.replace(/[^a-z0-9_-]+/gi, '-')}-project.zip`);
    } catch (error) {
      setBackupError(error.message || 'Could not export this project.');
    } finally {
      setBackupBusy(false);
    }
  };

  // Document tabs and imports
  const openPaper = (id) => {
    setWorkspaceView('reader');
    const getActiveThreadProjectIdProjectsFind = () => {
      if (
        activeThread?.projectId &&
        projects.find((project) => project.id === activeThread.projectId)?.paperIds?.includes(id)
      ) {
        return activeThread.id;
      }
      return saved.threadId || null;
    };

    setOpenTabs((current) => {
      if (current.includes(id)) {
        return current;
      } else {
        return [...current, id];
      }
    });
    if (id === docId) {
      return;
    }
    const position = captureReadingPosition(readerRef.current);
    if (position) {
      readingState.current[docId] = { ...readingState.current[docId], position };
    }
    readingState.current[docId] = {
      ...readingState.current[docId],
      page,
      zoom,
      threadId,
      composer,
      mode,
      draftSelection,
    };
    const saved = readingState.current[id] || {};
    currentDocId.current = id;
    setPdf(null);
    setArticle(null);
    setPdfFile(null);
    setPages(1);
    setDocId(id);
    setPage(saved.position?.page || saved.page || 1);
    setZoom(saved.zoom || 1);
    setThreadId(getActiveThreadProjectIdProjectsFind());
    setComposer(saved.composer || '');
    setMode(saved.mode || 'explain');
    setNavigationTarget({
      docId: id,
      page: saved.page || 1,
      ...saved.position,
      restore: true,
      stamp: Date.now(),
    });
    setSearchMatches([]);
    setPaperSearch('');
    pendingSearchJump.current = null;
    searchRequest.current++;
    setDraftSelection(saved.draftSelection || null);
    setSelection(null);
    setMenuOpen(false);
    setPaperSearchOpen(false);
    if (readerRef.current) {
      readerRef.current.scrollTop = 0;
    }
  };

  const closeTab = (id) => {
    const remaining = openTabs.filter((tab) => tab !== id);
    if (!remaining.length) {
      setWorkspaceView('reader');
    }
    if (docId === id) {
      if (remaining.length) {
        openPaper(remaining[Math.min(openTabs.indexOf(id), remaining.length - 1)]);
      } else {
        currentDocId.current = '';
        setDocId('');
        setPdf(null);
        setArticle(null);
        setPdfFile(null);
        setThreadId(null);
        setSelection(null);
        setDraftSelection(null);
      }
    }
    setOpenTabs(remaining);
  };

  const closeAllTabs = () => {
    setWorkspaceView('reader');
    readingState.current[docId] = {
      ...readingState.current[docId],
      page,
      zoom,
      threadId,
      composer,
      mode,
      draftSelection,
    };
    currentDocId.current = '';
    setDocId('');
    setOpenTabs([]);
    setPdf(null);
    setArticle(null);
    setPdfFile(null);
    setThreadId(null);
    setSelection(null);
    setDraftSelection(null);
    setComposer('');
  };

  const reorderTab = (source, target) => {
    if (!source || source === target) {
      return;
    }
    setOpenTabs((current) => {
      const from = current.indexOf(source),
        to = current.indexOf(target);
      if (from < 0 || to < 0) {
        return current;
      }
      const next = [...current];
      next.splice(from, 1);
      next.splice(to, 0, source);
      return next;
    });
  };

  const importPaper = async (event) => {
    event.preventDefault();
    if (!arxivInput.trim() || importBusy) {
      return;
    }
    setImportBusy(true);
    setImportError('');
    try {
      if (importKind === 'article') {
        const response = await fetch('/api/articles/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: arxivInput.trim() }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Could not import this article.');
        }
        const doc = data.document;
        await savePdf(doc.id, articleBlob(data.article));
        paperTextCache.current.delete(doc.id);
        paperRefsCache.current.delete(doc.id);
        setDocs((current) => [
          { ...doc, status: current.find((item) => item.id === doc.id)?.status || doc.status },
          ...current.filter((item) => item.id !== doc.id),
        ]);
        if (projectId) {
          movePaperToFolder(doc.id, projectId);
        }
        if (doc.id === docId) {
          setPdfRevision((revision) => revision + 1);
        }
        openPaper(doc.id);
        setLibraryKind('all');
        setLibraryStatus('all');
        setAddPaperOpen(false);
        setArxivInput('');
        return;
      }
      const response = await fetch('/api/arxiv/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: arxivInput.trim() }),
      });
      if (!response.ok) {
        throw new Error((await response.json()).error || 'Could not import this paper.');
      }
      const paper = JSON.parse(decodeURIComponent(response.headers.get('X-Paper-Metadata')));
      if (response.headers.get('X-PaperLens-PDF') !== 'PPL1') {
        throw new Error(
          'The local app returned an unsupported PDF response. Restart PaperReader and try again.',
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (
        bytes.length < 9 ||
        String.fromCharCode(...bytes.subarray(0, 4)) !== 'PPL1' ||
        String.fromCharCode(...bytes.subarray(4, 9)) !== '%PDF-'
      ) {
        throw new Error('The downloaded paper is not a readable PDF.');
      }
      const blob = new Blob([bytes.subarray(4)], { type: 'application/pdf' });
      await savePdf(paper.id, blob);
      paper.kind = 'paper';
      paper.addedAt = Date.now();
      paper.status = docs.find((doc) => doc.id === paper.id)?.status || 'unread';
      paperTextCache.current.delete(paper.id);
      setDocs((current) => [paper, ...current.filter((doc) => doc.id !== paper.id)]);
      if (projectId) {
        movePaperToFolder(paper.id, projectId);
      }
      if (paper.id === docId) {
        setPdfRevision((revision) => revision + 1);
      }
      openPaper(paper.id);
      setAddPaperOpen(false);
      setArxivInput('');
    } catch (error) {
      setImportError(error.message || 'Could not save this paper.');
    } finally {
      setImportBusy(false);
    }
  };

  const importWebpageFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || importBusy) {
      return;
    }
    if (file.size > 5_000_000) {
      setImportError('Saved HTML files must be smaller than 5 MB.');
      return;
    }
    setImportBusy(true);
    setImportError('');
    try {
      const getUrl = () => {
        if (/^https?:\/\//i.test(arxivInput.trim())) {
          return arxivInput.trim();
        }
        return '';
      };

      const response = await fetch('/api/articles/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          html: await file.text(),
          filename: file.name,
          url: getUrl(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not load this saved webpage.');
      }
      await savePdf(data.document.id, articleBlob(data.article));
      paperTextCache.current.delete(data.document.id);
      paperRefsCache.current.delete(data.document.id);
      setDocs((current) => [
        data.document,
        ...current.filter((doc) => doc.id !== data.document.id),
      ]);
      if (projectId) {
        movePaperToFolder(data.document.id, projectId);
      }
      if (data.document.id === docId) {
        setPdfRevision((value) => value + 1);
      }
      openPaper(data.document.id);
      setLibraryKind('all');
      setLibraryStatus('all');
      setAddPaperOpen(false);
      setArxivInput('');
    } catch (error) {
      setImportError(error.message);
    } finally {
      setImportBusy(false);
    }
  };

  const handleUpload = async (event) => {
    const files = [...(event.target.files || [])].filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (!files.length) {
      return;
    }
    const next = [];
    try {
      for (const file of files) {
        const id = uid();
        await savePdf(id, file);
        next.push({
          id,
          kind: 'paper',
          addedAt: Date.now(),
          status: 'unread',
          name: file.name.replace(/\.pdf$/i, ''),
          subtitle: `${(file.size / 1024 / 1024).toFixed(1)} MB · PDF`,
          added: new Date().toLocaleDateString(),
        });
      }
    } catch {
      setImportError('Could not save this PDF. Your browser may be out of storage.');
      event.target.value = '';
      return;
    }
    setDocs((current) => [...next, ...current]);
    if (projectId) {
      next.forEach((doc) => movePaperToFolder(doc.id, projectId));
    }
    setOpenTabs((current) => [...new Set([...current, ...next.map((doc) => doc.id)])]);
    openPaper(next[0].id);
    setAddPaperOpen(false);
    event.target.value = '';
  };

  // Passage selection and image attachments
  useLayoutEffect(() => {
    const menu = selectionMenuRef.current;
    const reader = readerRef.current;
    const selected = window.getSelection();
    if (!menu || !reader || !selected?.rangeCount) return;
    const range = selected.getRangeAt(0);
    const position = () => {
      const rect = range.getBoundingClientRect();
      const bounds = reader.getBoundingClientRect();
      const { width, height } = menu.getBoundingClientRect();
      const gap = 10;
      const maxLeft = window.innerWidth - width - gap;
      const maxTop = window.innerHeight - height - gap;
      const backward = selected.direction === 'backward';
      const endpoint = range.cloneRange();
      endpoint.collapse(backward);
      const focus = endpoint.getClientRects()[0];
      let left = (focus?.left ?? (backward ? rect.left : rect.right)) - width / 2;
      let top =
        backward && rect.top >= height + 2 * gap ? rect.top - height - gap : rect.bottom + gap;
      if (top > maxTop) {
        const above = rect.top - height - gap;
        if (above >= gap) {
          top = above;
        } else if (rect.right + gap <= maxLeft || rect.left >= width + 2 * gap) {
          left = rect.right + gap <= maxLeft ? rect.right + gap : rect.left - width - gap;
          top = rect.top;
        } else if (rect.top > window.innerHeight - rect.bottom) {
          top = above;
        }
      }
      menu.style.visibility =
        rect.bottom < bounds.top || rect.top > bounds.bottom ? 'hidden' : 'visible';
      menu.style.left = `${Math.max(gap, Math.min(left, maxLeft))}px`;
      menu.style.top = `${Math.max(gap, Math.min(top, maxTop))}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    observer.observe(reader);
    reader.addEventListener('scroll', position);
    return () => {
      observer.disconnect();
      reader.removeEventListener('scroll', position);
    };
  }, [selection, showingDocument]);

  const captureSelection = useCallback(
    (event) => {
      if (regionMode) {
        return;
      }
      const selected = window.getSelection();
      if (
        !selected?.rangeCount ||
        selected.isCollapsed ||
        !readerRef.current?.contains(selected.anchorNode) ||
        !readerRef.current?.contains(selected.focusNode) ||
        !selected.toString().trim()
      ) {
        setSelection(null);
        return;
      }
      if (event.type === 'mouseup' && !event.altKey) snapSelection(selected);
      const text = selected.toString().replace(/\s+/g, ' ').trim();
      if (!text) {
        setSelection(null);
        return;
      }
      clearTimeout(annotationHoverTimer.current);
      setHoveredAnnotation(null);
      setAnswerSelection(null);
      const range = selected.getRangeAt(0);
      const start = range.startContainer;
      const pageElement = start.parentElement?.closest('[data-pdf-page]');
      const sourcePage = Number(pageElement?.dataset.pdfPage) || page;
      setSelection({
        text: text.slice(0, 1800),
        page: sourcePage,
        ...selectionGeometry(range, pageElement),
      });
    },
    [page, regionMode],
  );

  const captureAnswerSelection = () => {
    const getStartNodeTypeNodeELEMENTNODE = () => {
      if (start.nodeType === Node.ELEMENT_NODE) {
        return start;
      }
      return start.parentElement;
    };

    const getRectTop = () => {
      if (rect.top > 52) {
        return rect.top - 44;
      }
      return rect.bottom + 8;
    };

    const selected = window.getSelection();
    const text = selected?.toString().trim();
    if (!text || !selected.rangeCount) {
      setAnswerSelection(null);
      return;
    }
    const range = selected.getRangeAt(0);
    const start = range.startContainer;
    const answer = getStartNodeTypeNodeELEMENTNODE()?.closest('.answer-content');
    if (
      !answer ||
      !conversationRef.current?.contains(answer) ||
      !answer.contains(range.endContainer)
    ) {
      setAnswerSelection(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const bounds = conversationRef.current.getBoundingClientRect();
    if (rect.bottom < bounds.top || rect.top > bounds.bottom) {
      setAnswerSelection(null);
      return;
    }
    setSelection(null);
    setAnswerSelection({
      text,
      x: Math.max(8, Math.min(rect.left, window.innerWidth - 142)),
      y: Math.max(8, Math.min(getRectTop(), window.innerHeight - 48)),
    });
  };
  const addAnswerToChat = () => {
    if (!answerSelection) {
      return;
    }
    const quote = answerSelection.text
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    setComposer((current) => {
      const getCurrentTrim = () => {
        if (current.trim()) {
          return '\n\n';
        }
        return '';
      };
      return `${current.trimEnd()}${getCurrentTrim()}${quote}\n\n`;
    });
    setAnswerSelection(null);
    window.getSelection()?.removeAllRanges();
    requestAnimationFrame(() => {
      const input = textareaRef.current;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    });
  };

  const startRegion = (event) => {
    if (!regionMode || event.button !== 0) {
      return;
    }
    const frame = event.target.closest?.('.react-pdf__Page');
    const pageBlock = frame?.closest('[data-pdf-page]');
    const bounds = frame?.getBoundingClientRect();
    if (!frame || !pageBlock || !bounds) {
      return;
    }
    event.preventDefault();
    window.getSelection()?.removeAllRanges();
    event.currentTarget.setPointerCapture(event.pointerId);
    regionStart.current = {
      bounds,
      page: Number(pageBlock.dataset.pdfPage),
      x: event.clientX,
      y: event.clientY,
    };
    setRegionDrag({ left: event.clientX, top: event.clientY, width: 0, height: 0 });
  };
  const moveRegion = (event) => {
    const start = regionStart.current;
    if (!start) {
      return;
    }
    const left = Math.min(start.x, event.clientX),
      top = Math.min(start.y, event.clientY);
    setRegionDrag({
      left,
      top,
      width: Math.abs(event.clientX - start.x),
      height: Math.abs(event.clientY - start.y),
    });
  };
  const finishRegion = (event) => {
    const start = regionStart.current;
    if (!start) {
      return;
    }
    regionStart.current = null;
    setRegionDrag(null);
    setRegionMode(false);
    const x = Math.max(0, Math.min(start.x, event.clientX) - start.bounds.left);
    const y = Math.max(0, Math.min(start.y, event.clientY) - start.bounds.top);
    const right = Math.min(
      start.bounds.width,
      Math.max(start.x, event.clientX) - start.bounds.left,
    );
    const bottom = Math.min(
      start.bounds.height,
      Math.max(start.y, event.clientY) - start.bounds.top,
    );
    if (right - x < 8 || bottom - y < 8) {
      return;
    }
    setShowAnnotationAI(false);
    setAnnotationDraft({
      docId,
      page: start.page,
      text: 'Figure or table region',
      rects: [
        {
          x: x / start.bounds.width,
          y: y / start.bounds.height,
          w: (right - x) / start.bounds.width,
          h: (bottom - y) / start.bounds.height,
        },
      ],
      note: '',
      color: highlightColor(),
      kind: 'Region',
      tags: [],
    });
    setAnnotationProjectId(projectId || '');
  };

  async function loadLibraryFile(targetId) {
    let blob;
    if (targetId === 'sample') {
      blob = await fetch('/sample-paper.pdf').then((response) => response.blob());
    } else {
      blob = await getPdf(targetId);
    }
    if (!blob && targetId === GUIDE_PAPER.id) {
      const response = await fetch('/scaling-inherently-interpretable-language-models.pdf');
      if (response.ok) {
        blob = await response.blob();
        await savePdf(targetId, blob);
      }
    }
    return blob;
  }

  const pageContextFor = async (targetId, { keepInMemory = true } = {}) => {
    if (paperTextCache.current.has(targetId)) {
      return paperTextCache.current.get(targetId);
    }
    const extraction = (async () => {
      const blob = await loadLibraryFile(targetId);
      if (!blob) {
        throw new Error('A project document is missing from local storage.');
      }
      if (docs.find((doc) => doc.id === targetId)?.kind === 'article') {
        return (await readArticle(blob)).sections.map((section) => ({
          page: section.page,
          text: section.text,
        }));
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const fingerprint = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        (byte) => byte.toString(16).padStart(2, '0'),
      ).join('');
      const version = `pdf-text-v1:${pdfjs.version}`;
      const saved = await getPaperText(targetId).catch(() => null);
      if (saved?.fingerprint === fingerprint && saved.version === version) {
        return saved.pages;
      }
      // A separate PDF instance lets extraction finish while the reader changes tabs.
      const document = await pdfjs.getDocument({ data: bytes }).promise;
      try {
        const extracted = [];
        for (let n = 1; n <= Math.min(document.numPages, 400); n++) {
          const p = await document.getPage(n);
          const content = await p.getTextContent();
          extracted.push({
            page: n,
            text: content.items
              .map((item) => {
                const getItemHasEOL = () => {
                  if (item.hasEOL) {
                    return '\n';
                  }
                  return ' ';
                };
                return `${item.str}${getItemHasEOL()}`;
              })
              .join('')
              .slice(0, 18000),
          });
        }
        await savePaperText(targetId, { fingerprint, version, pages: extracted }).catch(() => {});
        return extracted;
      } finally {
        await document.destroy();
      }
    })();
    if (keepInMemory) {
      paperTextCache.current.set(targetId, extraction);
    }
    try {
      return await extraction;
    } catch (error) {
      if (paperTextCache.current.get(targetId) === extraction) {
        paperTextCache.current.delete(targetId);
      }
      throw error;
    }
  };
  const pageContext = () => pageContextFor(docId);

  useEffect(() => {
    if (!readerReady) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const contextPages = await pageContextFor(docId);
        if (cancelled) {
          return;
        }
        const response = await fetch('/api/papers/index', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ docId, contextPages }),
        });
        if (!response.ok || cancelled) {
          return;
        }
        const data = await response.json();
        if (!cancelled) {
          paperRefsCache.current.set(docId, { ref: data.paperRef, pages: contextPages });
        }
      } catch {
        /* A question can retry preparation; background caching must not interrupt reading. */
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [docId, pdf, article]);

  const addImages = (files) => {
    const candidates = [...files].filter((file) => file.type.startsWith('image/'));
    if (!candidates.length) {
      return;
    }
    const accepted = candidates.filter(
      (file) =>
        ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) && file.size <= 3_000_000,
    );
    if (accepted.length !== candidates.length) {
      setAttachmentError('Use PNG, JPEG, or WebP images smaller than 3 MB each.');
    } else {
      setAttachmentError('');
    }
    if (accepted.length > Math.max(0, 3 - attachments.length)) {
      setAttachmentError('Attach up to three images per question.');
    }
    setAttachments((current) => {
      const room = Math.max(0, 3 - current.length);
      return [
        ...current,
        ...accepted
          .slice(0, room)
          .map((blob) => ({ id: uid(), blob, url: URL.createObjectURL(blob) })),
      ];
    });
  };
  const removeAttachment = (id) =>
    setAttachments((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed) {
        URL.revokeObjectURL(removed.url);
      }
      return current.filter((item) => item.id !== id);
    });
  const pasteImage = (event) => {
    const files = [...(event.clipboardData?.files || [])].filter((file) =>
      file.type.startsWith('image/'),
    );
    if (!files.length) {
      return;
    }
    event.preventDefault();
    addImages(files);
    const text = event.clipboardData.getData('text/plain');
    if (text) {
      setComposer((current) => {
        const getCurrentCurrentEndsWith = () => {
          if (current && !current.endsWith(' ')) {
            return ' ';
          }
          return '';
        };
        return `${current}${getCurrentCurrentEndsWith()}${text}`;
      });
    }
  };
  const attachCurrentPage = async () => {
    if (!pdf || pageImageBusy) {
      return;
    }
    setPageImageBusy(true);
    setAttachmentError('');
    try {
      const source = await pdf.getPage(page);
      const first = source.getViewport({ scale: 1 });
      const viewport = source.getViewport({
        scale: Math.min(2, 1800 / Math.max(first.width, first.height)),
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await source.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        throw new Error('Could not capture this page.');
      }
      addImages([new File([blob], `paper-page-${page}.png`, { type: 'image/png' })]);
    } catch (error) {
      setAttachmentError(error.message || 'Could not attach this PDF page.');
    } finally {
      setPageImageBusy(false);
    }
  };

  // Questions, streamed answers, and thread actions
  const sendAsk = async ({
    newMode = mode,
    question = composer.trim(),
    anchor = draftSelection || selection,
    existingThread = activeThread,
    imageAttachments = attachments,
  } = {}) => {
    const getImageAttachments = () => {
      if (imageAttachments.length) {
        return 'Explain this image in the context of the paper.';
      }
      return '';
    };

    if (existingThread?.busy) {
      return;
    }
    const selectedText = anchor?.text || existingThread?.selection || '';
    const anchorPage = anchor?.page || existingThread?.page || page;
    const prompt = question.trim() || getImageAttachments();
    if (!prompt) {
      textareaRef.current?.focus();
      return;
    }
    const id = existingThread?.id || uid();
    const scopeId = questionProjectId(existingThread, askProject, projectId);
    const scopeProject = projects.find((project) => project.id === scopeId);
    const previous = existingThread?.messages || [];
    const turn = {
      id: uid(),
      role: 'user',
      content: prompt,
      imageIds: imageAttachments.map((item) => item.id),
      at: Date.now(),
    };
    let title;
    if (selectedText) {
      title = ellipsis(selectedText, 45);
    } else {
      title = ellipsis(prompt, 45);
    }
    if (!existingThread) {
      setThreads((current) => [
        {
          id,
          docId,
          projectId: scopeProject?.id || '',
          mode: newMode,
          title,
          selection: selectedText,
          page: anchorPage,
          createdAt: Date.now(),
          messages: [turn],
          busy: true,
          partial: '',
          stage: 'Preparing paper',
        },
        ...current,
      ]);
    } else {
      setThreads((current) =>
        current.map((t) => {
          if (t.id === id) {
            return {
              ...t,
              messages: [...t.messages, turn],
              busy: true,
              partial: '',
              stage: 'Preparing paper',
            };
          } else {
            return t;
          }
        }),
      );
    }
    setThreadId(id);
    setZenMode(false);
    setSidebarOpen(true);
    setSelection(null);
    setDraftSelection(null);
    setComposer('');
    setMenuOpen(false);
    setAttachments([]);
    setAttachmentError('');
    if (imageAttachments.length) {
      setImageUrls((current) => ({
        ...current,
        ...Object.fromEntries(imageAttachments.map((item) => [item.id, item.url])),
      }));
    }
    window.getSelection()?.removeAllRanges();
    if (!hasKey) {
      openSettings('providers');
      setThreads((current) =>
        current.map((t) => {
          if (t.id === id) {
            return {
              ...t,
              busy: false,
              messages: [
                ...t.messages,
                {
                  id: uid(),
                  role: 'error',
                  content:
                    'Configure an API key in Settings or in the server .env file, then ask again.',
                },
              ],
            };
          } else {
            return t;
          }
        }),
      );
      return;
    }
    const controller = new AbortController();
    askControllers.current.set(id, controller);
    let partial = '',
      lastPaint = 0;
    try {
      const clientStarted = performance.now();
      const imagePreparationStarted = performance.now();
      for (const item of imageAttachments) {
        await saveImage(item.id, item.blob);
      }
      let imageIds;
      if (imageAttachments.length) {
        imageIds = imageAttachments.map((item) => item.id);
      } else {
        imageIds =
          [...previous].reverse().find((message) => message.imageIds?.length)?.imageIds || [];
      }
      const images = await Promise.all(
        imageIds.map(async (imageId) => {
          const blob =
            imageAttachments.find((item) => item.id === imageId)?.blob || (await getImage(imageId));
          if (!blob) {
            throw new Error(
              'The image from this doubt is no longer available. Please attach it again.',
            );
          }
          return imageDataUrl(blob);
        }),
      );
      const imagePreparationMs = Math.round(performance.now() - imagePreparationStarted);
      const pdfPreparationStarted = performance.now();
      let projectPapers;
      if (scopeProject) {
        projectPapers = await Promise.all(
          (scopeProject.paperIds || []).map(async (paperId) => ({
            docId: paperId,
            title: docs.find((doc) => doc.id === paperId)?.name || 'Document',
            contextPages: await pageContextFor(paperId),
          })),
        );
      } else {
        projectPapers = null;
      }
      if (scopeProject && !projectPapers.length) {
        throw new Error('Add papers to this project before asking across it.');
      }
      let contextPages;
      if (scopeProject) {
        contextPages = [];
      } else {
        contextPages = await pageContext();
      }
      const pdfPreparationMs = Math.round(performance.now() - pdfPreparationStarted);
      const requestStarted = performance.now();
      controller.signal.throwIfAborted();
      const data = await askWithPaperCache(
        {
          stream: true,
          answerDepth,
          providerPriority,
          groqModel,
          documentType: activeDoc.kind,
          key,
          question: prompt,
          selection: selectedText,
          images,
          mode: newMode,
          model: answerModel,
          docId,
          title: activeDoc.name,
          page: anchorPage,
          contextPages,
          projectPapers,
          history: previous
            .filter((m) => m.role !== 'error')
            .map((m) => ({ role: m.role, content: m.content })),
        },
        paperRefsCache.current,
        fetch,
        {
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'reset') {
              partial = '';
            }
            if (event.type === 'token') {
              partial += event.token;
            }
            const now = performance.now();
            if (event.type !== 'token' || now - lastPaint > 50) {
              lastPaint = now;
              const content = partial;
              setStreamViews((current) => {
                const getStage = () => {
                  if (event.type === 'stage') {
                    return event.stage;
                  }
                  return current[id]?.stage;
                };
                return {
                  ...current,
                  [id]: {
                    partial: content,
                    stage: getStage(),
                  },
                };
              });
            }
          },
        },
      );
      const roundTripMs = Math.round(performance.now() - requestStarted);
      const timings = {
        ...data.timings,
        client: {
          'Image preparation': imagePreparationMs,
          'PDF text preparation': pdfPreparationMs,
          'API round trip': roundTripMs,
          'Client total': Math.round(performance.now() - clientStarted),
        },
      };
      setThreads((current) =>
        current.map((t) => {
          if (t.id === id) {
            return {
              ...t,
              busy: false,
              partial: '',
              stage: '',
              messages: [
                ...t.messages,
                {
                  id: uid(),
                  role: 'assistant',
                  content: data.answer,
                  agents: data.agents,
                  sources: data.sources,
                  evidence: data.evidence,
                  paperPages: data.paperPages,
                  plan: data.plan,
                  retrieval: data.retrieval,
                  timings,
                  model: data.model,
                  provider: data.provider,
                  modelName: data.modelName,
                  freeOnly: data.freeOnly,
                  modelSwitch: data.modelSwitch,
                  at: Date.now(),
                },
              ],
            };
          } else {
            return t;
          }
        }),
      );
    } catch (error) {
      setThreads((current) =>
        current.map((t) => {
          if (t.id === id) {
            const getControllerSignalAbortedPartial = () => {
              if (controller.signal.aborted && partial) {
                return [
                  {
                    id: uid(),
                    role: 'assistant',
                    content: `${partial}\n\n*Stopped — incomplete answer; source references have not been checked.*`,
                    at: Date.now(),
                  },
                ];
              }
              return [];
            };
            const getContent = () => {
              if (controller.signal.aborted) {
                return 'Stopped.';
              }
              return error.message;
            };

            return {
              ...t,
              busy: false,
              partial: '',
              stage: '',
              messages: [
                ...t.messages,
                ...getControllerSignalAbortedPartial(),
                {
                  id: uid(),
                  role: 'error',
                  content: getContent(),
                },
              ],
            };
          } else {
            return t;
          }
        }),
      );
    } finally {
      askControllers.current.delete(id);
      setStreamViews((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      if (freeOnlyMode) {
        refreshFreeUsage();
      }
    }
  };

  const selectWebpagePassage = ({ text, anchor, action }) => {
    const normalize = (value) => value.toLowerCase().replace(/\s+/g, ' ').trim();
    const section = article.sections.find((section) =>
      normalize(section.text).includes(normalize(text).slice(0, 120)),
    );
    const passage = { text, page: section?.page || page, anchor, native: true };
    if (action === 'highlight' || action === 'annotate') {
      startAnnotation(action === 'highlight' ? 'Highlight' : 'Comment', passage);
    } else if (action === 'ask' || Object.hasOwn(MODES, action)) {
      startMode(action, passage);
    }
  };

  const startMode = (action, passage = selection, question) => {
    const selectedMode = action === 'ask' ? 'explain' : action;
    const prompt = question ?? getDefaultPrompt(selectedMode, defaultPrompts);
    setDraftSelection(passage);
    setMode(selectedMode);
    if (selectedMode === 'search' || selectedMode === 'literature') setAnswerDepth('deep');
    setThreadId(null);
    setComposer(prompt);
    setZenMode(false);
    setSidebarOpen(true);
    setSelection(null);
    setMenuOpen(false);
    window.getSelection()?.removeAllRanges();
    setTimeout(() => {
      textareaRef.current?.focus();
      if (question !== undefined)
        textareaRef.current?.setSelectionRange(prompt.length, prompt.length);
      else textareaRef.current?.select();
    }, 30);
  };
  const startBlank = (selectedMode) => {
    setZenMode(false);
    setMode(selectedMode);
    if (selectedMode === 'search' || selectedMode === 'literature') setAnswerDepth('deep');
    setThreadId(null);
    setDraftSelection(null);
    setComposer('');
    setSidebarOpen(true);
    setMenuOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 30);
  };
  const jumpToThread = (thread) => {
    doubtDrafts.current[`${docId}:${threadId || 'new'}`] = composer;
    setComposer(doubtDrafts.current[`${docId}:${thread.id}`] || '');
    setThreadId(thread.id);
    setDraftSelection(null);
    setMode(thread.mode);
    goToPage(thread.page || 1);
    setSidebarOpen(true);
    setSelection(null);
  };
  const discardImages = (ids) => {
    const imageIds = new Set(ids);
    for (const imageId of imageIds) {
      deleteImage(imageId).catch(() => {});
      if (imageUrls[imageId]) {
        URL.revokeObjectURL(imageUrls[imageId]);
      }
    }
    setImageUrls((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !imageIds.has(id))),
    );
  };
  const removeThread = (id) => {
    askControllers.current.get(id)?.abort();
    discardImages(
      threads
        .find((thread) => thread.id === id)
        ?.messages.flatMap((message) => message.imageIds || []) || [],
    );
    setThreads((current) => current.filter((t) => t.id !== id));
    if (threadId === id) {
      setThreadId(null);
      setComposer('');
      setDraftSelection(null);
    }
  };
  const removeDoc = async (id) => {
    const getRemaining = () => {
      if (remaining.length) {
        return remaining;
      }
      return [SAMPLE.id];
    };

    if (id === 'sample') {
      return;
    }
    threads
      .filter((thread) => thread.docId === id)
      .forEach((thread) => askControllers.current.get(thread.id)?.abort());
    await deletePdf(id);
    discardImages(
      threads
        .filter((thread) => thread.docId === id)
        .flatMap((thread) => thread.messages.flatMap((message) => message.imageIds || [])),
    );
    setDocs((current) => current.filter((doc) => doc.id !== id));
    setProjects((current) =>
      current.map((project) => ({
        ...project,
        paperIds: (project.paperIds || []).filter((paperId) => paperId !== id),
      })),
    );
    setThreads((current) => current.filter((thread) => thread.docId !== id));
    setPins((items) => items.filter((pin) => pin.docId !== id));
    annotationHistory.clear(id);
    clearDocumentDrafts(id);
    setAnnotations((current) => current.filter((item) => item.docId !== id));
    const remaining = openTabs.filter((tab) => tab !== id);
    if (docId === id) {
      openPaper(remaining[0] || SAMPLE.id);
    }
    setOpenTabs(getRemaining());
    delete readingState.current[id];
    paperTextCache.current.delete(id);
  };
  // Annotations and linked notes
  function applyAnnotation(change, target) {
    clearTimeout(annotationHoverTimer.current);
    setHoveredAnnotation(null);
    setAnnotations((current) => applyItem(current, change, target));
    setProjects((current) => applyLinks(current, change, target));
    if (
      writePdfAnnotations &&
      (target.item || change.before.item || change.after.item).docId === docId
    ) {
      if (target.item) {
        // Restoring an imported comment must also overwrite its edited PDF contents.
        const item = target.item;
        pdfWriteBack.save(docId, [item.embedded ? { ...item, edited: true } : item]);
      } else {
        pdfWriteBack.save(docId, [], [change.before.item || change.after.item]);
      }
    }
  }

  function commitAnnotation(id, item, linkId) {
    const note = item && {
      question: `${item.kind || 'Highlight'}: ${ellipsis(item.text, 70)}`,
      summary: annotationSummary(item),
    };
    const change = annotationChange(annotations, projects, id, item, note, linkId, linkId && uid());
    const paper = item || change.before.item;
    if (!paper) return;
    if (!item) clearDraft(paper);
    annotationHistory.record(paper.docId, change);
    applyAnnotation(change, change.after);
    if (linkId) {
      setProjects((current) =>
        current.map((project) =>
          project.id === linkId
            ? { ...project, paperIds: [...new Set([...(project.paperIds || []), paper.docId])] }
            : project,
        ),
      );
    }
    setAnnotationDraft(null);
  }

  function replayAnnotation(action) {
    const change = annotationHistory.step(docId, action);
    if (change) applyAnnotation(change, action === 'undo' ? change.before : change.after);
  }

  const handleHistory = React.useEffectEvent(replayAnnotation);

  const handleSelectionShortcut = React.useEffectEvent((kind) => startAnnotation(kind));
  function editMark(item, ai = false) {
    closeMark();
    clearTimeout(annotationHoverTimer.current);
    setHoveredAnnotation(null);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setShowAnnotationAI(ai);
    setAnnotationProjectId(projectId || '');
    setAnnotationDraft({ ...item });
  }
  function editAtPointer(event, ai) {
    const item = annotationAtPointer(event)?.item;
    if (!item) return;
    event.preventDefault();
    editMark(item, ai);
  }
  const startAnnotation = (kind = 'Highlight', passage = selection) => {
    if (!passage) {
      return;
    }
    const selected = passage;
    const clear = () => {
      setSelection(null);
      if (passage.native && passage === draftSelection) {
        setDraftSelection(null);
        setComposer('');
      }
      window.getSelection()?.removeAllRanges();
    };
    if (kind === 'Highlight') {
      const item = {
        docId,
        anchor: selected.anchor,
        text: selected.text,
        page: selected.page,
        textBounds: selected.textBounds,
        anchorSpanIndex: selected.anchorSpanIndex,
        anchorCharOffset: selected.anchorCharOffset,
        rects: selected.rects || [],
        note: '',
        color: highlightColor(),
        kind: 'Highlight',
        tags: [],
        id: uid(),
        createdAt: Date.now(),
      };
      commitAnnotation(item.id, item);
      clear();
      return;
    }
    setShowAnnotationAI(false);
    setAnnotationDraft({
      docId,
      anchor: selected.anchor,
      text: selected.text,
      page: selected.page,
      textBounds: selected.textBounds,
      anchorSpanIndex: selected.anchorSpanIndex,
      anchorCharOffset: selected.anchorCharOffset,
      rects: selected.rects || [],
      note: '',
      color: highlightColor(),
      kind,
      tags: [],
    });
    setAnnotationProjectId(projectId || '');
    clear();
  };
  function askAboutNote(action, note) {
    const { text, page, anchor, rects, anchorSpanIndex, anchorCharOffset } = annotationDraft;
    setAnnotationDraft(null);
    startMode(
      'ask',
      { text, page, anchor, rects, anchorSpanIndex, anchorCharOffset },
      annotationQuestion(action, note),
    );
  }
  function saveDraft(annotationDraft, annotationProjectId) {
    if (!annotationDraft?.text.trim()) {
      return;
    }
    const { tagsText, linkToProject, ...draft } = annotationDraft;
    const item = {
      ...draft,
      id: annotationDraft.id || uid(),
      createdAt: annotationDraft.createdAt || Date.now(),
      note: annotationDraft.note.trim(),
      tags: (tagsText ?? (annotationDraft.tags || []).join(','))
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      edited: Boolean(annotationDraft.embedded || annotationDraft.edited),
    };
    if (
      item.embedded &&
      (item.text === annotations.find((existing) => existing.id === item.id)?.note ||
        item.text === annotationDraft.kind)
    ) {
      item.text = item.note || item.kind;
    }
    commitAnnotation(item.id, item, linkToProject ? annotationProjectId || projectId : undefined);
    clearDraft(annotationDraft);
    localStorage.setItem('paperlens:highlightColor', item.color);
  }
  const finishWebNote = React.useEffectEvent((result) => {
    if (result.action === 'fallback') setEditorFallback(true);
    else if (result.action === 'ask') askAboutNote(result.mode, result.note);
    else if (result.action === 'delete' && annotationDraft.id)
      commitAnnotation(annotationDraft.id, null);
    else if (result.action === 'save') {
      const { note, color, tagsText, linkToProject, project } = result;
      saveDraft({ ...annotationDraft, note, color, tagsText, linkToProject }, project);
    } else setAnnotationDraft(null);
  });
  useEffect(() => {
    if (!nativeEditor) return;
    let active = true;
    window.paperlensDesktop
      .editWebpageNote({
        initial: annotationDraft,
        showAI: showAnnotationAI,
        projectId: annotationProjectId,
        projects: projects.map(({ id, name }) => ({ id, name })),
      })
      .then((result) => {
        if (active) finishWebNote(result);
      })
      .catch(() => {
        if (active) setEditorFallback(true);
      });
    return () => {
      active = false;
      window.paperlensDesktop.editWebpageNote(null).catch(() => {});
    };
  }, [nativeEditor, annotationDraft]);
  const hideAnnotationPreview = () => {
    clearTimeout(annotationHoverTimer.current);
    annotationHoverTimer.current = setTimeout(() => setHoveredAnnotation(null), 250);
  };
  const annotationAtPointer = (event) => {
    const mark = event.target.closest?.('[data-annotation-id]');
    const direct = mark && docAnnotations.find((item) => item.id === mark.dataset.annotationId);
    if (direct) return { item: direct, bounds: mark.getBoundingClientRect() };
    if (event.target.closest?.('.annotationLayer a')) return null;
    const frame = event.target.closest?.('.pdf-page-frame');
    if (!frame?.querySelector('.pdf-markup-layer')) return null;
    const page = Number(frame.closest('[data-pdf-page]').dataset.pdfPage);
    const box = frame.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const hit = annotationRectAt(
      annotationsByPage[page] || [],
      (event.clientX - box.left) / box.width,
      (event.clientY - box.top) / box.height,
    );
    if (!hit) return null;
    return {
      item: hit.item,
      bounds: {
        left: box.left + hit.rect.x * box.width,
        bottom: box.top + (hit.rect.y + hit.rect.h) * box.height,
      },
    };
  };
  function selectMark(event) {
    if (regionMode || event.detail > 1 || !window.getSelection()?.isCollapsed) return;
    const id = event.target.closest?.('[data-note-id]')?.dataset.noteId;
    if (id) {
      const item = docAnnotations.find((a) => a.id === id);
      if (item) editMark(item);
      return;
    }
    const item = annotationAtPointer(event)?.item;
    if (!item || item.embedded || item.kind === 'Region' || event.target.closest('a')) return;
    setHoveredAnnotation(null);
    setActiveMark(item);
  }
  const previewAnnotation = (event) => {
    if (activeMark || annotationDraft || regionMode || event.buttons) return;
    if (!window.getSelection()?.isCollapsed) {
      setHoveredAnnotation(null);
      return;
    }
    const hit = annotationAtPointer(event);
    if (!hit) {
      if (hoveredAnnotation) hideAnnotationPreview();
      return;
    }
    clearTimeout(annotationHoverTimer.current);
    const { item, bounds: rect } = hit;
    if (hoveredAnnotation?.item.id === item.id) return;
    setHoveredAnnotation((current) => {
      if (current?.item.id === item.id) {
        return current;
      } else {
        return {
          item,
          left: Math.max(12, Math.min(rect.left, window.innerWidth - 312)),
          top: rect.bottom + 8,
          above: rect.bottom > window.innerHeight - 260,
        };
      }
    });
  };
  const scrollAnnotationHit = useCallback((number) => {
    const pending = pendingAnnotationJump.current;
    if (!pending || pending.page !== number) {
      return;
    }
    const { id } = pending;
    const root = readerRef.current;
    const hit = [
      ...(root?.querySelectorAll(`[data-pdf-page="${number}"] [data-annotation-id]`) || []),
    ].find((mark) => mark.dataset.annotationId === id);
    if (hit) {
      root.scrollTo({
        top:
          hit.getBoundingClientRect().top -
          root.getBoundingClientRect().top +
          root.scrollTop -
          root.clientHeight * 0.35,
      });
      pendingAnnotationJump.current = null;
    }
  }, []);
  const jumpToAnnotation = (item) => {
    pendingAnnotationJump.current = { id: item.id, page: item.page };
    goToPage(item.page);
    setTimeout(() => scrollAnnotationHit(item.page), 150);
  };
  const download = async () => {
    if (article) {
      downloadBlob(articleBlob(article), `${activeDoc.name}.article.json`);
      return;
    }
    if (canWritePdf) {
      const latest = await getPdf(docId).catch(() => null);
      if (latest) {
        downloadBlob(latest, `${activeDoc.name}.pdf`);
        return;
      }
    }
    const a = document.createElement('a');
    a.href = pdfFile;
    a.download = `${activeDoc.name}.pdf`;
    a.click();
  };
  const downloadAnnotatedPdf = async () => {
    if (!pdf || !pdfFile || pdfExportBusy) {
      return;
    }
    setPdfExportBusy(true);
    setBackupError('');
    try {
      const { createAnnotatedPdf } = await import('./annotatedPdf.js');
      let source = await getPdf(docId);
      if (!source) {
        const response = await fetch(pdfFile);
        if (!response.ok) throw new Error('Could not read the original PDF.');
        source = await response.blob();
      }
      const bytes = await createAnnotatedPdf(await source.arrayBuffer(), pdf, docAnnotations);
      downloadBlob(
        new Blob([bytes], { type: 'application/pdf' }),
        `${activeDoc.name} - annotated.pdf`,
      );
    } catch (error) {
      setBackupError(error.message || 'Could not export the annotated PDF.');
    } finally {
      setPdfExportBusy(false);
    }
  };
  // Library backup and restoration
  const exportLibrary = async () => {
    if (backupBusy) {
      return;
    }
    setBackupBusy(true);
    setBackupError('');
    try {
      const { BACKUP_KEYS, createLibraryBackup } = await import('./libraryBackup.js');
      const papers = [];
      for (const doc of docs) {
        let blob;
        if (doc.id === SAMPLE.id) {
          blob = await fetch('/sample-paper.pdf').then((response) => {
            if (!response.ok) {
              throw new Error(`Could not read ${doc.name}.`);
            }
            return response.blob();
          });
        } else {
          blob = await getPdf(doc.id);
        }
        if (!blob && doc.id === GUIDE_PAPER.id) {
          const response = await fetch('/scaling-inherently-interpretable-language-models.pdf');
          if (response.ok) {
            blob = await response.blob();
          }
        }
        if (!blob) {
          throw new Error(
            `The saved document for ${doc.name} is missing. Restore it before exporting.`,
          );
        }
        papers.push({ id: doc.id, blob });
      }
      const state = Object.fromEntries(
        BACKUP_KEYS.map((name) => [name, localStorage.getItem(name) || '']),
      );
      Object.assign(state, {
        'paperlens:docs': JSON.stringify(docs),
        'paperlens:projects': JSON.stringify(projects),
        'paperlens:threads': JSON.stringify(threads.map((thread) => ({ ...thread, busy: false }))),
        'paperlens:annotations': JSON.stringify(annotations),
        'paperlens:active': docId,
        'paperlens:activeProject': projectId,
        'paperlens:tabs': JSON.stringify(openTabs),
      });
      const images = [];
      for (const id of new Set(
        threads.flatMap((thread) => thread.messages.flatMap((message) => message.imageIds || [])),
      )) {
        const blob = await getImage(id);
        if (!blob) {
          throw new Error(
            'An image attached to a doubt is missing. Please remove that doubt or restore the image before exporting.',
          );
        }
        images.push({ id, blob });
      }
      const backup = await createLibraryBackup(state, papers, images);
      downloadBlob(backup, `paperreader-library-${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (error) {
      setBackupError(error.message || 'Could not export the library.');
    } finally {
      setBackupBusy(false);
    }
  };
  const importLibrary = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || backupBusy) {
      return;
    }
    setBackupBusy(true);
    setBackupError('');
    try {
      const { BACKUP_KEYS, readProjectExport, readLibraryBackup } =
        await import('./libraryBackup.js');
      const projectBundle = await readProjectExport(file);
      if (projectBundle) {
        const project = projectBundle.projects[0];
        if (
          !window.confirm(
            `Import project “${project.name}” with ${projectBundle.docs.length} papers and ${projectBundle.annotations.length} annotations? Chats and doubts are not included.`,
          )
        ) {
          return;
        }
        const docIds = new Map();
        for (const doc of projectBundle.docs) {
          let id = doc.id;
          if (docs.some((existing) => existing.id === id)) {
            id = uid();
          }
          docIds.set(doc.id, id);
        }
        for (const paper of projectBundle.papers) {
          await savePdf(docIds.get(paper.id), paper.blob);
        }
        const importedDocs = projectBundle.docs.map((doc) => ({ ...doc, id: docIds.get(doc.id) }));
        const annotationIds = new Map(projectBundle.annotations.map((item) => [item.id, uid()]));
        const importedProject = {
          ...project,
          id: uid(),
          paperIds: (project.paperIds || []).map((id) => docIds.get(id)).filter(Boolean),
          entries: (project.entries || []).map((entry) => {
            const getAnnotationIdsHasEntryAnnotationId = () => {
              if (annotationIds.has(entry.annotationId)) {
                return { annotationId: annotationIds.get(entry.annotationId) };
              }
              return {};
            };
            return {
              ...entry,
              paperId: docIds.get(entry.paperId) || entry.paperId,
              ...getAnnotationIdsHasEntryAnnotationId(),
            };
          }),
        };
        const importedAnnotations = projectBundle.annotations.map((item) => ({
          ...item,
          id: annotationIds.get(item.id),
          docId: docIds.get(item.docId) || item.docId,
        }));
        setDocs((current) => [...current, ...importedDocs]);
        setProjects((current) => [importedProject, ...current]);
        setAnnotations((current) => [...current, ...importedAnnotations]);
        setProjectId(importedProject.id);
        return;
      }
      const backup = await readLibraryBackup(file);
      if (
        !window.confirm(
          `Restore this backup? It contains ${backup.counts.papers} papers, ${backup.counts.projects} projects, ${backup.counts.annotations} annotations, and ${backup.counts.doubts} doubts. Your current PaperReader library in this browser will be replaced.`,
        )
      ) {
        return;
      }
      for (const paper of backup.papers) {
        if (paper.id !== SAMPLE.id) {
          await savePdf(paper.id, paper.blob);
        }
      }
      for (const image of backup.images) {
        await saveImage(image.id, image.blob);
      }
      const incoming = new Set(backup.papers.map((paper) => paper.id));
      for (const doc of docs) {
        if (!incoming.has(doc.id) && doc.id !== SAMPLE.id) {
          await deletePdf(doc.id);
        }
      }
      const incomingImages = new Set(backup.images.map((image) => image.id));
      for (const id of new Set(
        threads.flatMap((thread) => thread.messages.flatMap((message) => message.imageIds || [])),
      )) {
        if (!incomingImages.has(id)) {
          await deleteImage(id);
        }
      }
      for (const name of BACKUP_KEYS) {
        if (backup.state[name]) {
          localStorage.setItem(name, backup.state[name]);
        } else {
          localStorage.removeItem(name);
        }
      }
      window.location.reload();
    } catch (error) {
      setBackupError(error.message || 'Could not import this library backup.');
    } finally {
      setBackupBusy(false);
    }
  };
  // Reader navigation, source previews, and search
  const goToPage = (target) => {
    if (isArticle) {
      setArticleView('reader');
    }
    const number = Math.max(1, Math.min(pdf?.numPages || pages, Number(target) || 1));
    setPage(number);
    setNavigationTarget({ docId, page: number, stamp: Date.now() });
  };
  const previewPdfReference = useCallback(async ({ dest, pageNumber, anchor }) => {
    const document = pdfHandle.current;
    const sourceId = currentDocId.current;
    if (!document) {
      return;
    }
    try {
      let resolved;
      if (typeof dest === 'string') {
        resolved = await document.getDestination(dest);
      } else {
        resolved = dest;
      }
      const reference = resolved?.[0];
      let target = pageNumber;
      if (!target) {
        target = 1;
        if (typeof reference === 'number') {
          target = reference + 1;
        } else if (reference) {
          target = (await document.getPageIndex(reference)) + 1;
        }
      }
      if (document !== pdfHandle.current || (anchor && !anchor.matches(':hover'))) {
        return;
      }
      const preview = {
        pdf: document,
        pageNumber: target,
        dest: resolved,
        docId: sourceId,
        title: libraryDocsRef.current.find((doc) => doc.id === sourceId)?.name || 'Reference',
        anchor,
      };
      setPdfReference((current) => {
        if (anchor && current && !current.anchor) return current;
        return preview;
      });
    } catch {
      if (!anchor) {
        setDocError('This PDF reference could not be opened.');
      }
    }
  }, []);
  useEffect(() => {
    setPdfReference(null);
  }, [docId]);
  const jumpToEvidence = (source) => {
    const targetId = source.docId || docId;
    const sourceDoc = docs.find((doc) => doc.id === targetId);
    setCitationPreview({
      source: { ...source, docId: targetId },
      title: source.title || sourceDoc?.name || 'Paper source',
    });
  };
  const openEvidenceInPaper = (source) => {
    setArticleView('reader');
    setWorkspaceView('reader');
    const targetId = source.docId || docId;
    if (targetId !== docId) {
      openPaper(targetId);
    }
    setPage(source.page);
    setEvidenceFocus({
      docId: targetId,
      page: source.page,
      quote: source.anchor || source.quote || '',
    });
    pendingSearchJump.current = { page: source.page };
    setNavigationTarget({ docId: targetId, page: source.page, stamp: Date.now() });
    setTimeout(() => scrollSearchHit(source.page), 200);
  };

  const handleReaderScroll = () => {
    if (!readerReady || originalView || scrollFrame.current) {
      return;
    }
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      const root = readerRef.current;
      if (!root) {
        return;
      }
      const line = root.getBoundingClientRect().top + Math.min(180, root.clientHeight * 0.3);
      const active = pageAt(root, line);
      if (active && active.getBoundingClientRect().top <= line) {
        setPage(Number(active.dataset.pdfPage));
      }
      const position = captureReadingPosition(root);
      if (position) {
        readingState.current[docId] = { ...readingState.current[docId], position };
      }
    });
  };

  const scrollSearchHit = (number) => {
    if (pendingSearchJump.current?.page !== number) {
      return;
    }
    const root = readerRef.current;
    const hit = root?.querySelector(`[data-pdf-page="${number}"] .search-hit`);
    if (hit) {
      root.scrollTo({
        top:
          hit.getBoundingClientRect().top -
          root.getBoundingClientRect().top +
          root.scrollTop -
          root.clientHeight * 0.35,
      });
      pendingSearchJump.current = null;
    }
  };
  const onPageTextReady = useCallback(
    (number) => {
      scrollSearchHit(number);
      scrollAnnotationHit(number);
    },
    [scrollAnnotationHit],
  );

  const goToSearchMatch = (index, matches = searchMatches) => {
    if (!matches.length) {
      return;
    }
    const next = (index + matches.length) % matches.length;
    setSearchMatchIndex(next);
    pendingSearchJump.current = { page: matches[next].page };
    goToPage(matches[next].page);
    setTimeout(() => scrollSearchHit(matches[next].page), 120);
  };

  const searchInPaper = async () => {
    if (!readerReady || !paperSearch.trim()) {
      return;
    }
    const request = ++searchRequest.current;
    setSearchBusy(true);
    setSearchError('');
    try {
      const allPages = await pageContext();
      if (request !== searchRequest.current || currentDocId.current !== docId) {
        return;
      }
      const query = paperSearch.toLowerCase().replace(/\s+/g, ' ').trim();
      const matches = allPages
        .filter((p) => p.text.toLowerCase().replace(/\s+/g, ' ').includes(query))
        .map((p) => ({ page: p.page }));
      setSearchMatches(matches);
      setSearchMatchIndex(0);
      if (matches.length) {
        goToSearchMatch(0, matches);
      }
    } catch (error) {
      if (request === searchRequest.current) {
        setSearchError(error.message || 'Could not search this PDF.');
      }
    } finally {
      if (request === searchRequest.current) {
        setSearchBusy(false);
      }
    }
  };

  useEffect(() => {
    searchRequest.current++;
    setSearchMatches([]);
    setSearchError('');
    if (!paperSearchOpen || !paperSearch.trim() || !readerReady) {
      setSearchBusy(false);
      return;
    }
    setSearchBusy(true);
    const timer = setTimeout(searchInPaper, 350);
    return () => clearTimeout(timer);
  }, [paperSearch, paperSearchOpen, pdf, article, docId]);

  function renderDocumentContent() {
    function getArticleSearchQuery() {
      if (paperSearchOpen) {
        return paperSearch;
      }
      if (evidenceFocus?.docId === docId) {
        return evidenceFocus.quote;
      }
      return '';
    }

    if (!hasActiveDoc) {
      return null;
    }
    if (originalView) {
      return (
        <OriginalWebpage
          url={article.sourceUrl}
          zoom={zoom}
          hidden={webpageHidden}
          annotations={docAnnotations}
          onSelection={selectWebpagePassage}
          onMarkChange={({ id, color, text, anchor }) => {
            const item = docAnnotations.find((a) => a.id === id);
            if (!item) return;
            const changes = color ? { color } : { text, anchor, rects: [] };
            commitAnnotation(id, { ...item, ...changes, edited: true });
          }}
          onAnnotation={(id, ai) => {
            const item = docAnnotations.find((item) => item.id === id);
            if (item) editMark(item, ai);
          }}
        />
      );
    }
    if (article) {
      return (
        <ArticleReader
          article={article}
          zoom={zoom}
          query={getArticleSearchQuery()}
          annotationsByPage={annotationsByPage}
        />
      );
    }
    if (pdfFile) {
      const getPaperSearchOpenSearchQuery = () => {
        if (paperSearchOpen) {
          return paperSearch;
        }
        return '';
      };
      const getEvidenceFocusDocIdDocIdEvidenceFocus = () => {
        if (evidenceFocus?.docId === docId) {
          return evidenceFocus;
        }
        return null;
      };

      return (
        <Document
          key={`${docId}:${pdfRevision}`}
          file={pdfFile}
          onItemClick={previewPdfReference}
          onLoadSuccess={async (loaded) => {
            if (currentDocId.current !== docId) {
              return;
            }
            const first = await loaded.getPage(1);
            if (currentDocId.current !== docId) {
              return;
            }
            const viewport = first.getViewport({ scale: 1 });
            setPageRatio(viewport.height / viewport.width);
            setPdf(loaded);
            overlayPdfLoad.current = loaded;
            setPages(loaded.numPages);
            setPage((n) => Math.min(loaded.numPages, Math.max(1, n)));
            setDocError('');
            let saved;
            if (activeDoc.sourceFolderId) {
              try {
                const { savedPdfAnnotations } = await import('./annotatedPdf.js');
                saved = await savedPdfAnnotations(await loaded.getData());
                if (overlayPdfLoad.current === loaded && currentDocId.current === docId) {
                  setManagedPdfOverlay({ pdf: loaded, ids: new Set(saved.keys()) });
                }
              } catch {
                // Third-party annotations can still be imported if PDF-lib cannot read the file.
              }
            }
            const scanKey = `${docId}:${pdfRevision}`;
            if (!scannedPdfAnnotations.current.has(scanKey)) {
              scannedPdfAnnotations.current.add(scanKey);
              readPdfAnnotations(loaded, docId, saved)
                .then((imported) => {
                  if (!imported.length) return;
                  setAnnotations((current) => {
                    const known = new Set(
                      current.filter((item) => item.docId === docId).map((item) => item.id),
                    );
                    return [...current, ...imported.filter((item) => !known.has(item.id))];
                  });
                })
                .catch(() => scannedPdfAnnotations.current.delete(scanKey));
            }
          }}
          onLoadError={(err) => setDocError(`Unable to render PDF: ${err.message}`)}
          loading={
            <div className="pdf-loading">
              <div className="spinner" />
              Opening paper…
            </div>
          }
        >
          {pdf && (
            <PdfPages
              total={pages}
              width={pageWidth * zoom}
              ratio={pageRatio}
              scrollRoot={readerRef}
              searchQuery={getPaperSearchOpenSearchQuery()}
              matchingPages={matchingPages}
              evidenceFocus={getEvidenceFocusDocIdDocIdEvidenceFocus()}
              annotationsByPage={annotationsByPage}
              onTextReady={onPageTextReady}
              onReference={previewPdfReference}
              managedPdfIds={managedPdfOverlay?.pdf === pdf ? managedPdfOverlay.ids : undefined}
            />
          )}
        </Document>
      );
    }
    return (
      <div className="pdf-loading">
        <div className="spinner" />
        Opening paper…
      </div>
    );
  }

  function renderChatBody() {
    const getDraftSelectionClassName = () => {
      if (draftSelection) {
        return 'has-draft';
      }
      return '';
    };

    if (activeThread) {
      const getIsArticleDocuments = () => {
        if (isArticle) {
          return [{ ...activeDoc, id: undefined }];
        }
        return [];
      };

      return (
        <div
          className="conversation"
          ref={conversationRef}
          key={activeThread.id}
          onMouseUp={captureAnswerSelection}
          onKeyUp={captureAnswerSelection}
          onScroll={() => {
            if (answerSelection) {
              captureAnswerSelection();
            }
          }}
        >
          <div className="thread-top">
            <span className="mode-badge">{MODES[activeThread.mode]?.short}</span>
            <span>
              {locationLabel} {activeThread.page}
            </span>
          </div>
          {activeThread.selection && (
            <button
              className="quote-card"
              onClick={() => goToPage(activeThread.page)}
              title="Jump to source page"
            >
              <span>
                SELECTED PASSAGE · {locationLabel.toUpperCase()} {activeThread.page}
              </span>
              <p>“{activeThread.selection}”</p>
              <span className="jump">Jump to source</span>
            </button>
          )}
          <div className="messages">
            {activeThread.messages.map((message) => {
              if (message.role === 'user') {
                return (
                  <div className="user-message" key={message.id} data-message-id={message.id}>
                    {message.imageIds?.length > 0 && (
                      <div className="message-images">
                        {message.imageIds.map(
                          (id) =>
                            imageUrls[id] && (
                              <img key={id} src={imageUrls[id]} alt="Attached figure" />
                            ),
                        )}
                      </div>
                    )}
                    {message.content}
                  </div>
                );
              } else if (message.role === 'error') {
                return (
                  <div className="error-message" key={message.id}>
                    {message.content}
                  </div>
                );
              } else {
                return (
                  <AnswerMessage
                    key={message.id}
                    message={message}
                    models={availableAnswerModels}
                    documents={docs}
                    activeDoc={activeDoc}
                    docId={docId}
                    locationLabel={locationLabel}
                    projects={projects}
                    notes={{
                      projectId: noteProjectByMessage[message.id] || projectId,
                      showProjectPicker: !activeProject,
                      saving: noteSaving[message.id],
                      error: noteErrors[message.id],
                      onSelectProject: (id) =>
                        setNoteProjectByMessage((current) => ({
                          ...current,
                          [message.id]: id,
                        })),
                      onSave: () => saveAnswerToNotes(message, activeThread),
                    }}
                    onCitation={jumpToEvidence}
                    onPage={goToPage}
                  />
                );
              }
            })}
            {activeThread.busy && activeThread.partial && (
              <RichText
                className="answer-content streaming-answer"
                aria-live="polite"
                text={activeThread.partial}
                documents={getIsArticleDocuments()}
              />
            )}
            {activeThread.busy && (
              <div className="thinking">
                <div>
                  <strong>{activeThread.stage || 'Preparing answer'}</strong>
                  <span>You can stop this request at any time.</span>
                </div>
                <button
                  className="stop-answer"
                  onClick={() => askControllers.current.get(activeThread.id)?.abort()}
                >
                  Stop
                </button>
                <div className="thinking-dots">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className={`companion-home ${getDraftSelectionClassName()}`}>
        {draftSelection && (
          <div className="draft-selection">
            <div className="draft-heading">
              <span className="mode-badge">{MODES[mode].short}</span>
              <button
                className="icon-button"
                title="Clear selection"
                onClick={() => {
                  setDraftSelection(null);
                  setComposer('');
                }}
              >
                <X size={16} />
              </button>
            </div>
            <span className="draft-eyebrow">
              YOUR SELECTION · {locationLabel.toUpperCase()} {draftSelection.page}
            </span>
            <blockquote>“{draftSelection.text}”</blockquote>
            {draftSelection.native && (
              <div className="draft-annotation-actions">
                <button onClick={() => startAnnotation('Highlight', draftSelection)}>
                  Highlight
                </button>
                <button onClick={() => startAnnotation('Comment', draftSelection)}>Annotate</button>
              </div>
            )}
            <h3>Ask your own question</h3>
            <p>
              Edit the suggested question below or write exactly what you want to know. Sending it
              creates a separate doubt.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`app-shell${getZenModeClassName()}${libraryWorkspaceClass}`}>
      <aside
        className={`library-panel ${getLeftOpenClassName()}`}
        style={{ '--library-width': `${fittedLibraryWidth}px` }}
      >
        <button
          className="panel-resizer left-resizer"
          onPointerDown={(event) => beginPanelResize('library', event)}
          title="Drag to resize library"
          aria-label="Resize library"
        >
          <GripVertical size={16} />
        </button>
        <div className="brand-row">
          <div className="brand-mark">
            <BookOpenText size={21} strokeWidth={2.3} />
          </div>
          <span className="brand-name">
            Paper<span>Reader</span>
          </span>
        </div>
        <div className="library-scroll">
          <button
            className="new-paper"
            onClick={() => {
              setImportError('');
              setAddPaperOpen(true);
            }}
          >
            <Plus size={18} /> Add paper or webpage
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={handleUpload}
          />
          <div className="section-heading projects-heading">
            <button
              className="section-toggle"
              onClick={() => toggleSection('projects')}
              aria-expanded={sectionOpen('projects')}
            >
              <ChevronDown size={14} /> Library <small>{docs.length}</small>
            </button>
            <span className="tree-heading-actions">
              {window.paperlensDesktop?.chooseLibraryFolder && (
                <button
                  onClick={addComputerFolder}
                  disabled={folderSyncBusy}
                  title="Add a folder from this computer"
                  aria-label="Add a computer folder"
                >
                  <FolderPlus size={15} />
                </button>
              )}
              <button
                onClick={() => {
                  setProjectName('');
                  setProjectModalOpen(true);
                }}
                title="Create project folder"
                aria-label="Create project folder"
              >
                <Plus size={16} />
              </button>
            </span>
          </div>
          {sectionOpen('projects') && (
            <div className="library-tools">
              <div className="library-search">
                <Search size={16} />
                <input
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  aria-label="Search library"
                  placeholder="Find a paper or article…"
                />
              </div>
              <details className="library-filter-menu">
                <summary>
                  <Settings2 size={14} /> Filters &amp; sort
                  {(libraryKind !== 'all' ||
                    libraryStatus !== 'all' ||
                    librarySort !== 'recent') && (
                    <span className="filter-active-dot" aria-label="Custom filters active" />
                  )}
                  <ChevronDown size={13} />
                </summary>
                <div className="library-kind-filters" role="group" aria-label="Document type">
                  {[
                    ['all', 'All'],
                    ['paper', 'Papers'],
                    ['article', 'Articles'],
                  ].map(([kind, label]) => {
                    const getKindAll = () => {
                      if (kind === 'all') {
                        return docs.length;
                      }
                      return docs.filter((doc) => {
                        const getDocKindArticle = () => {
                          if (doc.kind === 'article') {
                            return 'article';
                          }
                          return 'paper';
                        };
                        return getDocKindArticle() === kind;
                      }).length;
                    };
                    return (
                      <button
                        key={kind}
                        aria-pressed={libraryKind === kind}
                        onClick={() => setLibraryKind(kind)}
                      >
                        {label} <small>{getKindAll()}</small>
                      </button>
                    );
                  })}
                </div>
                <div className="library-organize">
                  <select
                    aria-label="Filter reading status"
                    value={libraryStatus}
                    onChange={(event) => setLibraryStatus(event.target.value)}
                  >
                    <option value="all">Every status</option>
                    <option value="unread">Unread</option>
                    <option value="reading">Reading</option>
                    <option value="finished">Finished</option>
                  </select>
                  <select
                    aria-label="Sort library"
                    value={librarySort}
                    onChange={(event) => setLibrarySort(event.target.value)}
                  >
                    <option value="recent">Recently added</option>
                    <option value="title">Title A–Z</option>
                    <option value="source">Author / website</option>
                  </select>
                </div>
              </details>
            </div>
          )}
          {sectionOpen('projects') && (
            <LibraryTree
              documents={docs}
              projects={projects}
              filters={{
                query: fileSearch,
                kind: libraryKind,
                status: libraryStatus,
                sort: librarySort,
              }}
              folderSources={folderSources}
              folderSyncBusy={folderSyncBusy}
              folderSyncError={folderSyncError}
              projectId={projectId}
              activeDocId={docId}
              openFolders={treeFolders}
              onToggle={toggleTreeFolder}
              onSelectProject={(id, showNotes) => {
                setProjectId(id);
                if (showNotes) {
                  setSidebarSections((current) => ({ ...current, notes: true }));
                }
              }}
              onMove={movePaperToFolder}
              onOpen={openPaper}
              onRemove={removeDoc}
              onRefreshFolder={refreshComputerFolder}
              onForgetFolder={forgetComputerFolder}
            />
          )}
          {activeProject && (
            <ProjectNotesPanel
              project={activeProject}
              documents={docs}
              open={sectionOpen('notes')}
              answersOpen={sectionOpen('savedAnswers')}
              busy={backupBusy}
              onToggle={() => toggleSection('notes')}
              onToggleAnswers={() => toggleSection('savedAnswers')}
              onShare={shareProject}
              onImport={() => backupInput.current?.click()}
              onDownload={() => downloadProjectReadme(activeProject)}
              onManage={() => setManageProjectId(activeProject.id)}
              onChange={(notes) => updateProjectNotes(activeProject.id, notes)}
              onRemoveEntry={(id) =>
                setProjects((current) =>
                  current.map((project) => {
                    if (project.id === activeProject.id) {
                      return {
                        ...project,
                        entries: (project.entries || []).filter((entry) => entry.id !== id),
                      };
                    } else {
                      return project;
                    }
                  }),
                )
              }
              onOpenAnnotation={(entry) =>
                jumpToEvidence({
                  docId: entry.paperId,
                  page: entry.page,
                  quote: annotations.find((item) => item.id === entry.annotationId)?.text || '',
                })
              }
            />
          )}
          <div className="section-heading doubts-heading">
            <button
              className="section-toggle"
              onClick={() => toggleSection('doubts')}
              aria-expanded={sectionOpen('doubts')}
            >
              <ChevronDown size={14} /> Open questions <small>{docThreads.length}</small>
            </button>
            <button onClick={() => startBlank('explain')} title="New doubt">
              <Plus size={16} />
            </button>
          </div>
          {sectionOpen('doubts') && renderDocThreads()}
          <div className="section-heading annotation-heading">
            <button
              className="section-toggle"
              onClick={() => toggleSection('annotations')}
              aria-expanded={sectionOpen('annotations')}
            >
              <ChevronDown size={14} /> Annotations <small>{docAnnotations.length}</small>
            </button>
            <button
              disabled={!annotationHistory.can(docId, 'undo')}
              title="Undo annotation (Ctrl/⌘ Z)"
              aria-label="Undo annotation"
              onClick={() => replayAnnotation('undo')}
            >
              <Undo2 size={15} />
            </button>
            <button
              disabled={!annotationHistory.can(docId, 'redo')}
              title="Redo annotation (Ctrl/⌘ Shift Z)"
              aria-label="Redo annotation"
              onClick={() => replayAnnotation('redo')}
            >
              <Redo2 size={15} />
            </button>
          </div>
          {unfinished.map(({ item }) => (
            <button
              key={draftKey(item)}
              className="annotation-resume"
              onClick={() => editMark(docAnnotations.find((a) => a.id === item.id) || item)}
            >
              Resume draft · {ellipsis(item.note || item.text, 38)}
            </button>
          ))}
          {sectionOpen('annotations') && renderDocAnnotations()}
        </div>
        <div className="library-backup">
          <input
            ref={backupInput}
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={importLibrary}
          />
          <button
            disabled={backupBusy}
            onClick={exportLibrary}
            title="Export all papers, projects, doubts and annotations as a ZIP"
          >
            <ArrowDownToLine size={14} /> {getBackupBusy()}
          </button>
          <button
            disabled={backupBusy}
            onClick={() => backupInput.current?.click()}
            title="Restore a PaperReader library ZIP"
          >
            <UploadCloud size={14} /> Import
          </button>
          {backupError && <p role="alert">{backupError}</p>}
        </div>
        <div className="sidebar-footer">
          <span className="local-library-status">
            <Check size={14} /> Saved on this device
          </span>
          <button
            className="library-settings-button"
            title="Settings"
            onClick={() => openSettings()}
          >
            <Settings2 size={17} /> Settings
          </button>
        </div>
      </aside>

      <main className={`reader-column${getReaderControlsHiddenClassName()}`}>
        <PanelHandle
          edge="left"
          open={visibleTree}
          label="folder tree"
          onClick={() => {
            if (browsingLibrary) {
              setBrowseTreeOpen((open) => !open);
            } else {
              setLeftOpen((open) => !open);
            }
          }}
          style={{ '--overlay-panel-width': `${fittedLibraryWidth}px` }}
        />
        {showingDocument && (
          <PanelHandle
            edge="right"
            open={sidebarOpen}
            label="AI chat"
            onClick={() => setSidebarOpen((open) => !open)}
            style={{ '--overlay-panel-width': `${fittedCompanionWidth}px` }}
          />
        )}
        <div className="reader-controls" hidden={readerControlsHidden}>
          <div className="paper-tabs" role="tablist" aria-label="Library and open papers">
            <button
              type="button"
              role="tab"
              aria-selected={browsingLibrary}
              className="library-view-tab"
              onClick={() => {
                setSelection(null);
                setHoveredAnnotation(null);
                setPaperSearchOpen(false);
                setWorkspaceView('library');
              }}
            >
              <LibraryBig size={16} /> Library
            </button>
            {openTabs.map((id) => {
              const getIdDocIdClassName = () => {
                if (showingDocument && id === docId) {
                  return 'active';
                }
                return '';
              };

              const renderDocKindArticle = () => {
                if (doc.kind === 'article') {
                  return <Globe size={14} />;
                }
                return <FileText size={14} />;
              };

              const doc = docs.find((item) => item.id === id);
              if (!doc) {
                return null;
              }
              return (
                <div
                  className={`paper-tab ${getIdDocIdClassName()}`}
                  key={id}
                  draggable
                  onDragStart={(event) => {
                    draggedTab.current = id;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', id);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    reorderTab(draggedTab.current || event.dataTransfer.getData('text/plain'), id);
                  }}
                  onDragEnd={() => {
                    draggedTab.current = null;
                  }}
                  title="Drag to reorder"
                >
                  <button
                    role="tab"
                    aria-selected={showingDocument && id === docId}
                    onClick={() => openPaper(id)}
                    title={doc.name}
                  >
                    {renderDocKindArticle()}
                    <span>{doc.name}</span>
                  </button>
                  <button
                    className="close-tab"
                    title={`Close ${doc.name} tab`}
                    aria-label={`Close ${doc.name} tab`}
                    onClick={() => closeTab(id)}
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
            {openTabs.length > 0 && (
              <button
                className="close-all-tabs"
                onClick={closeAllTabs}
                title="Close all open papers"
              >
                Close all
              </button>
            )}
            <button
              className="add-tab"
              title="Add reading"
              aria-label="Add reading"
              onClick={() => {
                setImportError('');
                setAddPaperOpen(true);
              }}
            >
              <Plus size={16} />
            </button>
          </div>
          {!readerControlsHidden && !browsingLibrary && (
            <div className={`reader-toolbar${getHasActiveDocClassName()}`}>
              <div className="reader-doc-icon">{renderDocumentIcon()}</div>
              <div className="reader-title">
                <strong>{getHasActiveDoc2()}</strong>
                <span>{getHasActiveDoc3()}</span>
              </div>
              {showingDocument && (
                <>
                  <div className="toolbar-spacer" />
                  {isArticle && activeDoc.sourceUrl && window.paperlensDesktop?.showWebpage && (
                    <div className="webpage-mode" role="group" aria-label="Webpage view">
                      <button
                        aria-pressed={originalView}
                        onClick={() => setArticleView('original')}
                      >
                        Original
                      </button>
                      <button aria-pressed={!originalView} onClick={() => setArticleView('reader')}>
                        Reader
                      </button>
                    </div>
                  )}
                  <select
                    className="reading-status"
                    aria-label="Reading status"
                    value={activeDoc.status || 'unread'}
                    onChange={(event) =>
                      setDocs((current) =>
                        current.map((doc) => {
                          if (doc.id === docId) {
                            return { ...doc, status: event.target.value };
                          } else {
                            return doc;
                          }
                        }),
                      )
                    }
                  >
                    <option value="unread">Unread</option>
                    <option value="reading">Reading</option>
                    <option value="finished">Finished</option>
                  </select>
                  <div className="page-controls">
                    <button
                      onClick={() => goToPage(page - 1)}
                      disabled={page <= 1}
                      title="Previous page"
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <span>
                      {getIsArticle2()}
                      <strong>{page}</strong> / {pages}
                    </span>
                    <button
                      onClick={() => goToPage(page + 1)}
                      disabled={page >= pages}
                      title="Next page"
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                  <div className="toolbar-separator" />
                  <div className="zoom-controls">
                    <button
                      title="Zoom out (Ctrl −)"
                      disabled={zoom <= 0.5}
                      onClick={() => changeZoom(-1)}
                    >
                      <ZoomOut size={17} />
                    </button>
                    <span>{Math.round(zoom * 100)}%</span>
                    <button
                      title="Zoom in (Ctrl +)"
                      disabled={zoom >= 3}
                      onClick={() => changeZoom(1)}
                    >
                      <ZoomIn size={17} />
                    </button>
                  </div>
                  <div className="toolbar-separator" />
                  <button
                    hidden={isArticle}
                    className={`tool-icon ${getRegionModeClassName()}`}
                    title="Draw a box to pin or annotate a figure, table or equation"
                    onClick={() => {
                      setRegionMode((value) => !value);
                      setSelection(null);
                    }}
                  >
                    <ScanEye size={18} />
                  </button>
                  <button
                    className="tool-icon"
                    title="Search in document"
                    onClick={() => {
                      setArticleView('reader');
                      setPaperSearchOpen((o) => !o);
                    }}
                  >
                    <Search size={18} />
                  </button>
                  <button
                    className="tool-icon"
                    title="Keyboard shortcuts (?)"
                    onClick={() => setShortcutsOpen(true)}
                  >
                    <Keyboard size={18} />
                  </button>
                  {isArticle && article && (
                    <ArticleShare
                      key={docId}
                      article={article}
                      annotations={docAnnotations}
                      download={downloadBlob}
                    />
                  )}
                  <button className="tool-icon" title={getIsArticleTitle()} onClick={download}>
                    <ArrowDownToLine size={18} />
                  </button>
                  <button
                    className="tool-icon"
                    hidden={isArticle}
                    title="Download PDF with highlights and notes"
                    onClick={downloadAnnotatedPdf}
                    disabled={pdfExportBusy || !pdf}
                  >
                    <Highlighter size={18} />
                  </button>
                  {canWritePdf && (
                    <button
                      className="tool-icon"
                      title="Save annotations to original PDF"
                      aria-label="Save annotations to original PDF"
                      aria-pressed={Boolean(writePdfAnnotations)}
                      onClick={() => {
                        pdfWriteBack.setPreference(docId, !writePdfAnnotations);
                        if (!writePdfAnnotations) {
                          pdfWriteBack.save(
                            docId,
                            docAnnotations.filter((item) => !item.embedded || item.edited),
                          );
                        }
                      }}
                    >
                      <Save size={18} />
                    </button>
                  )}
                </>
              )}
              <div className="toolbar-global-actions" role="group" aria-label="App controls">
                <UpdateNotice onClick={() => openSettings('updates')} />
                <DarkModeButton />
                <button
                  className="tool-icon"
                  title="Zen mode (Z)"
                  aria-label="Enter Zen mode"
                  onClick={() => setZenMode(true)}
                >
                  <Maximize2 size={18} />
                </button>
                <span
                  className="toolbar-saved-status"
                  title="Saved locally"
                  aria-label="Saved locally"
                >
                  <Check size={15} />
                </span>
                <button
                  className="tool-icon toolbar-settings"
                  onClick={() => openSettings()}
                  title="Settings"
                  aria-label="Settings"
                >
                  <Settings2 size={18} />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          )}
        </div>
        {!readerControlsHidden && !browsingLibrary && (
          <div className="toolbar-handle-anchor">
            <PanelHandle
              edge="top"
              open
              label="reader controls"
              onClick={() => setReaderControlsHidden(true)}
            />
          </div>
        )}
        {readerControlsHidden && (
          <PanelHandle
            edge="top"
            open={false}
            label="reader controls"
            onClick={() => setReaderControlsHidden(false)}
          />
        )}
        {paperSearchOpen && showingDocument && (
          <div className="paper-find">
            <Search size={17} />
            <input
              autoFocus
              placeholder={getIsArticlePlaceholder()}
              value={paperSearch}
              onChange={(event) => setPaperSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (searchMatches.length) {
                    const getEventShiftKeyOnKeyDown = () => {
                      if (event.shiftKey) {
                        return -1;
                      }
                      return 1;
                    };

                    goToSearchMatch(searchMatchIndex + getEventShiftKeyOnKeyDown());
                  } else {
                    searchInPaper();
                  }
                }
              }}
            />
            <span className="find-status">{getSearchStatus()}</span>
            <button
              className="icon-button"
              title="Previous matching page"
              disabled={!searchMatches.length}
              onClick={() => goToSearchMatch(searchMatchIndex - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-button"
              title="Next matching page"
              disabled={!searchMatches.length}
              onClick={() => goToSearchMatch(searchMatchIndex + 1)}
            >
              <ChevronRight size={16} />
            </button>
            <button
              className="icon-button"
              title="Close search"
              onClick={() => setPaperSearchOpen(false)}
            >
              <X size={16} />
            </button>
            {searchError && (
              <div className="find-error" role="alert">
                {searchError}
              </div>
            )}
          </div>
        )}
        <div className="reader-workspace">
          <div
            inert={!showingDocument}
            className={`reader-scroll${getOriginalViewClassName()}${getRegionModeClassName2()}`}
            ref={readerRef}
            onPointerDown={startRegion}
            onPointerMove={moveRegion}
            onPointerUp={finishRegion}
            onPointerCancel={() => {
              regionStart.current = null;
              setRegionDrag(null);
            }}
            onScroll={(event) => {
              setHoveredAnnotation(null);
              closeMark();
              handleReaderScroll(event);
            }}
            onClick={selectMark}
            onMouseMove={previewAnnotation}
            onMouseLeave={hideAnnotationPreview}
            onMouseUp={captureSelection}
            onKeyUp={captureSelection}
            onDoubleClick={(event) => editAtPointer(event, false)}
            onContextMenu={(event) => editAtPointer(event, true)}
          >
            {writePdfAnnotations && writePdfError && (
              <div className="reader-error" role="alert">
                Changes saved in PaperReader. Original PDF update failed. {writePdfError}
                <button onClick={() => pdfWriteBack.save(docId)}>Retry</button>
              </div>
            )}
            {docError && (
              <div className="reader-error">
                {docError}
                <button onClick={() => setDocError('')}>
                  <X size={14} />
                </button>
              </div>
            )}
            {hasActiveDoc && <div className="paper-surface">{renderDocumentContent()}</div>}
            {regionDrag && (
              <div
                className="region-drag-box"
                style={{
                  left: regionDrag.left,
                  top: regionDrag.top,
                  width: regionDrag.width,
                  height: regionDrag.height,
                }}
              />
            )}
            <div className="reading-tip" hidden={originalView || !hasActiveDoc}>
              <Highlighter size={16} />
              <span>
                Select any text to open a doubt. Your place in the paper stays right here.
              </span>
            </div>
          </div>
          {showingHome && (
            <div className="reader-home">
              <div className="empty-reader">
                <div className="empty-reader-mark">
                  <BookOpenText size={29} />
                </div>
                <h2>Open a document</h2>
                <p>Choose a document from your library or add a PDF or webpage.</p>
                <div>
                  <button className="primary-action" onClick={() => setWorkspaceView('library')}>
                    <LibraryBig size={16} /> Open library
                  </button>
                  <button
                    className="empty-reader-add"
                    onClick={() => {
                      setImportError('');
                      setAddPaperOpen(true);
                    }}
                  >
                    <Plus size={16} /> Add reading
                  </button>
                </div>
              </div>
            </div>
          )}
          {browsingLibrary && (
            <LibraryView
              documents={docs}
              projects={projects}
              loadPages={(id) => pageContextFor(id, { keepInMemory: false })}
              onOpen={openPaper}
              onPassage={jumpToEvidence}
              onHome={() => setWorkspaceView('home')}
              onAdd={() => {
                setImportError('');
                setAddPaperOpen(true);
              }}
            />
          )}
        </div>
        {activeMark && !selection && !annotationDraft && showingDocument && !originalView && (
          <HighlightTools
            item={activeMark}
            readerRef={readerRef}
            onClose={closeMark}
            onChange={(item) => {
              closeMark();
              commitAnnotation(item.id, item);
            }}
          />
        )}
        {hoveredAnnotation && !annotationDraft && showingDocument && (
          <div
            className={`annotation-preview annotation-${hoveredAnnotation.item.color}`}
            style={{
              left: hoveredAnnotation.left,
              top: getHoveredAnnotationAboveStyle(),
              transform: getHoveredAnnotationAboveStyle2(),
            }}
            role="tooltip"
            tabIndex={0}
            onMouseEnter={() => clearTimeout(annotationHoverTimer.current)}
            onMouseLeave={hideAnnotationPreview}
            onFocus={() => clearTimeout(annotationHoverTimer.current)}
            onBlur={hideAnnotationPreview}
            onClick={() => {
              editMark(hoveredAnnotation.item);
            }}
          >
            <strong>
              {getHoveredAnnotationItemEmbedded()} · PAGE {hoveredAnnotation.item.page}
            </strong>
            <p>{hoveredAnnotation.item.note || 'Highlight only'}</p>
            <small>Click to edit · {hoveredAnnotation.item.tags?.join(', ') || 'No tags'}</small>
          </div>
        )}
        {selection && showingDocument && (
          <SelectionToolbar
            key={JSON.stringify([selection.page, selection.text])}
            menuRef={selectionMenuRef}
            pageWidth={isArticle ? Math.min(pageWidth, 850) : pageWidth}
            zoom={zoom}
            onMode={startMode}
            onAnnotate={startAnnotation}
          />
        )}
      </main>

      <aside
        className={`companion-panel ${getSidebarOpenClassName()}`}
        style={{
          '--explanation-font-size': `${answerFontSize}px`,
          '--companion-width': `${fittedCompanionWidth}px`,
        }}
      >
        <button
          className="panel-resizer right-resizer"
          onPointerDown={(event) => beginPanelResize('companion', event)}
          title="Drag to resize AI chat"
          aria-label="Resize AI chat"
        >
          <GripVertical size={16} />
        </button>
        <div className="explanation-tools">
          <span>Chat text size</span>
          <div className="explanation-toolbar-actions">
            <div className="explanation-font-controls" role="group" aria-label="Chat font size">
              <button
                title="Decrease chat font size"
                aria-label="Decrease chat font size"
                disabled={answerFontSize <= 12}
                onClick={() => setAnswerFontSize((size) => Math.max(12, size - 1))}
              >
                A−
              </button>
              <span aria-live="polite">{answerFontSize}px</span>
              <button
                title="Increase chat font size"
                aria-label="Increase chat font size"
                disabled={answerFontSize >= 24}
                onClick={() => setAnswerFontSize((size) => Math.min(24, size + 1))}
              >
                A+
              </button>
            </div>
          </div>
        </div>
        {renderChatBody()}
        <div className="composer-wrap">
          <div className="composer">
            <div className="composer-top">
              <button
                className="mode-select"
                title="Choose chat mode"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
              >
                {MODES[activeThread?.mode || mode]?.short}
              </button>
              <button
                type="button"
                className="answer-depth-toggle"
                aria-label="Deep research"
                aria-pressed={researchModeRequiresDeep() || answerDepth === 'deep'}
                disabled={researchModeRequiresDeep()}
                title={getAnswerDepthDeepTitle()}
                onClick={() =>
                  setAnswerDepth((depth) => {
                    if (depth === 'deep') {
                      return 'quick';
                    } else {
                      return 'deep';
                    }
                  })
                }
              >
                {getAnswerDepthDeep()}
              </button>
              {activeThread && (
                <button className="new-thread-link" onClick={() => startBlank(mode)}>
                  New doubt
                </button>
              )}
              {menuOpen && (
                <div className="mode-menu">
                  {Object.entries(MODES).map(([name, item]) => {
                    return (
                      <button
                        key={name}
                        onClick={() => {
                          setMode(name);
                          if (name === 'search' || name === 'literature') setAnswerDepth('deep');
                          if (!composer.trim()) {
                            setComposer(getDefaultPrompt(name, defaultPrompts));
                          }
                          setMenuOpen(false);
                          if (activeThread) {
                            setThreadId(null);
                          }
                        }}
                      >
                        <span>
                          <strong>{item.label}</strong>
                          <small>{item.hint}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {attachments.length > 0 && (
              <div className="composer-images">
                {attachments.map((item) => (
                  <div key={item.id}>
                    <img src={item.url} alt="Image to ask about" />
                    <button
                      onClick={() => removeAttachment(item.id)}
                      title="Remove image"
                      aria-label="Remove image"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              aria-label="Ask a question"
              ref={textareaRef}
              onPaste={pasteImage}
              placeholder={getQuestionPlaceholder()}
              rows={2}
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendAsk();
                }
              }}
            />
            <div className="composer-bottom">
              <div className="image-actions">
                <input
                  ref={imageInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  hidden
                  onChange={(event) => {
                    addImages(event.target.files || []);
                    event.target.value = '';
                  }}
                />
                <button
                  onClick={() => imageInput.current?.click()}
                  title="Attach images (or paste into the question box)"
                  aria-label="Attach images"
                >
                  <ImagePlus size={17} />
                </button>
                <button
                  onClick={attachCurrentPage}
                  disabled={!pdf || pageImageBusy}
                  title="Attach the current PDF page as an image"
                  aria-label="Attach current PDF page"
                >
                  <ScanEye size={17} />
                </button>
              </div>
              <button
                className="send-button"
                aria-label="Send question"
                onClick={() => sendAsk()}
                disabled={
                  !readerReady || (!composer.trim() && !attachments.length) || activeThread?.busy
                }
                title="Send question"
              >
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
          <div className="composer-context">
            {(activeProject || activeThread?.projectId) && (
              <label className="project-scope">
                <input
                  type="checkbox"
                  checked={Boolean(questionProjectId(activeThread, askProject, projectId))}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setAskProject(enabled);
                    if (activeThread) {
                      let scopeId = '';
                      if (enabled) scopeId = activeThread.projectId || activeProject?.id || '';
                      setThreads((current) =>
                        current.map((thread) => {
                          if (thread.id === activeThread.id)
                            return { ...thread, projectId: scopeId };
                          return thread;
                        }),
                      );
                    }
                  }}
                />
                <span>Ask across {getActiveThreadProjectId()} documents</span>
              </label>
            )}
            <span className="composer-context-label">{getQuestionContextLabel()}</span>
          </div>
          {attachmentError && (
            <div className="attachment-error" role="alert">
              {attachmentError}
            </div>
          )}
          {!hasKey && (
            <div className="composer-note">
              <button onClick={() => openSettings('providers')}>Add Groq key</button>
            </div>
          )}
        </div>
      </aside>

      {answerSelection && (
        <button
          className="answer-selection-action"
          style={{ left: answerSelection.x, top: answerSelection.y }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={addAnswerToChat}
        >
          <Plus size={15} /> Add in chat
        </button>
      )}

      {pdfReference && (
        <PdfReferencePreview
          key={`${pdfReference.docId}:${pdfReference.pageNumber}:${JSON.stringify(pdfReference.dest)}`}
          {...pdfReference}
          savedBounds={pdfReferenceBounds}
          onInteract={() => {
            setPdfReference((current) => {
              if (!current?.anchor) return current;
              return { ...current, anchor: undefined };
            });
          }}
          onClose={() => setPdfReference(null)}
          onOpen={(number, yRatio) => {
            setPage(number);
            setNavigationTarget({ docId, page: number, yRatio, stamp: Date.now() });
            setPdfReference(null);
          }}
        />
      )}

      {citationPreview && (
        <CitationPreview
          key={`${citationPreview.source.docId}:${citationPreview.source.page}:${citationPreview.source.anchor || citationPreview.source.quote || ''}`}
          {...citationPreview}
          savedBounds={citationPreviewBounds}
          isArticle={
            docs.find((doc) => doc.id === citationPreview.source.docId)?.kind === 'article'
          }
          pdf={citationPreview.source.docId === docId && pdf}
          loadFile={() => loadLibraryFile(citationPreview.source.docId)}
          loadPages={() => pageContextFor(citationPreview.source.docId)}
          onClose={() => setCitationPreview(null)}
          onOpen={(source) => {
            openEvidenceInPaper(source);
            setCitationPreview(null);
          }}
        />
      )}

      {showingDocument &&
        !isArticle &&
        pdf &&
        pins
          .filter((pin) => pin.docId === docId)
          .map((pin) => (
            <PinnedRegion
              key={pin.id}
              pin={pin}
              pdf={pdf}
              onClose={() => setPins((items) => items.filter((p) => p.id !== pin.id))}
            />
          ))}
      {annotationDraft && !nativeEditor && (
        <AnnotationEditor
          readerRef={readerRef}
          annotationDraft={annotationDraft}
          key={draftKey(annotationDraft)}
          showAI={showAnnotationAI}
          onAsk={askAboutNote}
          onPin={pinRegion}
          projects={projects}
          annotationProjectId={annotationProjectId}
          locationLabel={locationLabel}
          onClose={() => setAnnotationDraft(null)}
          onSave={saveDraft}
          onDelete={() => commitAnnotation(annotationDraft.id, null)}
        />
      )}
      {shortcutsOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setShortcutsOpen(false)}
        >
          <div
            className="settings-modal shortcuts-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
          >
            <div className="modal-header">
              <span className="modal-icon">
                <Keyboard size={20} />
              </span>
              <button aria-label="Close shortcuts" onClick={() => setShortcutsOpen(false)}>
                <X size={19} />
              </button>
            </div>
            <h2>Keyboard shortcuts</h2>
            <dl>
              {[
                ['Ctrl or ⌘ + 1–9', 'Switch to paper tab 1–9'],
                ['Ctrl or ⌘ + F / K', 'Search this paper'],
                ['Z / Esc', 'Enter / exit Zen mode'],
                ['Ctrl or ⌘ + / −', 'Zoom PDF in / out'],
                ['Ctrl or ⌘ + 0', 'Reset PDF zoom'],
                ['J / K', 'Next / previous page'],
                ['/', 'Search this paper'],
                ['H', 'Highlight selected text'],
                ['Double-click', 'Edit a highlight'],
                ['Right-click', 'Ask AI about a highlight'],
                ['Alt or Option + drag', 'Select precisely without snapping to words'],
                ['Ctrl or ⌘ + Z', 'Undo annotation'],
                ['Ctrl or ⌘ + Shift + Z', 'Redo annotation'],
                ['N', 'Annotate selection or start a new doubt'],
                ['[ / ]', 'Toggle library / AI chat'],
                ['Esc', 'Close a panel or dialog'],
                ['?', 'Show shortcuts'],
              ].map(([key, action]) => (
                <React.Fragment key={key}>
                  <dt>
                    <kbd>{key}</kbd>
                  </dt>
                  <dd>{action}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        </div>
      )}
      {projectModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setProjectModalOpen(false)
          }
        >
          <form className="settings-modal project-modal" onSubmit={createProject}>
            <div className="modal-header">
              <span className="modal-icon">
                <FolderKanban size={20} />
              </span>
              <button
                type="button"
                aria-label="Close new project"
                onClick={() => setProjectModalOpen(false)}
              >
                <X size={19} />
              </button>
            </div>
            <h2>New project</h2>
            <p>Group papers together and keep durable notes for this research project.</p>
            <label htmlFor="project-name">PROJECT NAME</label>
            <input
              id="project-name"
              autoFocus
              maxLength={80}
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="e.g. Interpretability reading"
            />
            <button
              className="primary-action import-button"
              type="submit"
              disabled={!projectName.trim()}
            >
              <Plus size={16} /> Create project
            </button>
          </form>
        </div>
      )}
      {manageProjectId && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setManageProjectId('')}
        >
          <div className="settings-modal project-manage-modal">
            <div className="modal-header">
              <span className="modal-icon">
                <Layers3 size={20} />
              </span>
              <button aria-label="Close project papers" onClick={() => setManageProjectId('')}>
                <X size={19} />
              </button>
            </div>
            <h2>
              Reading in{' '}
              {projects.find((project) => project.id === manageProjectId)?.name || 'project'}
            </h2>
            <p>
              Choose which papers and articles belong to this project. Imported papers are added
              automatically to the selected project.
            </p>
            <div className="project-check-list">
              {docs.map((doc) => (
                <label key={doc.id}>
                  <input
                    type="checkbox"
                    checked={
                      projects
                        .find((project) => project.id === manageProjectId)
                        ?.paperIds?.includes(doc.id) || false
                    }
                    onChange={() => toggleProjectPaper(manageProjectId, doc.id)}
                  />
                  <span>
                    <strong>{doc.name}</strong>
                    <small>{doc.subtitle}</small>
                  </span>
                </label>
              ))}
            </div>
            <button className="primary-action" onClick={() => setManageProjectId('')}>
              Done <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
      {addPaperOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !importBusy) {
              setAddPaperOpen(false);
            }
          }}
        >
          <form className="settings-modal add-paper-modal" onSubmit={importPaper}>
            <div className="modal-header">
              <span className="modal-icon">
                <BookOpenText size={20} />
              </span>
              <button
                type="button"
                aria-label="Close add paper"
                disabled={importBusy}
                onClick={() => setAddPaperOpen(false)}
              >
                <X size={19} />
              </button>
            </div>
            <h2>Add reading</h2>
            <div className="import-kind" role="group" aria-label="Import type">
              <button
                type="button"
                aria-pressed={importKind === 'paper'}
                onClick={() => {
                  setImportKind('paper');
                  setArxivInput('');
                  setImportError('');
                }}
              >
                Paper / PDF
              </button>
              <button
                type="button"
                aria-pressed={importKind === 'article'}
                onClick={() => {
                  setImportKind('article');
                  setArxivInput('');
                  setImportError('');
                }}
              >
                Blog / webpage
              </button>
            </div>
            <p>{getImportKindArticle()}</p>
            <label htmlFor="arxiv-input">{getImportKindArticle2()}</label>
            <input
              id="arxiv-input"
              autoFocus
              disabled={importBusy}
              value={arxivInput}
              onChange={(event) => {
                setArxivInput(event.target.value);
                setImportError('');
              }}
              placeholder={getImportKindArticlePlaceholder()}
            />
            <div className="import-hint">{getImportKindArticle3()}</div>
            {importError && (
              <div className="import-error" role="alert">
                {importError}
              </div>
            )}
            <button
              className="primary-action import-button"
              type="submit"
              disabled={importBusy || !arxivInput.trim()}
            >
              {renderImportBusy()}
            </button>
            <div className="import-divider">
              <span>or use a file</span>
            </div>
            <input
              ref={webpageInput}
              type="file"
              accept="text/html,.html,.htm"
              hidden
              onChange={importWebpageFile}
            />
            <button
              className="upload-pdf-button"
              type="button"
              disabled={importBusy}
              onClick={() => webpageInput.current?.click()}
            >
              <Globe size={18} /> Import saved webpage (.html)
            </button>
            <button
              className="upload-pdf-button"
              type="button"
              disabled={importBusy}
              onClick={() => fileInput.current?.click()}
            >
              <UploadCloud size={18} /> Upload PDF
            </button>
            <small className="import-footer">
              Your reading position, annotations, and doubts are saved separately for each document.
            </small>
          </form>
        </div>
      )}

      <Appearance hidden />
      {settingsOpen && renderDesktopApp()}
    </div>
  );
}
