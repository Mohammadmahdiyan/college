/** The picture shown for an honorific marker such as `(ص)` — shared by the public renderer and the editor. */
export function HonorificMark({
  file,
  label,
  width,
  height,
  verticalAlign,
}: {
  file?: string
  label?: string
  width?: string
  height?: string
  verticalAlign?: string
}) {
  if (!file || !label || !/^[a-z]+\.svg$/.test(file)) return null

  const imageUrl = `${import.meta.env.BASE_URL}honorifics/${file}`

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="markdown-honorific"
      style={{
        width: width ?? '1.8em',
        height: height ?? '1.8em',
        verticalAlign: verticalAlign ?? '-0.4em',
        maskImage: `url("${imageUrl}")`,
        WebkitMaskImage: `url("${imageUrl}")`,
      }}
    />
  )
}
