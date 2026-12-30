//! WebP stills on macOS: WKWebView's canvas can't write WebP (it silently returns PNG), so the page sends the pixels here.

use tauri::ipc::{InvokeBody, Request, Response};

/// Body: RGBA pixels (not premultiplied). Headers: x-width, x-height, x-quality (0-100). Returns the WebP file.
#[tauri::command(async)]
pub fn encode_webp(request: Request<'_>) -> Result<Response, String> {
    let number = |name: &str| -> Result<f32, String> {
        let value = request.headers().get(name).ok_or_else(|| format!("Missing {name}."))?;
        value.to_str().map_err(|e| e.to_string())?.parse().map_err(|_| format!("Invalid {name}."))
    };
    let (width, height) = (number("x-width")? as u32, number("x-height")? as u32);
    let quality = number("x-quality")?.clamp(0.0, 100.0);
    let InvokeBody::Raw(pixels) = request.body() else {
        return Err("Expected binary pixels.".into());
    };
    // 16383 px is WebP's limit per side
    if !(1..=16383).contains(&width) || !(1..=16383).contains(&height) || pixels.len() != width as usize * height as usize * 4 {
        return Err("The pixels don't match the image size.".into());
    }
    let out = webp::Encoder::from_rgba(pixels, width, height)
        .encode_simple(false, quality)
        .map_err(|e| format!("Could not encode WebP: {e:?}"))?;
    Ok(Response::new(out.to_vec()))
}
