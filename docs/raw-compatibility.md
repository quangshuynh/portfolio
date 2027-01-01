# RAW compatibility (Intervals 21–22.1)

Genuine files tested with the editor's own pipeline (LibRaw 0.22.1 via `libraw-wasm` 1.6.0,
unchanged). The sample files are private and never committed. Rerun both checks against a
local folder:

```bash
RAW_COMPAT_DIR=C:/path/to/raws npm run check:raw:compat
RAW_COMPAT_DIR=C:/path/to/raws npm run check:editor:raw-formats
```

`check:raw:compat` (Node) runs identification, LibRaw metadata, half and full decodes, white
balance re-application against LibRaw's own decode (99.9th percentile within 8/65535), colour
against the camera's embedded JPEG (neutral R/G and B/G within 0.15 log, brightness within 6 L*
at some exposure from −1 to +2 EV, no magenta where green clipped), the three RAW rendering
profiles against that reference (Camera Natural must be brighter than legacy, clip no more to
white than legacy + 0.5 %, and keep neutral balance within 0.15 log; a camera JPEG with the
RAW's name is used instead of the embedded preview when present) and a full-size export through
the worker's export handler (Camera Natural, tone, colour, Detail, custom white balance, heal,
crop, straighten).
`check:editor:raw-formats` (production build, browser) imports every file at once (each must
start with Camera Natural) and, per photo, applies a v14 document (Camera Natural and Linear
alternating) (tone, HSL, curve, grading, sharpening, noise reduction, white balance,
grain, crop and straighten, radial mask, Spot Heal, HUYNH watermark), then exports at full size,
compares preview and export, and checks that the watermark changes only its corner; then a
mixed-format ZIP with a cancelled first attempt, and saving, reloading and reopening the edits.

**Validated** = real-file decode, editing, preview and full-size export pass in Node and in
Chromium and Firefox. **Unsupported** = refused with a reason, before or during decoding.

## Matrix

