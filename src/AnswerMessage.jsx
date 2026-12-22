import React from 'react';
import { ExternalLink } from 'lucide-react';
import RichText from './RichText.jsx';

const SWITCH_MESSAGES = {
  provider_fallback: 'The preferred provider failed. The backup provider answered.',
  vision_model: 'Switched to a vision-capable model to read the image.',
  free_model_fallback: 'OpenRouter switched to another verified free model.',
  rate_limit: 'Preferred model hit a rate limit. Switched automatically.',
};
const seconds = (ms) => `${(Number(ms) / 1000).toFixed(2)}s`;

function AnswerTimings({ timings, retrieval }) {
  if (!timings) {
    return null;
  }
  return (
    <details className="answer-timings">
      <summary>
        Timing details ·{' '}
        {seconds(timings.server?.['Server total'] || timings.client?.['Client total'] || 0)}
      </summary>
      <div>
        {Number.isInteger(retrieval?.cachedPapers) && (
          <span>
            Paper text reused<b>{retrieval.cachedPapers} papers</b>
          </span>
        )}
        {['client', 'server'].map((group) =>
          Object.entries(timings[group] || {}).map(([name, ms]) => {
            const getGroupClient = () => {
              if (group === 'client') {
                return 'Client';
              }
              return 'Server';
            };
            return (
              <span key={`${group}-${name}`}>
                {getGroupClient()} · {name}
                <b>{seconds(ms)}</b>
              </span>
            );
          }),
        )}
        {(timings.inference || []).map((item, index) => {
          const getItemOutcomeError = () => {
            if (item.outcome === 'error') {
              return ' · failed';
            }
            return '';
          };
          return (
            <span key={index}>
              {item.stage} · {item.provider}
              {getItemOutcomeError()}
              <b>{seconds(item.ms)}</b>
            </span>
          );
        })}
      </div>
    </details>
  );
}

// Rendering an answer is independent of workspace state. The workspace supplies
// the actions for navigation and saving; this component only displays the result.
export default function AnswerMessage({
  message,
  models,
  documents,
  activeDoc,
  docId,
  locationLabel,
  projects,
  notes,
  onCitation,
  onPage,
}) {
  const getMessageProvider = () => {
    if (message.provider) {
      return `${message.provider} · `;
    }
    return '';
  };

  const getMessageRetrieval = () => {
    if (message.retrieval) {
      return `SEARCHED ${message.retrieval.indexedPages} PAGES · EVIDENCE`;
    }
    return 'PAPER CONTEXT';
  };

  function getSaveNoteLabel() {
    if (notes.saving) {
      return 'Shortening…';
    }
    if (saved) {
      return 'Saved to notes';
    }
    return 'Add to project notes';
  }

  const project = projects.find((item) => item.id === notes.projectId);
  const saved = project?.entries?.some((entry) => entry.messageId === message.id);
  const modelName =
    models.find((item) => item.id === message.model)?.name ||
    message.modelName ||
    message.model ||
    'GPT-OSS 120B';

  return (
    <div className="assistant-message">
      <div className="answer-byline">
        <strong>PaperReader</strong>
        <span>
          {getMessageProvider()}
          {modelName}
        </span>
      </div>
      {message.modelSwitch && (
        <div className="model-switch-note">
          {SWITCH_MESSAGES[message.modelSwitch.reason] ||
            'Preferred model was unavailable. Switched automatically.'}
        </div>
      )}
      <RichText
        text={message.content}
        evidence={message.evidence}
        documents={documents}
        docId={docId}
        onCitation={onCitation}
      />
      <div className="save-answer-row">
        {notes.showProjectPicker && (
          <select
            aria-label="Choose a project for these notes"
            value={notes.projectId || ''}
            onChange={(event) => notes.onSelectProject(event.target.value)}
          >
            <option value="">Choose project…</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={notes.onSave}
          disabled={!notes.projectId || notes.saving || saved}
          title="Save a concise summary to project notes"
        >
          {getSaveNoteLabel()}
        </button>
      </div>
      {notes.error && (
        <div className="note-save-error" role="alert">
          {notes.error}
        </div>
      )}
      {Boolean(
        message.agents?.length ||
        message.timings ||
        message.evidence?.length ||
        message.paperPages?.length ||
        message.sources?.length,
      ) && (
        <details className="answer-details">
          <summary>Sources and details</summary>
          {message.evidence?.length > 0 && (
            <div className="evidence-list">
              <strong>Source passages</strong>
              {message.evidence.map((source, index) => {
                const getDocumentsFindDocDoc = () => {
                  if (
                    documents.find((doc) => doc.id === (source.docId || docId))?.kind === 'article'
                  ) {
                    return '§';
                  }
                  return 'p.';
                };
                return (
                  <button
                    key={`${source.label}:${source.page}:${index}`}
                    onClick={() => onCitation(source)}
                    title="Preview this passage"
                  >
                    <span>
                      {source.title || activeDoc.name} · {getDocumentsFindDocDoc()} {source.page}
                    </span>
                    <q>{source.quote}</q>
                  </button>
                );
              })}
            </div>
          )}
          {!message.evidence?.length && message.paperPages?.length > 0 && (
            <div className="paper-pages">
              <span>{getMessageRetrieval()}</span>
              {message.paperPages.map((page) => (
                <button key={page} onClick={() => onPage(page)}>
                  {locationLabel} {page}
                </button>
              ))}
            </div>
          )}
          {message.sources?.length > 0 && (
            <div className="source-list">
              <strong>Sources explored</strong>
              {message.sources.map((source, index) => {
                const getSourceTitle = () => {
                  if (source.title.length > 44) {
                    return `${source.title.slice(0, 44).trim()}…`;
                  }
                  return source.title;
                };
                return (
                  <a key={index} href={source.url} target="_blank" rel="noopener noreferrer">
                    <span>{source.kind}</span>
                    {getSourceTitle()} <ExternalLink size={12} />
                  </a>
                );
              })}
            </div>
          )}
          {message.agents?.length > 0 && (
            <div className="agent-trail" aria-label="Agents used">
              {message.agents.map((agent) => (
                <span key={agent}>{agent}</span>
              ))}
            </div>
          )}
          <AnswerTimings timings={message.timings} retrieval={message.retrieval} />
        </details>
      )}
    </div>
  );
}
