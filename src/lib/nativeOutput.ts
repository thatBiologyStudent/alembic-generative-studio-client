import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import { db, type ImageRecord, type Project } from '../db/schema';
import { extFromType } from './image';
import { isNative } from './native';

const jobPrefix = 'native-output:job:';
const folderPrefix = 'native-output:folder:';
export const isNativeOutputSetting = (key: string) => key.startsWith('native-output:');

interface OutputJob {
  id: string;
  folder: string;
}

export const useNativeOutput = create<{ pending: number; error?: string }>(() => ({ pending: 0 }));

function safeFolder(name: string): string {
  const clean = name.normalize('NFC')
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '');
  const folder = Array.from(clean).slice(0, 64).join('').replace(/[. ]+$/g, '') || 'Project';
  return /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(folder) ? '_' + folder : folder;
}

/** Called in the same IndexedDB transaction as the new gallery record. */
export async function enqueueNativeOutput(project: Project, images: ImageRecord[]) {
  if (!isNative || images.length === 0) return;
  const folderKey = folderPrefix + project.id;
  let folder = (await db.settings.get(folderKey))?.value as string | undefined;
  if (!folder) {
    const used = new Set((await db.settings.where('key').startsWith(folderPrefix).toArray())
      .map((entry) => String(entry.value).toLowerCase()));
    const base = safeFolder(project.name);
    folder = base;
    for (let suffix = 2; used.has(folder.toLowerCase()); suffix++) folder = `${base} (${suffix})`;
    await db.settings.put({ key: folderKey, value: folder });
  }
  await db.settings.bulkPut(images.map((image) => ({
    key: jobPrefix + image.id,
    value: { id: image.id, folder } satisfies OutputJob,
  })));
}

export async function nativeOutputRoot(): Promise<string> {
  return invoke('media_output_root');
}

async function writeMedia(job: OutputJob, image: ImageRecord) {
  const { blob } = image;
  const mime = blob.type.split(';')[0];
  const ext = extFromType(mime);
  const chunkSize = 1024 * 1024;
  if (!blob.size) throw new Error('The media file is empty.');
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const bytes = await blob.slice(offset, offset + chunkSize).arrayBuffer();
    await invoke('stage_media_chunk', bytes, {
      headers: { 'x-alembic-id': job.id, 'x-alembic-offset': String(offset) },
    });
  }
  await invoke('publish_media', { id: job.id, folder: job.folder, extension: ext, mime, size: blob.size });
}

let flushing: Promise<void> | undefined;
let requested = false;

async function drainOutput() {
  while (requested) {
    requested = false;
    const jobs = await db.settings.where('key').startsWith(jobPrefix).toArray();
    useNativeOutput.setState({ pending: jobs.length, error: undefined });
    for (const entry of jobs) {
      const job = entry.value as OutputJob;
      try {
        const image = await db.images.get(job.id);
        if (image) await writeMedia(job, image);
        await db.settings.delete(entry.key);
        useNativeOutput.setState((state) => ({ pending: state.pending - 1 }));
      } catch (error) {
        useNativeOutput.setState({ error: String(error) });
      }
    }
  }
}

export function flushNativeOutput(): Promise<void> {
  if (!isNative) return Promise.resolve();
  requested = true;
  flushing ??= drainOutput()
    .catch((error) => { useNativeOutput.setState({ error: String(error) }); })
    .finally(() => {
      flushing = undefined;
      if (requested) void flushNativeOutput();
    });
  return flushing;
}