| File | Camera | Format | Sensor | Image (oriented) | Node decode half / full s | Node export s | Heap MB | Neutral R / B (log) | Export (browser) | Chromium / Firefox export s | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Apple-iPhone-12-Pro.DNG | Apple iPhone13,3 back camera | DNG 1.4 | linear (demosaiced in camera), 16-bit | 3024×4032 | 1.2 / 0.9 | 6.9 | 307 | 0.029 / 0.004 | 2720×3628 | 12.3 / 11.3 | Validated |
| Canon-5D-Mark-IV.CR2 | Canon EOS 5D Mark IV | CR2 | Bayer RGGB, 14-bit | 6744×4502 | 1.2 / 3.6 | 18.9 | 499 | 0.006 / 0.001 | 6068×4050 | 16.2 / 33.0 | Validated |
| Canon-EOS-D60.CRW | Canon EOS D60 | CRW (CIFF) | Bayer RGGB, 12-bit | 3088×2056 | 0.2 / 0.6 | 4.0 | 256 | 0.035 / 0.031 | 2778×1850 | 4.3 / 7.1 | Validated |
| Canon-EOS-R.CR3 | Canon EOS R | CR3 (CRX) | Bayer RGGB, 14-bit | 6742×4498 | 0.6 / 2.9 | 18.3 | 494 | -0.011 / 0.003 | 6066×4048 | 16.8 / 30.4 | Validated |
| DJI_0020.DNG | Hasselblad L2D-20c | DNG 1.4 | Bayer RGGB, 16-bit | 5280×3956 | 0.3 / 1.8 | 12.3 | 363 | 0.001 / 0.015 | 4752×3560 | 12.7 / 21.1 | Validated |
| DSCF3103.RAF | Fujifilm X100V | RAF | X-Trans 6×6, 14-bit | 6246×4170 | 0.3 / 15.6 | 33.2 | 457 | 0.055 / 0.033 | 5620×3752 | 34.0 / 90.2 | Validated |
| Fujifilm-X-T4.RAF | Fujifilm X-T4 | RAF | X-Trans 6×6, 14-bit | 6246×4170 | 2.5 / 24.2 | 39.8 | 427 | 0.001 / 0.046 | 5620×3752 | 35.4 / 96.2 | Validated |
| IMG20231031184843.dng | OPPO Find X6 Pro | DNG 1.4 | Bayer BGGR, 10-bit | 4096×3072 | 0.1 / 1.2 | 8.1 | 256 | 0.036 / 0.017 | 3686×2764 | 7.5 / 12.6 | Validated |
| IMG_6266.CR3 | Canon EOS R8 | CR3 (CRX) | Bayer RGGB, 14-bit | 4024×6022 | 0.6 / 2.6 | 15.0 | 396 | -0.004 / -0.024 | 3620×5418 | 12.8 / 26.5 | Validated |
| Nikon-Coolpix-P1000.NRW | Nikon COOLPIX P1000 | NRW | Bayer RGGB, 12-bit | 4624×3470 | 0.3 / 1.5 | 9.5 | 307 | -0.124 / 0.044 | 4160×3122 | 8.3 / 15.6 | Validated |
| Nikon-Z6.NEF | Nikon Z 6 | NEF | Bayer RGGB, 14-bit | 6064×4040 | 0.8 / 2.9 | 16.4 | 401 | 0.027 / -0.096 | 5456×3636 | 14.5 / 26.1 | Validated |
| OM-System-OM-1.ORF | OM Digital OM-1 | ORF | Bayer RGGB, 12-bit | 5220×3912 | 1.0 / 2.3 | 13.0 | 334 | -0.017 / 0.017 | 4698×3520 | 12.8 / 22.8 | Validated |
| Panasonic-G9.RW2 | Panasonic DC-G9 | RW2 | Bayer RGGB, 12-bit | 5208×3904 | 0.6 / 2.1 | 12.6 | 336 | 0.079 / -0.021 | 4686×3512 | 12.0 / 22.5 | Validated |
| Ricoh-GR-III.DNG | Ricoh GR III | DNG 1.2 | Bayer RGGB, 14-bit | 6020×4024 | 0.8 / 2.6 | 15.1 | 405 | 0.02 / -0.001 | 5418×3620 | 13.0 / 27.1 | Validated |
| Sony-DSC-R1.SR2 | Sony DSC-R1 | SR2 | Bayer GRBG, 14-bit | 3925×2608 | 0.1 / 0.9 | 5.8 | 256 | -0.015 / 0.068 | 3530×2346 | 5.8 / 10.5 | Validated |
| sample-nrw-files-sample1.nrw | Nikon COOLPIX P7100 | NRW | Bayer RGGB, 12-bit | 3664×2744 | 0.2 / 0.9 | 6.1 | 256 | 0.042 / -0.034 | 3296×2468 | 6.0 / 10.7 | Validated |
| sample-orf-files-sample1.orf | Olympus E-300 | ORF | Bayer RGGB, 12-bit | 3340×2504 | 0.2 / 0.8 | 4.9 | 256 | 0 / -0.012 | 3006×2252 | 5.4 / 9.1 | Validated |
| sample-pef-files-sample1.pef | Pentax K-5 | PEF | Bayer BGGR, 14-bit | 4950×3284 | 0.5 / 1.6 | 9.9 | 307 | -0.029 / 0.013 | 4454×2954 | 9.2 / 17.5 | Validated |
| sample-rw2-files-sample1.rw2 | Panasonic DMC-FZ70 | RW2 | Bayer RGGB, 12-bit | 4624×3088 | 0.3 / 1.4 | 9.0 | 256 | 0.05 / -0.029 | 4160×2778 | 7.9 / 15.6 | Validated |
| sample1.cr2 | Canon EOS 5DS | CR2 | Bayer RGGB, 14-bit | 8736×5856 | 1.9 / 6.0 | 31.9 | 850 | 0.002 / 0.008 | 7862×5270 | 26.4 / 61.0 | Validated |

