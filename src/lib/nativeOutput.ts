import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import { db, type ImageRecord, type Project } from '../db/schema';
import { extFromType, withMediaType } from './image';
import { isNative } from './native';

const jobPrefix = 'native-output:job:';
const folderPrefix = 'native-output:folder:';
export const isNativeOutputSetting = (key: string) => key.startsWith('native-output:');

/** '' = the project folder, 'rejected' = its rejected/ subfolder (images that failed the AI check) */
export type OutputPlace = '' | 'rejected';

interface OutputJob {
  id: string;
  folder: string;
  /** where the file should end up; it is moved there when it was already saved elsewhere */
  sub?: OutputPlace;
}

const placeOf = (image: ImageRecord): OutputPlace => (image.params?.check === 'fail' ? 'rejected' : '');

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
    value: { id: image.id, folder, sub: placeOf(image) } satisfies OutputJob,
  })));
}

/**
 * An image failed the AI check ('rejected') or was approved after all (''): its file moves to that place.
 * Runs in the background like saving; an image that isn't saved yet is simply saved there.
 */
export async function moveNativeOutput(image: ImageRecord, sub: OutputPlace) {
  if (!isNative) return;
  const project = await db.projects.get(image.projectId);
  if (!project) return;
  await db.transaction('rw', db.settings, async () => {
    await enqueueNativeOutput(project, [{ ...image, params: { ...image.params, check: sub === 'rejected' ? 'fail' : 'approved' } }]);
  });
  void flushNativeOutput();
}

export interface NativeOutputRoot {
  /** the folder project folders go into (a path on Windows, a storage label on Android) */
  root: string;
  /** a folder the user picked; false = the default */
  custom: boolean;
  cancelled?: boolean;
}

export const nativeOutputRoot = () => invoke<NativeOutputRoot>('media_output_root');
/** Opens the system folder picker. New saves go to the picked folder; files already saved stay where they are. */
export const chooseNativeOutputRoot = () => invoke<NativeOutputRoot>('choose_media_output_root');
export const resetNativeOutputRoot = () => invoke<NativeOutputRoot>('reset_media_output_root');

async function writeMedia(job: OutputJob, image: ImageRecord) {
  // records saved before types were checked can still say application/octet-stream
  const blob = await withMediaType(image.blob);
  const mime = blob.type.split(';')[0];
  const ext = extFromType(mime);
  const sub = job.sub ?? '';
  // already saved (here or in the other place): move it if needed, nothing to write
  if (await invoke<boolean>('place_media', { folder: job.folder, name: `${job.id}.${ext}`, mime, sub })) return;
  const chunkSize = 1024 * 1024;
  if (!blob.size) throw new Error('The media file is empty.');
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const bytes = await blob.slice(offset, offset + chunkSize).arrayBuffer();
    await invoke('stage_media_chunk', bytes, {
      headers: { 'x-alembic-id': job.id, 'x-alembic-offset': String(offset) },
    });
  }
  await invoke('publish_media', { id: job.id, folder: job.folder, extension: ext, mime, size: blob.size, sub });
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
        // a newer job for the same image (rejected / approved meanwhile) stays queued
        await db.transaction('rw', db.settings, async () => {
          const now = (await db.settings.get(entry.key))?.value as OutputJob | undefined;
          if (!now || (now.sub ?? '') === (job.sub ?? '')) await db.settings.delete(entry.key);
          else requested = true;
        });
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

/**
 * The images were deleted in Alembic: their saved files go too (from the project folder or rejected/), and their
 * pending saves are dropped. projectGone also removes the empty project folder and forgets it.
 */
export async function removeNativeOutput(projectId: string, images: ImageRecord[], projectGone = false) {
  if (!isNative || !images.length) return;
  const folderKey = folderPrefix + projectId;
  const folder = (await db.settings.get(folderKey))?.value as string | undefined;
  await db.settings.bulkDelete(images.map((i) => jobPrefix + i.id));
  if (!folder) return;
  try {
    await invoke('remove_media', {
      folder,
      files: await Promise.all(images.map(async (i) => {
        const mime = (await withMediaType(i.blob)).type.split(';')[0];
        return { name: `${i.id}.${extFromType(mime)}`, mime };
      })),
      project: projectGone,
    });
    if (projectGone) await db.settings.delete(folderKey);
  } catch (error) {
    useNativeOutput.setState({ error: `Could not remove saved files: ${String(error)}` });
  }
}
