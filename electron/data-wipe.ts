import { rm } from 'node:fs/promises';

export async function wipeLocalData(filePath: string, remove: (path: string) => Promise<void> = (path) => rm(path, { force: true })) {
  await remove(filePath);
}
