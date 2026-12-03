# The HourPath film

The 54-second film on the homepage and in the README. Every frame is drawn by one HTML page (`film.src.html`) as a pure function of time, then rendered to MP4. The product UI in it is rebuilt as vector shapes, not screenshots, and all names and numbers in it are fictional sample data.

| File | What it is |
|---|---|
| `film.src.html` | The film: scenes, camera moves, the lime path, and the synthesised music and sound effects (`buildAudio`). Beat sheet at the top of the script. |
| `lines.json` | The voiceover script, one line per scene ("Hour Path" is spelled that way so it's pronounced right). |
| `vo.py` | Makes the voiceover with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) on your machine (voice `af_heart`, speed 0.94). |
| `build.py` | Inlines the fonts and the voiceover into `film.html`. |
| `render.mjs` | Renders `film.html` to MP4 with motion blur and its soundtrack (normalised to -16 LUFS). |
| `audio.mjs` | Renders only the soundtrack, to check or re-mix it without rendering the picture. |

Outputs live in `public/film/` (the website serves them): `hourpath-film.mp4`, `hourpath-film-poster.jpg`, `hourpath-film.vtt` (captions). The README preview is `docs/assets/hourpath-film-teaser.gif`.

## Rebuild it

```bash
# in a working folder next to these files
mkdir -p fonts tts
cp ../../src/fonts/BricolageGrotesque-opsz.woff2 fonts/bricolage.woff2
cp ../../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2 fonts/geist.woff2
cp ../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2 fonts/geistmono.woff2

# voiceover (downloads the Kokoro model from its GitHub release once)
pip install kokoro-onnx soundfile
curl -L -o tts/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -L -o tts/voices.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
cp lines.json vo.py tts/ && (cd tts && python3 vo.py af_heart 0.94 vo)

python3 build.py                       # -> film.html (open it in a browser to scrub and play)
npm i playwright
node render.mjs film.html check.png --stills 1,10.6,17.9,26.8,40.6,52   # contact sheet
node render.mjs film.html hourpath-film.mp4 30 3 2                      # 30 fps, motion blur, 2 workers

# web copy, poster and README preview
ffmpeg -i hourpath-film.mp4 -c:v libx264 -preset slow -crf 24 -tune stillimage -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k -ar 48000 web.mp4
ffmpeg -ss 52 -i hourpath-film.mp4 -frames:v 1 -q:v 3 poster.jpg
ffmpeg -ss 9.3 -t 10.4 -i hourpath-film.mp4 -vf "fps=12,scale=760:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle" -loop 0 teaser.gif
```

If a voice line changes length, update `VO_TIMES` in `film.src.html` so scenes still start with their line, and the captions in `public/film/hourpath-film.vtt`.

## Playing it inline on GitHub

GitHub only plays videos inline in a README when they are uploaded through its editor. To get an inline player: edit `README.md` on github.com, drag `public/film/hourpath-film.mp4` into the editor, and replace the preview image under "The film" with the link GitHub creates.
