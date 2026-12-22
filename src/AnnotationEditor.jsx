import React from 'react';
import { useNotePlacement } from './useNotePlacement.js';
import {
  annotationActions,
  draftsFor,
  draftKey,
  storeDraft,
  clearDraft,
} from './annotationDrafts.js';
import { Check, Trash2, X } from 'lucide-react';
import './annotationEditor.css';

export default function AnnotationEditor({
  annotationDraft: initial,
  onAsk,
  onPin,
  showAI = false,
  projects,
  annotationProjectId: initialProject,
  locationLabel,
  onClose,
  onSave,
  onDelete,
  floating = false,
  readerRef,
}) {
  const { cardRef, focusRef } = useNotePlacement(readerRef, initial);
  const [expanded, setExpanded] = React.useState(false);
  const [ai, setAI] = React.useState(showAI);
  const [recovered] = React.useState(() =>
    draftsFor(initial.docId).find((d) => draftKey(d.item) === draftKey(initial)),
  );
  // A saved mark may have been resized since its unfinished note was typed.
  const [draft, setDraft] = React.useState(() =>
    recovered
      ? {
          ...initial,
          note: recovered.item.note,
          tagsText: recovered.item.tagsText,
          linkToProject: recovered.item.linkToProject,
          color: recovered.item.color,
        }
      : initial,
  );
  const [annotationProjectId, setProject] = React.useState(recovered?.projectId ?? initialProject);
  const latest = React.useRef(draft);
  const [status, setStatus] = React.useState(recovered ? 'Draft restored' : '');
  function update(changes, project = annotationProjectId) {
    const next = { ...latest.current, ...changes };
    latest.current = next;
    setProject(project);
    setDraft(next);
    try {
      storeDraft(next, project);
      setStatus('Draft saved');
    } catch {
      setStatus('Draft could not be saved');
    }
  }
  function discard() {
    clearDraft(initial);
    onClose();
  }
  const form = (
    <form
      ref={cardRef}
      className="note-card"
      aria-label="Annotation"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft, annotationProjectId);
      }}
    >
      <header>
        <strong>{draft.id ? 'Edit note' : 'Add note'}</strong>
        <small>
          {locationLabel} {draft.page}
        </small>
        {initial.kind === 'Region' && onPin && (
          <button
            type="button"
            className="pin-action"
            title="Keep this region visible while reading"
            onClick={() => onPin(initial)}
          >
            Pin
          </button>
        )}
        <button
          className="note-ai-button"
          type="button"
          aria-expanded={ai}
          onClick={() => setAI(!ai)}
        >
          Ask AI
        </button>
        <button type="button" aria-label="Close annotation" title="Close (Esc)" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <blockquote title={draft.text} className={draft.color}>
        {draft.text}
      </blockquote>
      <textarea
        aria-label="Your note"
        autoFocus
        rows={3}
        placeholder="Write a note…"
        value={draft.note}
        onChange={(event) => update({ note: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form.requestSubmit();
          }
        }}
      />
      {ai && (
        <div className="note-ai-actions">
          {annotationActions.map(([key, label]) => (
            <button type="button" key={key} onClick={() => onAsk(key, draft.note)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {status && (
        <div className="draft-state">
          <small role="status">{status}</small>
          <button type="button" onClick={discard}>
            Discard draft
          </button>
        </div>
      )}
      <footer>
        {['yellow', 'green', 'blue'].map((color) => (
          <button
            key={color}
            type="button"
            className={'swatch ' + color}
            aria-label={color + ' annotation'}
            aria-pressed={draft.color === color}
            onClick={() => update({ color })}
          />
        ))}
        {draft.id && !draft.embedded && (
          <button
            type="button"
            title="Delete annotation"
            aria-label="Delete annotation"
            onClick={onDelete}
          >
            <Trash2 size={15} />
          </button>
        )}
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          Options
        </button>
        <button type="submit" title="Enter to save, Shift+Enter for a new line">
          <Check size={15} />
          Save
        </button>
      </footer>
      {expanded && (
        <div className="note-options">
          <label>
            Tags
            <input
              placeholder="Comma separated"
              value={draft.tagsText ?? (draft.tags || []).join(', ')}
              onChange={(event) => update({ tagsText: event.target.value })}
            />
          </label>
          {projects.length > 0 && (
            <label>
              Link to project notes
              <select
                value={draft.linkToProject ? annotationProjectId : ''}
                onChange={(event) => {
                  update({ linkToProject: Boolean(event.target.value) }, event.target.value);
                }}
              >
                <option value="">No new link</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </form>
  );
  if (floating) return form;
  return (
    <div
      className="modal-backdrop note-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div ref={focusRef} className="passage-focus" aria-hidden="true" />
      {form}
    </div>
  );
}
