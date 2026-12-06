const files = import.meta.glob('../assets/participant-icons/*.svg', {
  eager: true, query: '?inline', import: 'default',
})
const perthArtwork = import.meta.glob('../assets/participant-icons/perth*.svg', {
  eager: true, query: '?raw', import: 'default',
})
const darkIcons = Object.fromEntries(Object.entries(perthArtwork).map(([path, svg]) => [
  path,
  `data:image/svg+xml,${encodeURIComponent(svg.replace(
    'fill="#38323B" stroke="#2B242F" stroke-width="1.1"',
    'fill="#38323B" stroke="#C8BDC9" stroke-width="1.55"',
  ))}`,
]))

export function participantIcon(artists, darkPoster = false) {
  if (!artists.length) return ''
  const names = [...new Set(artists.map(({ name }) => name.trim().toLowerCase()))]
  const key = names.sort((a, b) => ['perth', 'santa', 'domiia'].indexOf(a)
    - ['perth', 'santa', 'domiia'].indexOf(b)).join('-')
  const path = `../assets/participant-icons/${key}.svg`
  return (darkPoster && darkIcons[path]) || files[path] || ''
}