Export (browser) is the full-resolution JPEG after the 90 % crop and 2° straighten; heap is the
LibRaw wasm heap after a full decode (Node; the browser worker is ended after each job). Timings
from one Windows desktop run (Node 24, Chromium 141, Firefox 142, CPU preview off: WebGL2).

## Findings

- **Colour.** As-shot white balance matches the camera JPEG on neutral tones for every
  validated file (worst: COOLPIX P1000 red −0.12 log, a sunset with few neutral pixels). Colour
  charts (5D Mark IV, X-T4) render with correct hues.
- **Brightness.** The legacy (and Linear) development is scene-linear, with no tone curve or
  baseline exposure, so it is darker than in-camera JPEGs: about +1.5 to +2 EV for the 5D Mark
  IV, 5DS, EOS R, Nikon Z 6, OM-1, G9 and DJI files, +0.5 to +1 EV for most others. Interval 22
  added Camera Natural for new imports (below).
- **X-Trans** (X-T4, X100V) uses LibRaw's 3-pass Markesteijn demosaic: full decodes take 16–24 s
  in Node (versus 1–6 s for Bayer files of similar size). Half-size previews are fast.
- **Odd sensor width.** The DSC-R1 develops 3925 px wide but half-size import reports 3924;
  full decodes are cropped to 3924 (one column, never resampled).
- **Apple ProRAW** (iPhone 12 Pro) is a linear (already demosaiced) DNG: half and full decodes
  are the same 12 MP image. Its local tone map is not applied.
- **EOS D60 (CRW)** records two different green multipliers (758 and 756); a re-applied white
  balance has one green, so greens differ by up to 0.26 % from LibRaw's own decode.
- **HDR.** No sample set holds a bracket, so RAW HDR merging stays limited to ARW, NEF and DNG
  (validated with genuine brackets earlier); other RAW formats are refused in the merge dialog.
- **Embedded previews** are never used; several are small (F828 640×480, R1 640×424, DJI 960×720).

## Unsupported

| File | Camera | Reason |
| --- | --- | --- |
| Sony-DSC-F828.SRF | Sony DSC-F828 | Four-colour RGB + emerald sensor; LibRaw outputs four channels and the file has no as-shot white balance. Refused by content (model) before decoding. |
| _DSC5331.NEF | Nikon Z 9 | High Efficiency\* NEF (`NEFCompression` 14, TicoRAW): not in open-source LibRaw. Identified, then refused by the decoder with that reason. |
| _TJP6418.NEF, _AUS9380.NEF | Nikon Z 8 | Same (HE\*). |

Recognised without a genuine sample and refused by name: Samsung SRW, Sigma X3F, Minolta MRW,
Hasselblad 3FR, Phase One IIQ, Leica RWL, Kodak DCR.

## Browsers

All on Windows 11, Playwright builds, one run each (24 files: 20 validated, 4 refused).

| Environment | Import (all files) | Validated photos exported | Mixed ZIP (DNG, CR2, CRW, CR3, RAF, NRW) | Reopen |
| --- | --- | --- | --- | --- |
| Chromium 141 | 29 s | 20/20 | 87 s, names and sizes correct | 20/20 |
| Firefox 142 | 79 s | 20/20 | 224 s | 20/20 |
| WebKit 26 (`RAW_WEBKIT_GENUINE=1`) | 28 s | 20/20 (4–41 s each) | 96 s | 20/20 |
| WebKit, iPhone 13 emulation | 8 s (files under 25 MB) | import and preview only | – | – |

Every run: unsupported files fail with their reason while the rest import; the cancelled ZIP
leaves its photos "Cancelled" and the retry saves all six; preview and export agree within
1–5 levels (mean, 8-bit); the watermark changes only its corner. The Playwright WebKit LibRaw
crash on Windows (docs/photography-editor.md, Known issues) did not occur in this run; it is
intermittent, so this is not evidence that it is fixed. Firefox exports X-Trans RAF about 2.6×
slower than Chromium.

## Rendering profiles (Interval 22)

Median L* difference from the camera's rendering with no edits (as-shot white balance), legacy →
Camera Natural; chroma is the mean max−min channel spread relative to the camera's. Reference:
embedded preview unless noted (not ground truth; phones apply local tone mapping).

