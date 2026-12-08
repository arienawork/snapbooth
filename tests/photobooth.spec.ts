import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const sample = (number: number) => 'public/media/snap-' + number + '.webp'
const input = (page: Page) => page.locator('input[type=file]')
const canvasPixels = (page: Page) => page.locator('canvas').evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL())

async function start(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Photobooth' }).click()
}

test('opens capture directly with four Classic Strip slots', async ({ page }) => {
  await start(page)
  await expect(page.getByText('Classic Strip · 4 photos')).toBeVisible()
  await expect(page.getByRole('button', { name: /Select photo \d/ })).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Continue to edit' })).toBeDisabled()
})

test('editing and exporting retains crops, grayscale, frame and sticker transforms', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const crossOriginRequests: string[] = []
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== origin) crossOriginRequests.push(request.url())
  })
  await start(page)
  await page.getByRole('button', { name: 'Upload photos', exact: true }).click()
  await input(page).setInputFiles({ name: 'wrong.heic', mimeType: 'image/heic', buffer: Buffer.from('not a photo') })
  await expect(page.getByRole('alert')).toContainText('JPEG, PNG or WebP')
  await input(page).setInputFiles([1, 2, 3, 4].map(sample))
  await expect(page.getByRole('button', { name: /Replace photo \d/ })).toHaveCount(4)
  await page.getByRole('button', { name: 'Continue to edit' }).click()

  const getPixel = () => page.locator('canvas').evaluate(canvas => {
    const values = (canvas as HTMLCanvasElement).getContext('2d')!.getImageData(200, 200, 1, 1).data
    return Array.from(values)
  })
  await expect.poll(getPixel).toMatchObject({ 3: 255 })
  const normal = await getPixel()
  expect(normal[0]).not.toBe(normal[1])
  await page.getByRole('button', { name: 'Black & White' }).click()
  await expect.poll(async () => {
    const [r, g, b] = await getPixel()
    return r === g && g === b
  }).toBe(true)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(getPixel).toEqual(normal)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect.poll(getPixel).not.toEqual(normal)

  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await input(page).setInputFiles(sample(6))
  await expect(page.getByRole('heading', { name: 'Upload your photos' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Replace photo \d/ })).toHaveCount(4)
  await page.getByRole('button', { name: 'Continue to edit' }).click()
  await page.getByRole('slider', { name: 'Zoom' }).press('ArrowRight')
  await page.getByRole('button', { name: 'Frame', exact: true }).click()
  await page.getByRole('button', { name: 'Lavender frame' }).click()
  await page.getByLabel('Frame pattern').selectOption('Stars')
  await page.getByLabel('Show date stamp').check()
  await page.getByLabel('Date text').fill('A day to remember')
  await page.getByRole('button', { name: 'Text', exact: true }).click()
  await page.getByRole('button', { name: 'Add caption' }).click()
  await page.getByRole('textbox', { name: 'Caption' }).fill('Good times!')
  await page.getByRole('button', { name: 'Stickers', exact: true }).click()
  await page.getByRole('button', { name: 'Add Heart sticker' }).click()
  await page.getByRole('button', { name: 'Add Bow sticker' }).click()
  await page.getByRole('slider', { name: 'Size' }).press('ArrowRight')
  await page.getByRole('slider', { name: 'Rotation' }).press('ArrowRight')
  await page.getByRole('button', { name: 'Duplicate layer' }).click()
  await page.getByRole('button', { name: 'Send backward' }).click()
  await page.getByRole('button', { name: 'Delete layer' }).click()
  const bow = page.getByRole('button', { name: 'Select Bow layer' })
  await expect(bow).toHaveCount(1)
  await bow.focus()
  await bow.press('Enter')
  const horizontal = page.getByRole('slider', { name: 'Horizontal position' })
  const previousPosition = Number(await horizontal.inputValue())
  const box = (await bow.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 70, box.y + box.height / 2 - 40, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => Number(await horizontal.inputValue())).toBeGreaterThan(previousPosition)

  const edited = await canvasPixels(page)
  await page.getByRole('button', { name: 'Preview & download' }).click()
  await expect.poll(() => canvasPixels(page)).toEqual(edited)
  await expect(page.getByRole('button', { name: 'Select Bow layer' })).toHaveCount(0)
  const png = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  const download = await png
  expect(download.suggestedFilename()).toMatch(/^snapbooth-\d{4}-\d{2}-\d{2}-\d{6}\.png$/)
  const pngBytes = await readFile((await download.path())!)
  expect([pngBytes.readUInt32BE(16), pngBytes.readUInt32BE(20)]).toEqual([600, 1800])
  expect('data:image/png;base64,' + pngBytes.toString('base64')).toBe(edited)
  await page.getByRole('button', { name: 'JPEG', exact: true }).click()
  const jpg = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  expect((await jpg).suggestedFilename()).toMatch(/\.jpg$/)
  expect(crossOriginRequests).toEqual([])
})

