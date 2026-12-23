import type { Attachment } from '../domain/types';

// The web build is for development only, so files last until the page is closed.
const files = new Map<string, string>();

export async function keepFile({ id }: Pick<Attachment, 'id' | 'mime'>, uri: string): Promise<void> {
  files.set(id, uri);
}
export const localUri = (file: Pick<Attachment, 'id'>): string | undefined => files.get(file.id);
export const dropFile = (file: Pick<Attachment, 'id'>): void => void files.delete(file.id);
export const dropAllFiles = (): void => files.clear();
