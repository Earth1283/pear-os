import { Check, CircleAlert, CloudUpload } from 'lucide-react'
import { formatBytes } from '../lib/backend'
import { dismissDriveUploads, retryDriveUpload, useDriveUploads } from '../lib/driveUploads'

export function DriveTransfers() {
  const uploads = useDriveUploads((state) => state.uploads)
  if (!uploads.length) return null

  const active = uploads.filter((item) => item.status === 'uploading')
  const queued = uploads.filter((item) => item.status === 'queued')
  const failed = uploads.filter((item) => item.status === 'failed')
  const complete = uploads.filter((item) => item.status === 'complete')
  const busy = active.length > 0 || queued.length > 0
  const summary = [
    active.length > 0 && `${active.length} uploading`,
    queued.length > 0 && `${queued.length} queued`,
    complete.length > 0 && `${complete.length} uploaded`,
    failed.length > 0 && `${failed.length} failed`,
  ].filter(Boolean).join(' · ')
  const rows = [...active, ...failed, ...queued, ...complete]

  return (
    <section className="drive-transfers" aria-label="PearDrive uploads" data-drive-upload-control>
      <header>
        <CloudUpload size={17} aria-hidden="true" />
        <strong>Uploads</strong>
        <span role="status">{summary}</span>
        {!busy && <button type="button" className="btn small" onClick={dismissDriveUploads}>Dismiss</button>}
      </header>
      <ul>
        {rows.map((item) => {
          const saving = item.status === 'uploading' && item.sent === item.size
          const percent = item.size === 0 ? 100 : Math.floor(100 * item.sent / item.size)
          const destination = item.directory === '/' ? 'PearDrive' : `PearDrive${item.directory}`
          return (
            <li key={item.id}>
              <div className="drive-transfer-info">
                <strong title={item.name}>{item.name}</strong>
                <span title={destination}>{destination}</span>
              </div>
              {item.status === 'uploading' && (
                <div className="drive-transfer-progress">
                  <progress aria-label={`${saving ? 'Saving' : 'Uploading'} ${item.name}`} max={100} value={saving ? undefined : percent} />
                  <span>{saving ? 'Saving…' : `${percent}% · ${formatBytes(item.sent)} of ${formatBytes(item.size)}`}</span>
                </div>
              )}
              {item.status === 'queued' && <span className="drive-transfer-state">Queued</span>}
              {item.status === 'complete' && <span className="drive-transfer-state"><Check size={14} aria-hidden="true" /> Uploaded</span>}
              {item.status === 'failed' && (
                <div className="drive-transfer-error">
                  <span className="drive-transfer-state" title={item.error}><CircleAlert size={14} aria-hidden="true" /> {item.error}</span>
                  <button type="button" className="btn small" aria-label={`Retry ${item.name}`} onClick={() => retryDriveUpload(item.id)}>Retry</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