test('shows permission-denied recovery and only requests access on camera selection', async ({ page }) => {
  await page.addInitScript(() => {
    let calls = 0
    Object.defineProperty(window, 'cameraRequests', { get: () => calls })
    navigator.mediaDevices.getUserMedia = async () => {
      calls++
      throw new DOMException('Permission denied', 'NotAllowedError')
    }
  })
  const cameraRequests = () => page.evaluate(() => (window as unknown as { cameraRequests: number }).cameraRequests)
  await start(page)
  expect(await cameraRequests()).toBe(0)
  await page.getByRole('button', { name: 'Enable camera' }).click()
  await expect(page.getByRole('alert')).toContainText('Camera access was denied')
  expect(await cameraRequests()).toBe(1)
  await page.getByRole('button', { name: 'Switch to upload' }).click()
  await input(page).setInputFiles([1, 2, 3, 4].map(sample))
  await expect(page.getByRole('button', { name: 'Continue to edit' })).toBeEnabled()
})

test('captures a timed sequence, retakes one slot, and releases the stream', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Enable camera' }).click()
  await expect(page.getByText('Live camera')).toBeVisible()
  await page.locator('video').evaluate(video => {
    const appWindow = window as unknown as { cameraStream: MediaStream }
    appWindow.cameraStream = (video as HTMLVideoElement).srcObject as MediaStream
  })
  await page.getByRole('button', { name: 'Start capture' }).click()
  await expect(page.getByRole('status', { name: '3 seconds until photo' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start capture' })).toBeEnabled()
  await page.getByRole('button', { name: 'Start capture' }).click()
  await expect(page.getByText('Photo 2 of 4')).toBeVisible({ timeout: 9000 })
  await expect(page.getByText('Photo 4 of 4')).toBeVisible({ timeout: 12000 })
  await expect(page.getByRole('button', { name: 'Continue to edit' })).toBeEnabled({ timeout: 8000 })
  await expect(page.getByRole('button', { name: /Replace photo \d/ })).toHaveCount(4)
  const second = await page.getByRole('button', { name: 'Replace photo 2' }).locator('img').getAttribute('src')
  await page.getByRole('button', { name: 'Replace photo 1' }).click()
  await page.getByRole('button', { name: 'Retake photo 1' }).click()
  await expect(page.getByRole('button', { name: 'Continue to edit' })).toBeEnabled({ timeout: 8000 })
  await expect(page.getByRole('button', { name: 'Replace photo 2' }).locator('img')).toHaveAttribute('src', second!)
  await page.getByRole('button', { name: 'Continue to edit' }).click()
  const trackState = await page.evaluate(() => (window as unknown as { cameraStream: MediaStream }).cameraStream.getTracks()[0].readyState)
  expect(trackState).toBe('ended')
})

test('blocks incomplete strips and exports at a narrow mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const noOverflow = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await start(page)
  await noOverflow()
  await page.getByRole('button', { name: 'Upload photos', exact: true }).click()
  await input(page).setInputFiles(sample(1))
  await expect(page.getByRole('button', { name: 'Replace photo 1' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue to edit' })).toBeDisabled()
  await input(page).setInputFiles([2, 3, 4].map(sample))
  await page.getByRole('button', { name: 'Continue to edit' }).click()
  await noOverflow()
  await expect(page.getByRole('button', { name: 'Change layout' })).toHaveCount(0)
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (type === 'image/png') {
        HTMLCanvasElement.prototype.toBlob = original
        callback(null)
        return
      }
      original.call(this, callback, type, quality)
    }
  })
  await page.getByRole('button', { name: 'Preview & download' }).click()
  await noOverflow()
  await expect(page.getByRole('alert')).toContainText('Try again')
  await page.getByRole('button', { name: 'Retry export' }).click()
  const ready = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download image' }).click()
  expect((await ready).suggestedFilename()).toMatch(/\.png$/)
  await expect(page.getByRole('link', { name: 'Open image' })).toBeVisible()
  await page.getByRole('button', { name: 'Show image to save' }).click()
  const image = page.getByRole('img', { name: 'Your finished SnapBooth photo strip' })
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalHeight)).toBe(1800)
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('link', { name: 'Download image' })).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('heading', { name: /Make memories/ })).toBeVisible()
})