| File | Camera | Legacy L* gap | Camera Natural L* gap | Natural chroma vs camera | Verdict |
| --- | --- | --- | --- | --- | --- |
| Apple-iPhone-12-Pro.DNG | iPhone 12 Pro (BaselineExposure −0.30) | −7.2 | +4.6 | 0.61 | Better |
| Canon-5D-Mark-IV.CR2 | 5D Mark IV | −26.9 | −15.7 | 0.60 | Better, still dark |
| Canon-EOS-D60.CRW | EOS D60 | −3.6 | +12.5 | 1.00 | Worse (too bright) |
| Canon-EOS-R.CR3 | EOS R | −27.3 | −11.2 | 0.66 | Better, still dark |
| DJI_0020.DNG | Mavic 3 (BaselineExposure +0.40) | −19.7 | −1.0 | 0.63 | Better |
| DSCF3103.RAF | X100V | −5.5 | +1.8 | 0.85 | Better |
| Fujifilm-X-T4.RAF | X-T4 | −6.2 | +4.7 | 0.80 | Similar |
| IMG20231031184843.dng | OPPO Find X6 Pro (−0.40) | +1.4 | +8.1 | 0.94 | Worse (too bright) |
| IMG_6266.CR3 | EOS R8 | −7.6 | +1.1 | 0.74 | Better |
| Nikon-Coolpix-P1000.NRW | COOLPIX P1000 | −4.4 | +10.2 | 0.77 | Worse (too bright) |
| Nikon-Z6.NEF | Z 6 | −19.3 | −5.2 | 0.75 | Better |
| OM-System-OM-1.ORF | OM-1 | −21.4 | −6.6 | 0.84 | Better |
| Panasonic-G9.RW2 | G9 | −20.3 | −7.5 | 0.70 | Better |
| Ricoh-GR-III.DNG | GR III (−0.51) | −8.6 | −2.8 | 0.90 | Better |
| Sony-DSC-R1.SR2 | DSC-R1 | −7.8 | +4.8 | 0.80 | Similar |
| sample-nrw-files-sample1.nrw | COOLPIX P7100 | −7.9 | +8.6 | 1.16 | Worse (too bright) |
| sample-orf-files-sample1.orf | E-300 | 0.0 | +13.7 | 1.05 | Worse (too bright) |
| sample-pef-files-sample1.pef | K-5 | −3.4 | +10.4 | 0.92 | Worse (too bright) |
| sample-rw2-files-sample1.rw2 | DMC-FZ70 | −6.8 | +9.5 | 0.75 | Worse (too bright) |
| sample1.cr2 | 5DS | −27.9 | −12.6 | 0.83 | Better, still dark |
| D3100 `_DSC0114`–`0117` (camera JPEG) | D3100 | −6.3 to −12.4 | +2.2 to +6.6 | 0.95–1.14 | Better |
| A7 III `DSC09410`–`09418` | ILCE-7M3 | −2.5 to −18.7 | −4.8 to +2.3 | 0.66–1.02 | Better |
| A7 III `DSC09419`, `09420` (bright scenes) | ILCE-7M3 | −0.8, −1.7 | +15.1, +14.6 | 0.98, 1.01 | Worse (too bright) |

Camera Natural improves 2010s–2020s interchangeable-lens cameras (where the legacy gap was
largest) and is too bright by 8–14 L* (about 0.5–0.75 EV) for older CCD-era compacts and DSLRs
and for already-bright scenes; −0.5 to −0.7 Exposure corrects those. Pixels clipped to white:
within 0.13 % of legacy and never above the camera's own on the seven files with the most clipping (others: at most 0.4 % more pixels with any channel at 255); more pixels reach
255 in one channel (bright saturated colours, hue kept by the range fit). Neutral balance is
unchanged (≤ 0.12 log). No crushed blacks (≤ 0.17 % of pixels at 0–2). Render cost on the CPU
is about 20 % above legacy (tabulated curve); export times are unchanged within noise.

