import React from 'react';
import { createRoot } from 'react-dom/client';
import './interface.css';
import './fonts.css';
import { useAppearance } from './useAppearance.js';
import AnnotationEditor from './AnnotationEditor.jsx';
const api = window.noteEditor;
function Editor({ initial, projects, projectId, showAI }) {
  useAppearance();
  React.useLayoutEffect(() => {
    api.size(document.body.offsetHeight);
  }, []);
  const close = () => api.finish({ action: 'close' });
  return (
    <AnnotationEditor
      floating
      annotationDraft={initial}
      showAI={showAI}
      onAsk={(mode, note) => api.finish({ action: 'ask', mode, note })}
      projects={projects}
      locationLabel="Section"
      annotationProjectId={projectId}
      onClose={close}
      onDelete={() => api.finish({ action: 'delete' })}
      onSave={(draft, project) => {
        api.finish({
          action: 'save',
          note: draft.note,
          color: draft.color,
          tagsText: draft.tagsText,
          linkToProject: draft.linkToProject,
          project,
        });
      }}
    />
  );
}
if (api) {
  const root = createRoot(document.getElementById('root'));
  api.open((data) => root.render(<Editor {...data} />));
  new ResizeObserver(() => api.size(document.body.offsetHeight)).observe(document.body);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') api.finish({ action: 'close' });
  });
}