test('moves a sticker with touch input in a mobile browser', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium touch input emulation')
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    baseURL: process.env.SNAPBOOTH_TEST_URL ?? 'http://localhost:4173',
  })
  try {
    const page = await context.newPage()
    await start(page)
    await page.getByRole('button', { name: 'Upload photos', exact: true }).tap()
    await input(page).setInputFiles([1, 2, 3, 4].map(sample))
    await page.getByRole('button', { name: 'Continue to edit' }).tap()
    await page.getByRole('button', { name: 'Stickers', exact: true }).tap()
    await page.getByRole('button', { name: 'Add Heart sticker' }).tap()
    const sticker = page.getByRole('button', { name: 'Select Heart layer' })
    await sticker.scrollIntoViewIfNeeded()
    const box = (await sticker.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    const client = await context.newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 50, y: y - 24 }] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(async () => (await sticker.boundingBox())!.x).toBeGreaterThan(box.x + 40)
  } finally {
    await context.close()
  }
})

test('requires a real preview frame and recovers if autoplay is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play
    let blocked = false
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLVideoElement && this.srcObject && !blocked) {
        blocked = true
        return Promise.reject(new DOMException('Playback requires a user gesture', 'NotAllowedError'))
      }
      return original.call(this)
    }
  })
  await start(page)
  await page.getByRole('button', { name: 'Enable camera' }).click()
  const play = page.getByRole('button', { name: 'Play camera preview' })
  await expect(play).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start capture' })).toBeDisabled()
  await play.click()
  await expect(page.getByText('Live camera')).toBeVisible()
  expect(await page.locator('video').evaluate(video => video.videoWidth)).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: 'Start capture' })).toBeEnabled()
  await page.getByRole('button', { name: 'Upload photos', exact: true }).click()
  expect(await page.locator('video').evaluate(video => video.srcObject)).toBeNull()
})

test('shows device recovery when the browser has no camera', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('No camera', 'NotFoundError')
    }
  })
  await start(page)
  await page.getByRole('button', { name: 'Enable camera' }).click()
  await expect(page.getByRole('alert')).toContainText('couldn’t find a camera')
  await expect(page.getByRole('button', { name: 'Retry camera' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Switch to upload' })).toBeEnabled()
})

test('requests permission before listing cameras and switches to the chosen device', async ({ page }) => {
  await page.addInitScript(() => {
    const media = navigator.mediaDevices
    const getStream = media.getUserMedia.bind(media)
    const requested: string[] = []
    const streams: MediaStream[] = []
    let enumerations = 0
    Object.defineProperty(window, 'cameraTest', {
      value: () => ({ requested, enumerations, tracks: streams.map(stream => stream.getVideoTracks()[0].readyState) }),
    })
    media.getUserMedia = async settings => {
      const constraints = typeof settings?.video === 'object' ? settings.video.deviceId : undefined
      const requestedId = typeof constraints === 'object' && !Array.isArray(constraints) ? constraints.exact : undefined
      const id = typeof requestedId === 'string' ? requestedId : 'front'
      requested.push(id)
      const stream = await getStream({ video: true, audio: false })
      streams.push(stream)
      const track = stream.getVideoTracks()[0]
      const settingsForTrack = track.getSettings.bind(track)
      track.getSettings = () => ({ ...settingsForTrack(), deviceId: id, facingMode: id === 'rear' ? 'environment' : 'user' })
      return stream
    }
    media.enumerateDevices = async () => {
      enumerations++
      return [
        { kind: 'videoinput', deviceId: 'front', label: 'Front camera', groupId: '' },
        { kind: 'videoinput', deviceId: 'rear', label: 'Rear camera', groupId: '' },
      ] as MediaDeviceInfo[]
    }
  })
  const cameraTest = () => page.evaluate(() => (
    window as unknown as { cameraTest: () => { requested: string[]; enumerations: number; tracks: string[] } }
  ).cameraTest())
  await start(page)
  expect(await cameraTest()).toEqual({ requested: [], enumerations: 0, tracks: [] })
  await page.getByRole('button', { name: 'Enable camera' }).click()
  const chooser = page.getByRole('combobox', { name: 'Camera device' })
  await expect(chooser).toHaveValue('front')
  await chooser.selectOption({ label: 'Rear camera' })
  await expect(page.getByText('Live camera')).toBeVisible()
  const switched = await cameraTest()
  expect(switched.requested).toEqual(['front', 'rear'])
  expect(switched.tracks).toEqual(['ended', 'live'])
  await expect(page.getByRole('button', { name: 'Mirror camera' })).toHaveAttribute('aria-pressed', 'false')
})
