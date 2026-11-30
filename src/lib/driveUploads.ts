import { create } from 'zustand'
import { bumpDrive, drive, useBackend } from './backend.ts'

interface DriveUpload {
  id: number
  directory: string
  path: string
  name: string
  size: number
  sent: number
  status: 'queued' | 'uploading' | 'complete' | 'failed'
  file: File | null
  error?: string
}

export const useDriveUploads = create<{ uploads: DriveUpload[] }>(() => ({ uploads: [] }))
const MAX_PARALLEL_UPLOADS = 3
const activePaths = new Set<string>()
let nextId = 0

useBackend.subscribe((state, previous) => {
  if (!state.authed && previous.authed) useDriveUploads.setState({ uploads: [] })
})

function updateUpload(id: number, update: Partial<DriveUpload>) {
  useDriveUploads.setState(({ uploads }) => ({
    uploads: uploads.map((item) => item.id === id ? { ...item, ...update } : item),
  }))
}

async function uploadFile(item: DriveUpload, file: File) {
  activePaths.add(item.path)
  updateUpload(item.id, { status: 'uploading' })
  try {
    await drive.upload(item.path, file, (sent) => {
      updateUpload(item.id, { sent: Math.min(sent, item.size) })
    })
    updateUpload(item.id, { status: 'complete', sent: item.size, file: null })
    bumpDrive()
  } catch (error) {
    updateUpload(item.id, {
      status: 'failed',
      error: error instanceof Error && error.message ? error.message : 'Upload failed',
    })
  } finally {
    activePaths.delete(item.path)
    processUploads()
  }
}

function processUploads() {
  while (activePaths.size < MAX_PARALLEL_UPLOADS) {
    const item = useDriveUploads.getState().uploads.find((upload) => upload.status === 'queued' && !activePaths.has(upload.path))
    if (!item?.file) return
    void uploadFile(item, item.file)
  }
}

export function enqueueDriveUploads(directory: string, files: FileList | File[]) {
  const batch = Array.from(files, (file): DriveUpload => ({
    id: nextId++,
    directory,
    path: `${directory.replace(/\/$/, '')}/${file.name}`,
    name: file.name,
    size: file.size,
    sent: 0,
    status: 'queued',
    file,
  }))
  if (!batch.length) return
  useDriveUploads.setState(({ uploads }) => ({
    uploads: [...(activePaths.size ? uploads : uploads.filter((item) => item.status !== 'complete')), ...batch],
  }))
  processUploads()
}

export function retryDriveUpload(id: number) {
  if (!useDriveUploads.getState().uploads.some((item) => item.id === id && item.status === 'failed')) return
  updateUpload(id, { status: 'queued', sent: 0, error: undefined })
  processUploads()
}

export function dismissDriveUploads() {
  useDriveUploads.setState(({ uploads }) => ({
    uploads: uploads.filter((item) => item.status === 'queued' || item.status === 'uploading'),
  }))
}