## Camera Natural v2 and Auto Exposure (Interval 22.1)

Median L* difference from the camera's rendering (embedded preview; D3100: its own JPEG), no
edits, as-shot white balance. v2 differs from v1 only for calibrated models (D3100, A7 III).
Auto Exposure is the camera-matched suggestion; the last column is v2 with it accepted.

| File | Legacy | Natural v1 | Natural v2 | Auto Exposure | v2 + Auto |
| --- | --- | --- | --- | --- | --- |
| Apple-iPhone-12-Pro.DNG | −7.2 | +4.6 | +4.6 | −0.30 | −0.3 |
| Canon-5D-Mark-IV.CR2 | −26.9 | −15.7 | −15.7 | +1.00 | −0.6 |
| Canon-EOS-D60.CRW | −3.6 | +12.5 | +12.5 | −0.80 | −0.4 |
| Canon-EOS-R.CR3 | −27.3 | −11.2 | −11.2 | +0.75 | −0.1 |
| DJI_0020.DNG | −19.7 | −1.0 | −1.0 | none (matches) | −1.0 |
| DSCF3103.RAF | −5.5 | +1.8 | +1.8 | none | +1.8 |
| Fujifilm-X-T4.RAF | −6.2 | +4.7 | +4.7 | −0.35 | −0.1 |
| IMG20231031184843.dng | +1.4 | +8.1 | +8.1 | −0.60 | 0.0 |
| IMG_6266.CR3 | −7.6 | +1.1 | +1.1 | none | +1.1 |
| Nikon-Coolpix-P1000.NRW | −4.4 | +10.2 | +10.2 | −0.65 | +0.1 |
| Nikon-Z6.NEF | −19.3 | −5.2 | −5.2 | +0.30 | −0.5 |
| OM-System-OM-1.ORF | −21.4 | −6.6 | −6.6 | +0.40 | −0.4 |
| Panasonic-G9.RW2 | −20.3 | −7.5 | −7.5 | +0.45 | −0.6 |
| Ricoh-GR-III.DNG | −8.6 | −2.8 | −2.8 | none | −2.8 |
| Sony-DSC-R1.SR2 | −7.8 | +4.8 | +4.8 | −0.30 | +0.3 |
| sample-nrw-files-sample1.nrw | −7.9 | +8.6 | +8.6 | −0.55 | −0.4 |
| sample-orf-files-sample1.orf | 0.0 | +13.7 | +13.7 | −0.95 | −0.3 |
| sample-pef-files-sample1.pef | −3.4 | +10.4 | +10.4 | −0.70 | −0.1 |
| sample-rw2-files-sample1.rw2 | −6.8 | +9.5 | +9.5 | −0.60 | −0.3 |
| sample1.cr2 | −27.9 | −12.6 | −12.6 | +0.80 | −0.3 |
| D3100 `_DSC0114`–`0117` (camera JPEG) | −6.3 to −12.4 | +2.2 to +6.6 | −2.4 to +2.2 | none | −2.4 to +2.2 |
| A7 III `DSC09410`–`09418` | −2.5 to −18.7 | −4.8 to +2.3 | −1.2 to +4.8 | −0.50 on `09412` | −1.2 to +3.4 |
| A7 III `DSC09419`, `09420` | −0.8, −1.7 | +15.1, +14.6 | +19.0, +18.4 | −1.20, −1.15 | 0.0, +0.1 |

Camera Natural v2 improves the D3100 (genuine JPEGs) and, on average, the A7 III (mean |gap|
2.5 → 1.9 L*). Uncalibrated cameras keep their v1 offsets in the default rendering; accepting
Auto Exposure brings the 20 Interval 21 files within 2.8 L* (16 within 0.6; the other four had no suggestion because they were already within 0.3 EV) and the D3100 and A7 III frames within 3.4 L*. Pixels clipped
to white after Auto Exposure are never more than legacy's; neutral balance stays within 0.12
log. Auto Exposure is withheld where the preview already matches (within 0.3 EV). Browser:
the RAW worker decodes the preview in Chromium and Firefox (`check:editor:raw`: −1.15 EV on
`DSC09420`, no suggestion on the D3100 NEF); WebKit was checked only with the synthetic DNG,
which has no preview. Every validated file and both refusals pass `check:raw:compat`, and
`check:editor:raw-formats` (20/20 in Chromium and Firefox, mixed-profile batch ZIP, reopen).

