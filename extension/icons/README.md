# Icons

Generated from [icon.svg](icon.svg) — two overlapping play triangles (blue + pink) on a dark gradient circle. Reads as "two players in sync."

## Regenerate

```sh
cd extension/icons
for size in 16 48 128; do
  magick -background none -density 384 icon.svg -resize ${size}x${size} icon-${size}.png
done
```

Requires ImageMagick (`brew install imagemagick`).
