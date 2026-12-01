import { PDFDocument, PDFHexString, PDFName, PDFArray, PDFDict, PDFString } from 'pdf-lib';

const COLORS = { yellow: [1, 0.86, 0.28], green: [0.45, 0.8, 0.57], blue: [0.43, 0.72, 0.94] };

function locatedRects(annotation, textContent, viewport) {
  const items = textContent.items.filter((item) => typeof item.str === 'string' && item.str);
  let text = '';
  const positions = [];
  items.forEach((item, itemIndex) => {
    if (text && !text.endsWith(' ') && !/^\s/.test(item.str)) {
      text += ' ';
      positions.push(null);
    }
    for (let charIndex = 0; charIndex < item.str.length; charIndex++) {
      if (/\s/.test(item.str[charIndex])) {
        text += ' ';
      } else {
        text += item.str[charIndex].toLowerCase();
      }

      positions.push({ item, itemIndex, charIndex });
    }
  });
  const needle = annotation.text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!needle) return [];
  const matches = [];
  for (let start = text.indexOf(needle); start >= 0; start = text.indexOf(needle, start + 1)) {
    matches.push(start);
  }
  if (!matches.length) {
    return [];
  }
  let start;
  if (Number.isInteger(annotation.anchorSpanIndex)) {
    start = matches.reduce(
      (best, candidate) => {
        const position = positions[candidate];
        let distance;
        if (position) {
          distance =
            Math.abs(position.itemIndex - annotation.anchorSpanIndex) * 100000 +
            Math.abs(position.charIndex - (annotation.anchorCharOffset || 0));
        } else {
          distance = Infinity;
        }
        if (distance < best.distance) {
          return { start: candidate, distance };
        } else {
          return best;
        }
      },
      { start: matches[0], distance: Infinity },
    ).start;
  } else {
    start = matches[0];
  }
  const groups = new Map();
  for (let index = start; index < start + needle.length; index++) {
    const position = positions[index];
    if (!position) {
      continue;
    }
    const group = groups.get(position.itemIndex) || {
      item: position.item,
      from: position.charIndex,
      to: position.charIndex + 1,
    };
    group.from = Math.min(group.from, position.charIndex);
    group.to = Math.max(group.to, position.charIndex + 1);
    groups.set(position.itemIndex, group);
  }
  return [...groups.values()].map(({ item, from, to }) => {
    const [a, b, c, d, e, f] = viewport.transform;
    const [g, h, i, j, k, l] = item.transform;
    const transform = [
      a * g + c * h,
      b * g + d * h,
      a * i + c * j,
      b * i + d * j,
      a * k + c * l + e,
      b * k + d * l + f,
    ];
    const height = Math.max(2, Math.hypot(transform[2], transform[3]));
    const width = Math.max(2, item.width * viewport.scale);
    return {
      x: (transform[4] + (width * from) / item.str.length) / viewport.width,
      y: (transform[5] - height) / viewport.height,
      w: (width * (to - from)) / item.str.length / viewport.width,
      h: height / viewport.height,
    };
  });
}

const savedPrefix = 'PaperReader:';
const fieldText = (dict, name) => {
  const value = dict?.lookup(PDFName.of(name));
  if (value instanceof PDFHexString || value instanceof PDFString) return value.decodeText();
  return '';
};

export async function savedPdfAnnotations(bytes) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const saved = new Map();
  for (const page of document.getPages()) {
    for (const ref of page.node.Annots()?.asArray() || []) {
      const dict = document.context.lookup(ref);
      if (!(dict instanceof PDFDict)) continue;
      const name = fieldText(dict, 'NM');
      if (!name.startsWith(savedPrefix) || !ref.objectNumber) continue;
      saved.set(`${ref.objectNumber}R`, {
        id: name.slice(savedPrefix.length),
        owner: fieldText(dict, 'PaperReaderDoc'),
        paired: name.endsWith('-note') && dict.get(PDFName.of('Subtype')) === PDFName.of('Text'),
        note: fieldText(dict, 'Contents'),
        region: dict.get(PDFName.of('Subtype')) === PDFName.of('Square'),
        tags: fieldText(dict, 'Subj')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
      });
    }
  }
  return saved;
}

