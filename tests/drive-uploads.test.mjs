import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drive } from '../src/lib/backend.ts'
import { dismissDriveUploads, enqueueDriveUploads, retryDriveUpload, useDriveUploads } from '../src/lib/driveUploads.ts'

test('PearDrive fills three upload slots and queues writes to the same path', async (t) => {
  const requests = []
  t.mock.method(drive, 'upload', (path, file, progress) => new Promise((resolve, reject) => {
    requests.push({ path, file, progress, resolve, reject })
  }))
  const file = (name, content = 'data') => new File([content], name)
  const uploads = () => useDriveUploads.getState().uploads
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  const duplicate = file('one.txt', 'replacement')

  enqueueDriveUploads('/', [file('one.txt'), duplicate, file('two.txt'), file('three.txt')])
  enqueueDriveUploads('/Documents', [file('one.txt')])
  assert.deepEqual(requests.map(({ path }) => path), ['/one.txt', '/two.txt', '/three.txt'])
  requests[0].progress(1)
  requests[1].progress(3)
  assert.deepEqual(uploads().map(({ sent }) => sent), [1, 0, 3, 0, 0])

  requests[1].reject(new Error('Offline'))
  await settle()
  assert.equal(uploads()[2].error, 'Offline')
  assert.equal(requests[3].path, '/Documents/one.txt')
  retryDriveUpload(uploads()[2].id)
  assert.equal(requests.length, 4)

  requests[0].resolve()
  await settle()
  assert.equal(requests[4].file, duplicate)
  requests[3].resolve()
  await settle()
  assert.equal(requests[5].path, '/two.txt')
  assert.equal(uploads()[2].sent, 0)

  for (const index of [2, 4, 5]) requests[index].resolve()
  await settle()
  assert.ok(uploads().every(({ status }) => status === 'complete'))
  dismissDriveUploads()
  assert.deepEqual(uploads(), [])
})
