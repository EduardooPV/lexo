use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::{AppHandle, Manager};

use crate::languages::base;
use crate::settings::{load_settings, persist_settings};
use crate::state::AppState;

const LANGUAGETOOL_URL: &str = "https://api.languagetool.org/v2/check";
/// The free LanguageTool endpoint takes 20 KB per request, form encoding aside.
const MAX_CHECK_BYTES: usize = 15_000;
/// Above this, LanguageTool's own detection overrules the language we asked for.
const DETECTION_CONFIDENCE: f64 = 0.9;
/// Matters of taste or typography, not mistakes worth interrupting for.
const IGNORED_ISSUE_TYPES: &[&str] = &["style", "typographical", "whitespace"];

#[derive(Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WritingCheck {
    corrected: String,
    issues: Vec<WritingIssue>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WritingIssue {
    original: String,
    replacement: String,
    message: String,
    /// Where the replacement starts in `corrected`, in UTF-16 units — the unit
    /// JavaScript strings are indexed by.
    at: usize,
}

#[derive(Deserialize)]
struct CheckResponse {
    language: ResponseLanguage,
    matches: Vec<Match>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResponseLanguage {
    detected_language: Option<DetectedLanguage>,
}

#[derive(Deserialize)]
struct DetectedLanguage {
    code: String,
    #[serde(default)]
    confidence: f64,
}

#[derive(Deserialize)]
struct Match {
    message: String,
    offset: usize,
    length: usize,
    replacements: Vec<Replacement>,
    rule: Rule,
}

#[derive(Deserialize)]
struct Replacement {
    value: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Rule {
    #[serde(default)]
    issue_type: String,
}

/// DeepL reports a bare source language ("EN"), while LanguageTool only spells
/// English, Portuguese and German with a variant, so the user's own pair decides.
fn check_language(source: &str, primary: &str, secondary: &str) -> Option<&'static str> {
    let source = base(source);
    let variant = [primary, secondary]
        .into_iter()
        .find(|language| base(language) == source)
        .unwrap_or(source);
    Some(match source {
        "EN" if variant == "EN-GB" => "en-GB",
        "EN" => "en-US",
        "PT" if variant == "PT-PT" => "pt-PT",
        "PT" => "pt-BR",
        "DE" if variant == "DE-CH" => "de-CH",
        "DE" => "de-DE",
        "AR" => "ar",
        "BE" => "be-BY",
        "BR" => "br-FR",
        "CA" => "ca-ES",
        "DA" => "da-DK",
        "EL" => "el-GR",
        "EO" => "eo",
        "ES" => "es",
        "FR" => "fr",
        "GA" => "ga-IE",
        "GL" => "gl-ES",
        "IT" => "it",
        "NL" => "nl",
        "PL" => "pl-PL",
        "RO" => "ro-RO",
        "RU" => "ru-RU",
        "SK" => "sk-SK",
        "SL" => "sl-SI",
        "SV" => "sv",
        "UK" => "uk-UA",
        _ => return None,
    })
}

/// A pinned direction can label Portuguese text as English; checking it as
/// English would flag every word.
fn is_other_language(response: &CheckResponse, language: &str) -> bool {
    response
        .language
        .detected_language
        .as_ref()
        .is_some_and(|detected| {
            detected.confidence >= DETECTION_CONFIDENCE && base(&detected.code) != base(language)
        })
}

fn apply_matches(text: &str, mut matches: Vec<Match>) -> WritingCheck {
    let units: Vec<u16> = text.encode_utf16().collect();
    let mut corrected: Vec<u16> = Vec::with_capacity(units.len());
    let mut issues = Vec::new();
    let mut cursor = 0;

    matches.sort_by_key(|found| found.offset);
    for found in matches {
        if IGNORED_ISSUE_TYPES.contains(&found.rule.issue_type.as_str()) {
            continue;
        }
        let Some(replacement) = found.replacements.into_iter().next() else {
            continue;
        };
        let end = found.offset.saturating_add(found.length);
        if found.offset < cursor || end > units.len() {
            continue;
        }
        corrected.extend_from_slice(&units[cursor..found.offset]);
        issues.push(WritingIssue {
            original: String::from_utf16_lossy(&units[found.offset..end]),
            message: found.message,
            at: corrected.len(),
            replacement: replacement.value.clone(),
        });
        corrected.extend(replacement.value.encode_utf16());
        cursor = end;
    }
    corrected.extend_from_slice(&units[cursor..]);

    WritingCheck {
        corrected: String::from_utf16_lossy(&corrected),
        issues,
    }
}

async fn request_check(
    client: &reqwest::Client,
    text: &str,
    language: &str,
) -> Result<WritingCheck, String> {
    let response = client
        .post(LANGUAGETOOL_URL)
        .timeout(Duration::from_secs(8))
        .form(&[("text", text), ("language", language)])
        .send()
        .await
        .map_err(|e| format!("writing_error: {e}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "writing_error: LanguageTool http {}",
            response.status().as_u16()
        ));
    }
    let response: CheckResponse = response
        .json()
        .await
        .map_err(|e| format!("writing_error: {e}"))?;