function removeAnnotations(output, annotations, removed, writeBack) {
  const removals = new Map();
  for (const item of removed) {
    if (!removals.has(item.page)) removals.set(item.page, new Set());
    removals.get(item.page).add(item.pdfObjectId);
  }
  const replaced = new Set(
    [...annotations, ...removed]
      .filter((item) => !item.embedded)
      .map((item) => item.pdfName || item.id),
  );
  for (const [index, page] of output.getPages().entries()) {
    const entries = page.node.Annots();
    if (!entries) continue;
    for (let offset = entries.size() - 1; offset >= 0; offset--) {
      const ref = entries.get(offset);
      const dict = output.context.lookup(ref);
      if (!(dict instanceof PDFDict)) continue;
      const name = fieldText(dict, 'NM');
      const owned = name.startsWith(savedPrefix);
      let id = name.slice(savedPrefix.length);
      if (dict.get(PDFName.of('Subtype')) === PDFName.of('Text')) id = id.replace(/-note$/, '');
      if (
        (owned && replaced.has(id)) ||
        (writeBack && ref.objectNumber && removals.get(index + 1)?.has(`${ref.objectNumber}R`))
      ) {
        entries.remove(offset);
        if (ref.objectNumber && dict.has(PDFName.of('Popup'))) {
          const popup = dict.get(PDFName.of('Popup'));
          const popupIndex = entries.asArray().indexOf(popup);
          if (popupIndex >= 0) {
            entries.remove(popupIndex);
            if (popupIndex < offset) offset--;
          }
        }
      }
    }
  }
}

