"""Step 1 of the label pipeline: clean up the photo and check it is usable.

- fixes phone rotation (EXIF), converts to RGB
- downsizes very large photos (faster upload to the model, same readability)
- stretches contrast and sharpens a little, which helps small print
- measures sharpness, brightness and glare so the app can say "too blurry, try again"
"""
import io
from dataclasses import dataclass, field

from PIL import Image, ImageFilter, ImageOps, ImageStat

MAX_SIDE = 1600
THUMB_SIDE = 320

# Thresholds picked by eye on phone photos; tune them with your own test labels.
BLUR_MIN = 60.0        # variance of the edge image; below this the text is usually smeared
DARK_MAX = 60.0        # mean brightness (0-255) below this is too dark
GLARE_MAX = 0.06       # share of fully blown-out (pure white) pixels; white label paper is not glare


@dataclass
class Quality:
    sharpness: float
    brightness: float
    glare: float
    width: int
    height: int
    problems: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.problems

    def as_dict(self) -> dict:
        return {"sharpness": round(self.sharpness, 1), "brightness": round(self.brightness, 1),
                "glare": round(self.glare, 3), "width": self.width, "height": self.height,
                "problems": self.problems, "ok": self.ok}


@dataclass
class Prepared:
    jpeg: bytes          # cleaned photo sent to the reader
    thumb: bytes         # small copy kept for the pharmacist's view
    quality: Quality


def load(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img)
    return img.convert("RGB")


def measure(img: Image.Image) -> Quality:
    grey = img.convert("L")
    small = grey.copy()
    small.thumbnail((800, 800))
    edges = small.filter(ImageFilter.FIND_EDGES)
    sharpness = ImageStat.Stat(edges).var[0]
    brightness = ImageStat.Stat(small).mean[0]
    hist = small.histogram()
    glare = sum(hist[254:]) / max(1, sum(hist))
    problems = []
    if sharpness < BLUR_MIN:
        problems.append("blurry")
    if brightness < DARK_MAX:
        problems.append("dark")
    if glare > GLARE_MAX:
        problems.append("glare")
    return Quality(sharpness, brightness, glare, img.width, img.height, problems)


def enhance(img: Image.Image) -> Image.Image:
    out = img.copy()
    out.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    out = ImageOps.autocontrast(out, cutoff=1)
    out = out.filter(ImageFilter.UnsharpMask(radius=2, percent=80, threshold=3))
    return out


def to_jpeg(img: Image.Image, quality=88) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def prepare(data: bytes) -> Prepared:
    img = load(data)
    quality = measure(img)
    cleaned = enhance(img)
    thumb = img.copy()
    thumb.thumbnail((THUMB_SIDE, THUMB_SIDE), Image.LANCZOS)
    return Prepared(to_jpeg(cleaned), to_jpeg(thumb, 80), quality)
