// Record one annotation and its linked entries, never entire documents or projects.
export function annotationChange(annotations, projects, id, item, note, linkId, entryId) {
  const index = annotations.findIndex((a) => a.id === id);
  const before = { item: annotations[index], links: [] };
  const after = { item, links: [] };
  for (const project of projects) {
    const entries = project.entries || [];
    const at = entries.findIndex((entry) => entry.annotationId === id);
    const entry = entries[at];
    const position = { projectId: project.id, index: at < 0 ? entries.length : at };
    if (entry) before.links.push({ ...position, entry });
    if (item && (entry || project.id === linkId)) {
      after.links.push({
        ...position,
        entry: {
          ...(entry || { id: entryId, annotationId: id, paperId: item.docId, page: item.page }),
          ...note,
        },
      });
    }
  }
  return { id, index: index < 0 ? annotations.length : index, before, after };
}

export function applyItem(current, change, target) {
  const next = current.filter((a) => a.id !== change.id);
  if (target.item) next.splice(change.index, 0, target.item);
  return next;
}

export function applyLinks(projects, change, target) {
  if (!change.before.links.length && !change.after.links.length) return projects;
  return projects.map((project) => {
    const link = target.links.find((l) => l.projectId === project.id);
    const current = project.entries || [];
    const entries = current.filter((entry) => entry.annotationId !== change.id);
    if (!link && entries.length === current.length) return project;
    if (link) entries.splice(link.index, 0, link.entry);
    return { ...project, entries };
  });
}

export function createAnnotationHistory() {
  const documents = new Map();
  return {
    clear: (id) => documents.delete(id),
    can: (id, action) => Boolean(documents.get(id)?.[action].length),
    record(id, change) {
      const undo = documents.get(id)?.undo || [];
      undo.push(change);
      if (undo.length > 100) undo.shift();
      documents.set(id, { undo, redo: [] });
    },
    step(id, action) {
      const stacks = documents.get(id);
      const change = stacks?.[action].pop();
      if (change) stacks[action === 'undo' ? 'redo' : 'undo'].push(change);
      return change;
    },
  };
}
