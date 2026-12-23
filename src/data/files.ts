import { Directory, File, Paths } from 'expo-file-system';
import type { Attachment } from '../domain/types';

const folder = new Directory(Paths.document, 'attachments');
const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png' };
type Stored = Pick<Attachment, 'id' | 'mime'>;
/** The extension lets other apps open the file. */
const local = ({ id, mime }: Stored) => new File(folder, `${id}.${EXTENSION[mime] ?? 'jpg'}`);

/** Keeps a copy on this phone, so documents open offline and can be uploaded later. */
export async function keepFile(file: Stored, uri: string): Promise<void> {
  if (!folder.exists) folder.create({ intermediates: true });
  await new File(uri).copy(local(file));
}

export const localUri = (file: Stored): string | undefined =>
  local(file).exists ? local(file).uri : undefined;

export function dropFile(file: Stored): void {
  if (local(file).exists) local(file).delete();
}

export function dropAllFiles(): void {
  if (folder.exists) folder.delete();
}
