//! The words on screen, read by the Mac itself while the quick model is still thinking. The model
//! names the right control nearly every time but sometimes puts it in the wrong place, so its place is
//! checked against where that name really is. The words under a click also say what it is about to
//! press, whatever the model calls it.

use image::RgbaImage;

#[derive(Clone, Copy)]
pub struct Place {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

impl Place {
    fn centre(&self) -> (f64, f64) {
        ((self.left + self.right) / 2.0, (self.top + self.bottom) / 2.0)
    }

    fn away(&self, x: f64, y: f64) -> f64 {
        let dx = (self.left - x).max(x - self.right).max(0.0);
        let dy = (self.top - y).max(y - self.bottom).max(0.0);
        dx.hypot(dy)
    }

    fn with(&self, other: &Place) -> Place {
        Place {
            left: self.left.min(other.left),
            top: self.top.min(other.top),
            right: self.right.max(other.right),
            bottom: self.bottom.max(other.bottom),
        }
    }
}

pub struct Word {
    text: String,
    at: Place,
}

pub type Line = Vec<Word>;

/// Letters and digits only, lower case: "Launch plan.docx" and "launch plan docx" are the same name.
fn plain(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// The quick reader misses small print and the careful one misses some lists, so both read it. Together
/// they take a tenth to a third of a second, and the model takes one.
#[cfg(target_os = "macos")]
pub fn read(jpeg: &[u8], width: f64, height: f64) -> Vec<Line> {
    use objc2::{rc::autoreleasepool, AllocAnyThread};
    use objc2_foundation::{NSArray, NSData, NSDictionary, NSRange};
    use objc2_vision::{VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel};

    autoreleasepool(|_| {
        let mut lines = Vec::new();
        for level in [VNRequestTextRecognitionLevel::Accurate, VNRequestTextRecognitionLevel::Fast] {
            let handler = VNImageRequestHandler::initWithData_options(VNImageRequestHandler::alloc(), &NSData::with_bytes(jpeg), &NSDictionary::new());
            let request = VNRecognizeTextRequest::new();
            request.setRecognitionLevel(level);
            request.setUsesLanguageCorrection(false);
            let requests: &VNRequest = &request;
            if handler.performRequests_error(&NSArray::from_slice(&[requests])).is_err() {
                continue;
            }
            for found in request.results().iter().flat_map(|all| all.iter()) {
                let Some(best) = found.topCandidates(1).firstObject() else { continue };
                let text = best.string().to_string();
                let mut line = Line::new();
                let mut start = 0;
                let mut word = String::new();
                let mut at = 0;
                // One extra round with a space closes the last word. Vision counts in UTF-16.
                for c in text.chars().chain([' ']) {
                    if c.is_alphanumeric() {
                        if word.is_empty() {
                            start = at;
                        }
                        word.push(c);
                    } else if !word.is_empty() {
                        if let Ok(b) = unsafe { best.boundingBoxForRange_error(NSRange::new(start, at - start)) } {
                            let b = unsafe { b.boundingBox() };
                            line.push(Word {
                                text: plain(&word),
                                at: Place {
                                    left: b.origin.x * width,
                                    top: (1.0 - b.origin.y - b.size.height) * height,
                                    right: (b.origin.x + b.size.width) * width,
                                    bottom: (1.0 - b.origin.y) * height,
                                },
                            });
                        }
                        word.clear();
                    }
                    at += c.len_utf16();
                }
                lines.push(line);
            }
        }
        lines
    })
}

#[cfg(not(target_os = "macos"))]
pub fn read(_jpeg: &[u8], _width: f64, _height: f64) -> Vec<Line> {
    Vec::new()
}

fn labels(lines: &[Line], name: &str) -> Vec<Place> {
    let want = plain(name);
    let mut found = Vec::new();
    if want.chars().count() < 2 {
        return found;
    }
    for line in lines {
        for i in 0..line.len() {
            let mut got = String::new();
            let mut at = line[i].at;
            for word in &line[i..] {
                got.push_str(&word.text);
                at = at.with(&word.at);
                if got.len() >= want.len() {
                    break;
                }
            }
            if got == want {
                found.push(at);
            }
        }
    }
    found
}

/// Nothing drawn anywhere near: an empty text box still shows its border.
fn blank(picture: &RgbaImage, x: f64, y: f64) -> bool {
    let (w, h) = picture.dimensions();
    let (mut low, mut high) = (255u8, 0u8);
    for py in (y - 22.0).max(0.0) as u32..((y + 22.0).max(0.0) as u32).min(h) {
        for px in (x - 30.0).max(0.0) as u32..((x + 30.0).max(0.0) as u32).min(w) {
            let [r, g, b, _] = picture.get_pixel(px, py).0;
            let light = ((r as u32 * 3 + g as u32 * 6 + b as u32) / 10) as u8;
            low = low.min(light);
            high = high.max(light);
        }
    }
    high.saturating_sub(low) < 12
}

/// Where the control called `name` is, given where the model put it, and its label when that is what
/// sits there. The model's place stands unless nothing there makes sense and the name is written
/// somewhere else. None when it is nowhere.
pub fn settle(lines: &[Line], picture: &RgbaImage, x: f64, y: f64, name: &str, field: bool) -> Option<(f64, f64, Option<Place>)> {
    let (w, h) = (picture.width() as f64, picture.height() as f64);
    let edge = x <= 2.0 || y <= 2.0 || x >= w - 2.0 || y >= h - 2.0;
    let nearest = labels(lines, name).into_iter().min_by(|a, b| a.away(x, y).total_cmp(&b.away(x, y)));
    let Some(label) = nearest else { return (!edge).then_some((x, y, None)) };
    if label.away(x, y) <= 14.0 {
        return Some((x, y, Some(label)));
    }
    if !edge && !blank(picture, x, y) {
        // A switch sits at the far end of its label's row, and an icon has no words on it.
        let same_row = (label.centre().1 - y).abs() <= 16.0;
        let wordless = !lines.iter().flatten().any(|word| word.at.away(x, y) <= 3.0);
        if same_row || field || wordless {
            return Some((x, y, None));
        }
    }
    let (x, y) = label.centre();
    Some((x, y, Some(label)))
}

/// What the control at this place says on it, read outward from the point until there is a gap.
pub fn under(lines: &[Line], x: f64, y: f64) -> String {
    let mut best = String::new();
    for line in lines {
        let near = |w: &&Word| (w.at.centre().1 - y).abs() <= 12.0;
        let row: Vec<&Word> = line.iter().filter(near).collect();
        let Some(first) = row.iter().position(|w| w.at.left - 14.0 <= x && x <= w.at.right + 14.0) else { continue };
        let (mut from, mut to) = (first, first);
        while from > 0 && row[from].at.left - row[from - 1].at.right <= 9.0 {
            from -= 1;
        }
        while to + 1 < row.len() && row[to + 1].at.left - row[to].at.right <= 9.0 {
            to += 1;
        }
        let text = row[from..=to].iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ");
        if text.len() > best.len() {
            best = text;
        }
    }
    best
}