export async function createAnnotatedPdf(
  sourceBytes,
  sourcePdf,
  annotations,
  { writeBack = false, removed = [] } = {},
) {
  const output = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  removeAnnotations(output, annotations, removed, writeBack);
  const nameFor = (id) => PDFHexString.fromText(writeBack ? savedPrefix + id : id);
  const ownerFor = (annotation) => {
    if (!writeBack || !annotation.docId) return {};
    return { PaperReaderDoc: PDFHexString.fromText(annotation.pdfOwner || annotation.docId) };
  };
  for (const annotation of annotations.filter((item) => item.embedded && item.edited)) {
    const page = output.getPage(annotation.page - 1);
    const entries = page?.node.Annots();
    if (!entries) {
      throw new Error(`Could not update imported annotation on page ${annotation.page}.`);
    }
    const wantedRef = /^([0-9]+)R$/.exec(annotation.pdfObjectId || '');
    let original;
    for (const ref of entries.asArray()) {
      const dict = output.context.lookup(ref, PDFDict);
      const rect = dict
        ?.lookup(PDFName.of('Rect'), PDFArray)
        ?.asArray()
        .map((value) => value.asNumber());
      const matchingRef = wantedRef && ref.objectNumber === Number(wantedRef[1]);
      const matchingRect =
        annotation.originalRect?.length === 4 &&
        rect?.every((value, index) => Math.abs(value - annotation.originalRect[index]) < 0.01);
      if (matchingRef || (!wantedRef && matchingRect)) {
        original = dict;
        break;
      }
    }
    if (!original) {
      throw new Error(`Could not locate imported annotation on page ${annotation.page}.`);
    }
    original.set(PDFName.of('Contents'), PDFHexString.fromText(annotation.note || ''));
    original.set(PDFName.of('C'), output.context.obj(COLORS[annotation.color] || COLORS.yellow));
    if (['Highlight', 'Underline'].includes(annotation.kind)) {
      original.set(PDFName.of('Subtype'), PDFName.of(annotation.kind));
    }
    if (['Highlight', 'Underline', 'Squiggle', 'Strikeout'].includes(annotation.kind)) {
      original.delete(PDFName.of('AP'));
    }
    if (annotation.tags?.length) {
      original.set(PDFName.of('Subj'), PDFHexString.fromText(annotation.tags.join(', ')));
    }
  }
  const additions = annotations.filter((item) => !item.embedded);
  for (const pageNumber of [...new Set(additions.map((item) => item.page))]) {
    if (pageNumber < 1 || pageNumber > output.getPageCount()) {
      continue;
    }
    const sourcePage = await sourcePdf.getPage(pageNumber);
    const viewport = sourcePage.getViewport({ scale: 1 });
    let textContent;
    if (additions.some((item) => item.page === pageNumber && !item.rects?.length)) {
      textContent = await sourcePage.getTextContent();
    } else {
      textContent = null;
    }
    const outputPage = output.getPage(pageNumber - 1);
    for (const annotation of additions.filter((item) => item.page === pageNumber)) {
      const getSubtype = () => {
        if (annotation.kind === 'Underline') {
          return 'Underline';
        }
        return 'Highlight';
      };
      const getAnnotationKindComment = () => {
        if (annotation.kind === 'Comment') {
          return '';
        }
        return annotation.note || (writeBack ? '' : annotation.text);
      };
      const getAnnotationTags2 = () => {
        if (annotation.tags?.length) {
          return { Subj: PDFHexString.fromText(annotation.tags.join(', ')) };
        }
        return {};
      };

      let rects;
      if (annotation.rects?.length) {
        rects = annotation.rects;
      } else {
        rects = locatedRects(annotation, textContent, viewport);
      }
      const pdfName = annotation.pdfName || annotation.id || '';
      if (annotation.kind === 'Region') {
        const getAnnotationTags = () => {
          if (annotation.tags?.length) {
            return { Subj: PDFHexString.fromText(annotation.tags.join(', ')) };
          }
          return {};
        };

        const rect = rects[0];
        if (!rect) {
          if (writeBack) throw new Error('Could not locate the annotated region.');
          continue;
        }
        const topLeft = viewport.convertToPdfPoint(
          rect.x * viewport.width,
          rect.y * viewport.height,
        );
        const bottomRight = viewport.convertToPdfPoint(
          (rect.x + rect.w) * viewport.width,
          (rect.y + rect.h) * viewport.height,
        );
        const box = [
          Math.min(topLeft[0], bottomRight[0]),
          Math.min(topLeft[1], bottomRight[1]),
          Math.max(topLeft[0], bottomRight[0]),
          Math.max(topLeft[1], bottomRight[1]),
        ];
        const ref = output.context.register(
          output.context.obj({
            Type: 'Annot',
            Subtype: 'Square',
            Rect: box,
            C: COLORS[annotation.color] || COLORS.yellow,
            F: 4,
            Contents: PDFHexString.fromText(annotation.note || annotation.text),
            T: PDFHexString.fromText('PaperReader'),
            NM: nameFor(pdfName),
            ...ownerFor(annotation),
            BS: { Type: 'Border', W: 2 },
            ...getAnnotationTags(),
          }),
        );
        outputPage.node.addAnnot(ref);
        continue;
      }
      const quads = [];
      const bounds = [];
      for (const rect of rects) {
        if (
          ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) ||
          rect.w <= 0 ||
          rect.h <= 0
        ) {
          continue;
        }
        const x1 = rect.x * viewport.width,
          x2 = (rect.x + rect.w) * viewport.width;
        const y1 = rect.y * viewport.height,
          y2 = (rect.y + rect.h) * viewport.height;
        const topLeft = viewport.convertToPdfPoint(x1, y1);
        const topRight = viewport.convertToPdfPoint(x2, y1);
        const bottomLeft = viewport.convertToPdfPoint(x1, y2);
        const bottomRight = viewport.convertToPdfPoint(x2, y2);
        quads.push(...topLeft, ...topRight, ...bottomLeft, ...bottomRight);
        bounds.push(topLeft, topRight, bottomLeft, bottomRight);
      }
      if (!quads.length) {
        if (writeBack) throw new Error('Could not locate the annotated passage.');
        continue;
      }
      const xs = bounds.map((point) => point[0]),
        ys = bounds.map((point) => point[1]);
      const color = COLORS[annotation.color] || COLORS.yellow;
      const ref = output.context.register(
        output.context.obj({
          Type: 'Annot',
          Subtype: getSubtype(),
          Rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
          QuadPoints: quads,
          C: color,
          CA: 0.38,
          F: 4,
          Contents: PDFHexString.fromText(getAnnotationKindComment()),
          T: PDFHexString.fromText('PaperReader'),
          NM: nameFor(pdfName),
          ...ownerFor(annotation),
          ...getAnnotationTags2(),
        }),
      );
      outputPage.node.addAnnot(ref);
      if (annotation.kind === 'Comment') {
        const getAnnotationTags3 = () => {
          if (annotation.tags?.length) {
            return { Subj: PDFHexString.fromText(annotation.tags.join(', ')) };
          }
          return {};
        };

        const rect = rects[0];
        const point = viewport.convertToPdfPoint(rect.x * viewport.width, rect.y * viewport.height);
        const noteRef = output.context.register(
          output.context.obj({
            Type: 'Annot',
            Subtype: 'Text',
            Rect: [point[0], point[1] - 16, point[0] + 16, point[1]],
            C: color,
            F: 4,
            Contents: PDFHexString.fromText(annotation.note || ''),
            T: PDFHexString.fromText('PaperReader'),
            NM: nameFor(`${pdfName}-note`),
            ...ownerFor(annotation),
            ...getAnnotationTags3(),
          }),
        );
        outputPage.node.addAnnot(noteRef);
      }
    }
  }
  return output.save();
}
