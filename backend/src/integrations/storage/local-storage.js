import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../../common/config/env.js';

const root = path.resolve(process.cwd(), config.storageDir);
const incoming = path.join(root, '.incoming');

export const storagePaths = { root, incoming };

export const initializeStorage = async () => {
  await fs.mkdir(incoming, { recursive: true });
  const abandonedUploads = await fs.readdir(incoming);
  await Promise.all(abandonedUploads.map((filename) => fs.rm(path.join(incoming, filename), { recursive: true, force: true })));
};

export const createStorageKey = () => `${randomUUID()}.pdf`;

export const resolveStoragePath = (key) => {
  if (!/^[a-f\d-]{36}\.pdf$/i.test(key)) throw new Error('Invalid storage key');
  return path.join(root, key);
};

export const temporaryPath = (filename) => path.join(incoming, filename);

export const commitUpload = async (tempPath, key) => {
  await fs.rename(tempPath, resolveStoragePath(key));
};

export const removeFile = async (keyOrPath, { temporary = false } = {}) => {
  const target = temporary ? path.join(incoming, path.basename(keyOrPath)) : resolveStoragePath(keyOrPath);
  await fs.rm(target, { force: true });
};

export const readStorageFile = (key) => fs.readFile(resolveStoragePath(key));
