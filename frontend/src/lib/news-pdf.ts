/** Browser-only export: no upload, persistence, publication or new API permissions. */
export async function downloadNewsPdf(node: HTMLElement, title: string) {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  await document.fonts.ready;
  await Promise.all(Array.from(node.querySelectorAll('img')).map(async image => {
    await image.decode();
    if (!image.naturalWidth) throw new Error('No se pudo cargar una imagen de la noticia.');
  }));
  if (node.dataset.originalArtwork === 'true') {
    const image = node.querySelector('img');
    if (!image?.naturalWidth) throw new Error('Falta el JPG original.');
    const response = await fetch(image.src, { credentials: 'same-origin' });
    if (!response.ok) throw new Error('No se pudo descargar el JPG original.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    pdf.setProperties({ title: title.slice(0, 200), subject: 'Noticia Talca', creator: 'Talca Capital Humano' });
    const width = pdf.internal.pageSize.getWidth(), height = pdf.internal.pageSize.getHeight();
    const scale = Math.min((width - 16) / image.naturalWidth, (height - 16) / image.naturalHeight);
    // Embed the original JPEG stream, without rasterizing HTML or recompressing.
    pdf.addImage(bytes, 'JPEG', (width - image.naturalWidth * scale) / 2, 8, image.naturalWidth * scale, image.naturalHeight * scale);
    downloadBlob(pdf.output('blob'), title);
    return;
  }
  const canvas = await toCanvas(node, {
    // Freeze the displayed color; a hard-coded white override hides white text.
    style: { backgroundColor: getComputedStyle(node).backgroundColor },
    pixelRatio: Math.min(2, 14000 / Math.max(1, node.scrollHeight)),
    cacheBust: false,
    includeQueryParams: true,
    fetchRequestInit: { credentials: 'same-origin' },
  });
  if (!canvas.width || !canvas.height) throw new Error('La noticia no tiene contenido para exportar.');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: title.slice(0, 200), subject: 'Noticia Talca', creator: 'Talca Capital Humano' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const width = pageWidth - margin * 2;
  const height = pageHeight - margin * 2;
  if (canvas.height / canvas.width <= 2.2) {
    // A normal poster stays on one page, in full and without distortion.
    const scale = Math.min(width / canvas.width, height / canvas.height);
    const imageWidth = canvas.width * scale;
    pdf.addImage(canvas.toDataURL('image/jpeg', .96), 'JPEG', (pageWidth - imageWidth) / 2, margin, imageWidth, canvas.height * scale);
  } else {
    // Long messages/lists continue on further pages rather than losing content.
    const rows = Math.max(1, Math.floor(height * canvas.width / width));
    for (let offset = 0; offset < canvas.height; offset += rows) {
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = Math.min(rows, canvas.height - offset);
      const context = slice.getContext('2d');
      if (!context) throw new Error('No se pudo preparar el PDF.');
      context.drawImage(canvas, 0, offset, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (offset) pdf.addPage();
      pdf.addImage(slice.toDataURL('image/jpeg', .96), 'JPEG', margin, margin, width, slice.height * width / canvas.width);
      slice.width = slice.height = 0;
    }
  }
  downloadBlob(pdf.output('blob'), title);
}

function downloadBlob(blob: Blob, title: string) {
  const filename = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'noticia';
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `talca-${filename}.pdf`;
  anchor.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 60000);
}
