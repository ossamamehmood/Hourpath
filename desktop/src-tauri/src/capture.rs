//! Screen capture: every screen, scaled and encoded as WebP with a small
//! preview. Blank frames (a locked screen, protected video) are skipped so
//! nobody gets a gallery of black squares.

use image::imageops::FilterType;
use image::RgbaImage;

pub const MAX_WIDTH: u32 = 1920;
pub const THUMB_WIDTH: u32 = 320;
/// The server accepts up to 600 KB; stay clear of it.
pub const MAX_BYTES: usize = 560_000;
pub const THUMB_MAX_BYTES: usize = 58_000;

pub struct Encoded {
    pub screen_index: u32,
    pub width: u32,
    pub height: u32,
    pub image: Vec<u8>,
    pub thumb: Option<Vec<u8>>,
}

/// True when a frame is (nearly) one flat colour: black, white or a single fill.
pub fn is_blank(img: &RgbaImage) -> bool {
    let (w, h) = img.dimensions();
    if w < 16 || h < 16 {
        return true;
    }
    // Sample a 32 x 18 grid; same rule as the web capture engine.
    let (mut min, mut max, mut sum, mut n) = (255u32, 0u32, 0u64, 0u64);
    for gy in 0..18u32 {
        for gx in 0..32u32 {
            let p = img.get_pixel(gx * (w - 1) / 31, gy * (h - 1) / 17);
            let l = (p[0] as u32 * 299 + p[1] as u32 * 587 + p[2] as u32 * 114) / 1000;
            min = min.min(l);
            max = max.max(l);
            sum += l as u64;
            n += 1;
        }
    }
    let mean = sum / n;
    (max - min) < 6 && !(12..=243).contains(&mean)
}

fn scale(img: &RgbaImage, max_w: u32) -> RgbaImage {
    let (w, h) = img.dimensions();
    if w <= max_w {
        return img.clone();
    }
    let nh = ((h as u64 * max_w as u64) / w as u64).max(1) as u32;
    image::imageops::resize(img, max_w, nh, FilterType::Triangle)
}

fn webp(img: &RgbaImage, quality: f32) -> Vec<u8> {
    let (w, h) = img.dimensions();
    webp::Encoder::from_rgba(img.as_raw(), w, h).encode(quality).to_vec()
}

/// Encode one frame under the size limit, trying lower quality and then a smaller size.
pub fn encode(frame: &RgbaImage, screen_index: u32) -> Option<Encoded> {
    if is_blank(frame) {
        return None;
    }
    let mut img = scale(frame, MAX_WIDTH);
    let mut bytes = Vec::new();
    'outer: for _ in 0..3 {
        for q in [72.0, 58.0, 44.0] {
            bytes = webp(&img, q);
            if bytes.len() <= MAX_BYTES {
                break 'outer;
            }
        }
        let w = img.width() * 3 / 4;
        img = scale(&img, w);
    }
    if bytes.len() > MAX_BYTES {
        return None;
    }
    let thumb_img = scale(&img, THUMB_WIDTH);
    let thumb = Some(webp(&thumb_img, 60.0)).filter(|t| t.len() <= THUMB_MAX_BYTES);
    Some(Encoded { screen_index, width: img.width(), height: img.height(), image: bytes, thumb })
}

/// Capture and encode every connected screen. Runs on a blocking thread.
pub fn capture_all() -> Vec<Encoded> {
    let monitors = match xcap::Monitor::all() {
        Ok(m) => m,
        Err(e) => {
            log::warn!("no monitors: {e}");
            return vec![];
        }
    };
    // Primary screen first, so it's always screen 0.
    let mut ordered: Vec<_> = monitors.into_iter().collect();
    ordered.sort_by_key(|m| if m.is_primary().unwrap_or(false) { 0 } else { 1 });
    ordered
        .iter()
        .enumerate()
        .filter_map(|(i, m)| {
            let frame = m.capture_image().ok()?;
            let frame = RgbaImage::from_raw(frame.width(), frame.height(), frame.into_raw())?;
            encode(&frame, i as u32)
        })
        .take(8)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn noisy(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_fn(w, h, |x, y| {
            let v = ((x * 7 + y * 13) % 255) as u8;
            image::Rgba([v, v.wrapping_mul(3), 255 - v, 255])
        })
    }

    #[test]
    fn blank_frames_are_skipped() {
        assert!(is_blank(&RgbaImage::from_pixel(1920, 1080, image::Rgba([0, 0, 0, 255]))));
        assert!(is_blank(&RgbaImage::from_pixel(1920, 1080, image::Rgba([255, 255, 255, 255]))));
        assert!(!is_blank(&RgbaImage::from_pixel(1920, 1080, image::Rgba([128, 128, 128, 255]))));
        assert!(encode(&RgbaImage::from_pixel(800, 600, image::Rgba([0, 0, 0, 255])), 0).is_none());
    }

    #[test]
    fn big_screens_are_scaled_and_fit_the_limit() {
        let e = encode(&noisy(3840, 2160), 1).expect("encoded");
        assert!(e.width <= MAX_WIDTH);
        assert_eq!(e.screen_index, 1);
        assert!(e.image.len() <= MAX_BYTES, "{} bytes", e.image.len());
        assert_eq!(&e.image[0..4], b"RIFF");
        assert_eq!(&e.image[8..12], b"WEBP");
        let t = e.thumb.expect("thumb");
        assert_eq!(&t[8..12], b"WEBP");
        assert!(t.len() <= THUMB_MAX_BYTES);
    }
}
