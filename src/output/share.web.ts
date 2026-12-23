export async function shareFile(name: string, mimeType: string, data: string | Uint8Array): Promise<void> {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Browsers save PDFs from their print dialog. */
export async function sharePdf(_name: string, html: string): Promise<void> {
  const page = window.open('', '_blank');
  if (!page) throw new Error('The browser blocked the print window.');
  page.document.write(html);
  page.document.close();
  page.print();
}

export const readText = async (asset: { uri: string }): Promise<string> => (await fetch(asset.uri)).text();
