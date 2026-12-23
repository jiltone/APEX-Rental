import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Letters, digits, dashes and one extension, so any app can open it. */
const safeName = (name: string) => name.replace(/[^\w.-]+/g, '-');

async function share(file: File, mimeType: string) {
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: file.name });
}

export async function shareFile(name: string, mimeType: string, data: string | Uint8Array): Promise<void> {
  const file = new File(Paths.cache, safeName(name));
  if (file.exists) file.delete();
  file.create();
  await file.write(data);
  await share(file, mimeType);
}

export async function sharePdf(name: string, html: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const target = new File(Paths.cache, safeName(`${name}.pdf`));
  if (target.exists) target.delete();
  await new File(uri).move(target);
  await share(target, 'application/pdf');
}

export const readText = async (asset: { uri: string }): Promise<string> => new File(asset.uri).text();
