# Official ATHLIX assets

The four originals below were supplied by the project owner on 2026-11-29.
Their bytes, orange-to-gold gradient, proportions and transparency are unchanged.
`BrandLogo` uses the 449-byte SVG; ordinary interface components must not use
the 4K PNG. Do not apply image filters, crop the mark or substitute academy,
partner, user or functional icons with this identity.

| File | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `brand-logo.svg` | Square, `viewBox="0 0 160 160"` | 449 | `0a1fd336940ed8855f5f07e1c2391eea1a7f9c6de29b0c0969252cb4757a71c5` |
| `brand-logo-4k.png` | 4096 x 4096 RGBA | 425533 | `faa5710aaa3f88345afbb5b07148535faf77dde19e5d76232c65dc1622998b8c` |
| `brand-logo-512.png` | 512 x 512 RGBA | 22532 | `f5cffa4073cf8ef55372f9e3d33aa8bdfd2b3c2d4e19772aa471a8d652168795` |
| `favicon.ico` | 16, 32 and 48 pixel RGBA frames | 4075 | `413d0a99e704392808ccfbbcc2cc6d11f231dcf187f497ab570b16952497ccbf` |

`client/src/app/favicon.ico` is an exact second copy of the official ICO for
Next's file-based favicon route. Root metadata also advertises the SVG,
shortcut ICO and Apple touch icon.

## Derived delivery images

| File | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `apple-touch-icon.png` | 180 x 180 RGBA | 8326 | `574e63da4f4d69d9fa5b92ca764ff626b3be096c2bb7098890ab57d2a4108e9e` |
| `og-image.png` | 1200 x 630 | 14282 | `de0807487e879405b3c4850b327c2f69241a90542cb02cf220e1302f9d1a090f` |

The Apple icon is a uniform whole-canvas Lanczos resize of the original 4K
PNG. It preserves alpha and contains no crop, recolor, background or outline.

The social image renders the original SVG in a 160 x 160 box, centered beside
the ATHLIX wordmark on a neutral `#09090b` canvas. The wordmark uses the existing
bundled Plus Jakarta Sans variable font at weight 800, color `#f4f4f5`, 104px,
with 0.06em letter spacing and a 32px gap. It contains no business claims,
statistics, social handles or third-party assets. Its original logo remains
transparent inside the composition. The local font SHA-256 is
`153fc85b70298beeb1d61a5f723331649e7f23bb77302a66e61cb3e2fbdb5e79`;
the font license is retained in `client/src/assets/fonts` and
`/font-licenses.txt`.

There is no existing web manifest or installable PWA contract in this project.
This integration does not create one. Provider-managed Firebase emails are
outside this asset directory and were not changed.