## Camera Natural version 3 (December 2026)

Version 3 ([photography-editor.md](photography-editor.md#raw)) leaves 16 of the 20 validated files as
they were: daylight photos, and the EOS D60, which records no exposure. The three taken at dusk or
night change, and the DSC-R1 with its strong reds a little (chroma is relative to the camera's; each
gap with Auto Exposure is with that version's own suggestion):

| File | EV100 | L* gap, v2 → v3 | Chroma, v2 → v3 | Auto Exposure, v2 → v3 | L* gap with it, v2 → v3 |
| --- | --- | --- | --- | --- | --- |
| IMG20231031184843.dng (OPPO) | 5.1 | +8.1 → +4.7 | 0.94 → 1.23 | −0.60 → −0.40 | 0.0 → −1.8 |
| Nikon-Z6.NEF | 5.5 | −5.2 → −5.5 | 0.75 → 0.90 | +0.30 → none (under 0.3 EV) | −0.5 → −5.5 |
| Canon-EOS-R.CR3 | 8.7 | −11.2 → −8.2 | 0.66 → 0.72 | +0.75 → +0.45 | −0.1 → 0.0 |
| Sony-DSC-R1.SR2 | 12.5 | +4.8 → +4.7 | 0.80 → 0.85 | −0.30 → −0.30 | +0.3 → +0.3 |

Neutral balance stays within 0.13 log. Auto Exposure works from luminance alone, so a very colourful
night photo can end about 2 L* off. The evidence for version 3 is not these files but 2,434 pairs of
RAW files and camera JPEGs, listed in the editor guide.

## RAW to JPG (December 2026)

`check:editor:raw-convert` converted one genuine file per format at full size in Chromium 141
with the GPU: 5D Mark IV CR2 6744×4502, EOS D60 CRW 3088×2056, EOS R CR3 6742×4498, A7 III ARW
6024×4024, X-T4 RAF 6246×4170, COOLPIX P1000 NRW 4624×3470, Z 6 NEF 6064×4040, OM-1 ORF
5220×3912, G9 RW2 5208×3904, GR III DNG 6020×4024, DSC-R1 SR2 3924×2608, K-5 PEF 4950×3284.
Every JPEG carried the camera make and model, exposure, ISO and capture time. The lens appears
where LibRaw reads one: CR2, CR3, ARW, RAF, NEF and ORF did; CRW, NRW, RW2, DNG, SR2 and PEF did
not. No JPEG carried GPS. The F828 SRF was refused. Behaviour, timings and limits are in
[photography-editor.md](photography-editor.md#raw-to-jpg).

## CMS

`check:cms:editor` with `CMS_RAW_FORMATS_DIR` (Chromium) attaches one file per validated format
(DNG, CR2, CRW, CR3, RAF, NRW, NEF, ORF, RW2, SR2, PEF) to a photograph, identified by content
(stored once by SHA-256, never under its name's extension), renders it for the portfolio at full
size (5–31 s) and reopens the treatment with a fresh render. The SRF is refused with its reason
(HTTP 415). An HE NEF passes identification and fails in QuangEdit with the HE message; nothing is
rendered. Automatic HUYNH watermark drafts, approval and the publication dry run are
format-independent and stay covered by the ARW and HDR steps of the same check.

## Not verified

Physical iPhone or Android devices; Safari on macOS or iOS; Canon sRAW/mRAW, Fujifilm
compressed RAF from other bodies, Pentax K-1/K-3 III, Nikon HE NEFs (unsupported), Olympus
High Res Shot ORF, Panasonic high-resolution RW2, RAW HDR brackets from the new formats.
