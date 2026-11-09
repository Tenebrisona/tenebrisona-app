/** Images for the sounds of a test, drawn in the page, so that no file is kept in the repository. */

/** [sky, ground, light, shape]. The last two are the worst cases for a text above them: almost white, and a busy one. */
const LOOKS = {
  amber: ['#5a3412', '#1c0f07', '#e8b05a', 'moon'],
  sea: ['#1f5650', '#0b2422', '#9fd8c4', 'waves'],
  storm: ['#39465e', '#10151f', '#dfe8ff', 'rain'],
  house: ['#6a4a3a', '#0d0907', '#ffd98a', 'house'],
  fog: ['#c9cdc8', '#7d8580', '#ffffff', 'waves'],
  blood: ['#7a1f16', '#1d0605', '#f0b090', 'moon'],
  white: ['#ffffff', '#f4f4ee', '#ffffff', 'moon'],
  stripes: ['#ffffff', '#000000', '#ffffff', 'stripes']
}
export const COVER_LOOKS = Object.keys(LOOKS)

/** `covers` has pairs of the id of a sound and one of COVER_LOOKS. The page shows them after it reads the library again. */
export const giveCovers = (app, covers) => app.evaluate(async (covers) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 512 })
  const draw = canvas.getContext('2d')
  const shapes = {
    moon: () => { draw.beginPath(); draw.arc(350, 170, 80, 0, 7); draw.fill() },
    waves: () => { for (let y = 250; y < 512; y += 34) for (let x = 0; x < 512; x += 64) draw.fillRect(x + (y % 3) * 14, y, 40, 5) },
    rain: () => { for (let i = 0; i < 220; i++) draw.fillRect((i * 97) % 512, (i * 53) % 512, 2, 26) },
    house: () => {
      draw.fillRect(180, 230, 34, 46)
      draw.fillRect(290, 230, 34, 46)
      draw.fillRect(236, 330, 40, 90)
    },
    stripes: () => { for (let x = 0; x < 512; x += 24) draw.fillRect(x, 0, 12, 512) }
  }
  for (const [id, [sky, ground, light, shape]] of covers) {
    const gradient = draw.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, sky)
    gradient.addColorStop(1, ground)
    draw.fillStyle = shape === 'stripes' ? ground : gradient
    draw.fillRect(0, 0, 512, 512)
    draw.fillStyle = light
    shapes[shape]()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    const { status } = await window.api.setCoverFromBytes(id, new Uint8Array(await blob.arrayBuffer()))
    if (status !== 'saved') throw new Error(`The cover of ${id} was ${status}`)
  }
}, covers.map(([id, look]) => [id, LOOKS[look]]))