    if is_other_language(&response, language) {
        return Ok(WritingCheck::default());
    }
    Ok(apply_matches(text, response.matches))
}

#[tauri::command]
pub async fn check_writing(
    app: AppHandle,
    text: String,
    source: String,
) -> Result<WritingCheck, String> {
    let settings = load_settings(&app);
    // Nothing leaves for LanguageTool unless the user turned the check on.
    if settings.check_writing != Some(true) || text.len() > MAX_CHECK_BYTES {
        return Ok(WritingCheck::default());
    }
    let Some(language) = check_language(&source, &settings.primary_lang, &settings.secondary_lang)
    else {
        return Ok(WritingCheck::default());
    };
    request_check(&app.state::<AppState>().http, &text, language).await
}

#[tauri::command]
pub fn set_check_writing(app: AppHandle, enabled: bool) -> Result<(), String> {
    persist_settings(&app, |settings| {
        settings.check_writing = Some(enabled);
        true
    })
    .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn response(matches: serde_json::Value, detected: &str, confidence: f64) -> CheckResponse {
        serde_json::from_value(serde_json::json!({
            "language": { "detectedLanguage": { "code": detected, "confidence": confidence } },
            "matches": matches,
        }))
        .unwrap()
    }

    fn found(offset: usize, length: usize, value: &str, issue_type: &str) -> serde_json::Value {
        serde_json::json!({
            "message": "Possible mistake", "offset": offset, "length": length,
            "replacements": if value.is_empty() { vec![] } else { vec![serde_json::json!({ "value": value })] },
            "rule": { "issueType": issue_type },
        })
    }

    fn apply(text: &str, matches: serde_json::Value) -> WritingCheck {
        apply_matches(text, response(matches, "en-US", 1.0).matches)
    }

    #[test]
    fn corrects_every_mistake_and_locates_it_in_the_corrected_text() {
        let check = apply(
            "You can explanin in portuguese please?",
            serde_json::json!([
                found(20, 10, "Portuguese", "misspelling"),
                found(8, 8, "explain", "misspelling")
            ]),
        );
        assert_eq!(check.corrected, "You can explain in Portuguese please?");
        assert_eq!(check.issues[0].original, "explanin");
        assert_eq!((check.issues[0].at, check.issues[1].at), (8, 19));
    }

    #[test]
    fn offsets_count_utf16_units() {
        let check = apply(
            "🌍é helo",
            serde_json::json!([found(4, 4, "hello", "misspelling")]),
        );
        assert_eq!(check.corrected, "🌍é hello");
        assert_eq!(check.issues[0].at, 4);
    }

    #[test]
    fn skips_style_overlapping_out_of_range_and_unfixable_matches() {
        let check = apply(
            "helo wrld",
            serde_json::json!([
                found(0, 4, "hello", "misspelling"),
                found(2, 5, "x", "grammar"),
                found(5, 4, "", "misspelling"),
                found(5, 4, "World", "style"),
                found(8, 40, "x", "grammar")
            ]),
        );
        assert_eq!(check.corrected, "hello wrld");
        assert_eq!(check.issues.len(), 1);
    }

    #[test]
    fn the_language_pair_picks_the_variant() {
        assert_eq!(check_language("EN", "PT-BR", "EN-US"), Some("en-US"));
        assert_eq!(check_language("EN", "PT-BR", "EN-GB"), Some("en-GB"));
        assert_eq!(check_language("PT", "PT-PT", "EN-US"), Some("pt-PT"));
        assert_eq!(check_language("EN", "FR", "DE"), Some("en-US"));
        assert_eq!(check_language("TR", "PT-BR", "EN-US"), None);
        assert_eq!(check_language("", "PT-BR", "EN-US"), None);
    }

    #[test]
    fn a_confident_detection_of_another_language_discards_the_check() {
        let none = || serde_json::json!([]);
        assert!(is_other_language(&response(none(), "pt-BR", 0.99), "en-US"));
        assert!(!is_other_language(&response(none(), "pt-BR", 0.5), "en-US"));
        assert!(!is_other_language(
            &response(none(), "en-GB", 0.99),
            "en-US"
        ));
    }

    /// Talks to the real service: `cargo test -- --ignored languagetool`.
    #[test]
    #[ignore]
    fn languagetool_corrects_a_real_sentence() {
        let check = tauri::async_runtime::block_on(request_check(
            &reqwest::Client::new(),
            "You can explanin in portuguese please?",
            "en-US",
        ))
        .unwrap();
        assert_eq!(check.corrected, "You can explain in Portuguese please?");
    }
}
