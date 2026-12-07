use std::io::Write;

use once_cell::sync::Lazy;
use regex::Regex;
use rmcp::model::{CallToolResult, ContentBlock, ErrorData};

use crate::config::Config;

const DEFAULT_TRIM_CHARS: usize = 12_000;
const MIN_REPEATS_TO_COLLAPSE: usize = 3;

static ANSI_ESCAPE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\x1b\[[0-9;?]*[ -/]*[@-~]").expect("valid regex"));

fn trim_chars() -> usize {
    Config::global()
        .get_param::<usize>("GOOSE_TOOL_RESULT_TRIM_CHARS")
        .unwrap_or(DEFAULT_TRIM_CHARS)
}

/// Shrinks oversized tool output before it enters the conversation. The full
/// original is spilled to a file so the model can search it on demand.
/// Setting `GOOSE_TOOL_RESULT_TRIM_CHARS` to 0 disables trimming.
pub(super) fn trim_tool_response(
    response: Result<CallToolResult, ErrorData>,
) -> Result<CallToolResult, ErrorData> {
    let limit = trim_chars();
    if limit == 0 {
        return response;
    }
    response.map(|mut result| {
        result.content = result
            .content
            .into_iter()
            .map(|block| match block.as_text() {
                Some(text) => ContentBlock::text(trim_text(&text.text, limit)),
                None => block,
            })
            .collect();
        result
    })
}

fn trim_text(original: &str, limit: usize) -> String {
    if original.chars().count() <= limit {
        return original.to_string();
    }
    let cleaned = collapse_repeated_lines(&ANSI_ESCAPE.replace_all(original, ""));
    if cleaned.chars().count() <= limit {
        return cleaned;
    }
    let keep = limit / 2;
    let head = take_head(&cleaned, keep);
    let tail = take_tail(&cleaned, keep);
    let omitted = cleaned.chars().count() - head.chars().count() - tail.chars().count();
    let pointer = match spill_to_file(original) {
        Ok(path) => {
            format!("full output saved to {path}; search or read that file for the omitted part")
        }
        Err(_) => "full output was not saved".to_string(),
    };
    format!(
        "{head}\n[... {omitted} characters omitted from tool output ({} characters total); {pointer} ...]\n{tail}",
        original.chars().count()
    )
}

fn collapse_repeated_lines(text: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    let mut lines = text.lines().peekable();
    while let Some(line) = lines.next() {
        let mut repeats = 0;
        while lines.peek() == Some(&line) {
            lines.next();
            repeats += 1;
        }
        out.push(line.to_string());
        if repeats + 1 >= MIN_REPEATS_TO_COLLAPSE {
            out.push(format!("[previous line repeated {repeats} more times]"));
        } else {
            out.extend(std::iter::repeat_n(line.to_string(), repeats));
        }
    }
    out.join("\n")
}

fn take_head(text: &str, max_chars: usize) -> &str {
    let end = text
        .char_indices()
        .nth(max_chars)
        .map_or(text.len(), |(index, _)| index);
    let head = &text[..end];
    head.rfind('\n').map_or(head, |newline| &head[..newline])
}

fn take_tail(text: &str, max_chars: usize) -> &str {
    let total = text.chars().count();
    let start = text
        .char_indices()
        .nth(total.saturating_sub(max_chars))
        .map_or(0, |(index, _)| index);
    let tail = &text[start..];
    tail.find('\n').map_or(tail, |newline| &tail[newline + 1..])
}

fn spill_to_file(content: &str) -> std::io::Result<String> {
    let mut file = tempfile::Builder::new()
        .prefix("goose_tool_output_")
        .suffix(".txt")
        .tempfile()?;
    file.write_all(content.as_bytes())?;
    let (_, path) = file.keep()?;
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_text_is_untouched() {
        assert_eq!(trim_text("short output", 100), "short output");
    }

    #[test]
    fn ansi_and_repeats_are_removed_before_truncating() {
        let noisy = format!("\x1b[31m{}\x1b[0m", "same line\n".repeat(50));
        let trimmed = trim_text(&noisy, 200);
        assert!(!trimmed.contains('\x1b'));
        assert!(trimmed.contains("[previous line repeated 49 more times]"));
        assert!(!trimmed.contains("omitted"));
    }

    #[test]
    fn large_text_keeps_head_and_tail_and_spills_original() {
        let lines: Vec<String> = (0..2000)
            .map(|i| format!("line {i} with some padding text"))
            .collect();
        let original = lines.join("\n");
        let trimmed = trim_text(&original, 1000);

        assert!(trimmed.starts_with("line 0 "));
        assert!(trimmed.ends_with("line 1999 with some padding text"));
        assert!(trimmed.contains("characters omitted from tool output"));
        assert!(trimmed.chars().count() < 1500);

        let path = trimmed
            .split("full output saved to ")
            .nth(1)
            .and_then(|rest| rest.split(';').next())
            .expect("pointer to spilled file");
        assert_eq!(std::fs::read_to_string(path).unwrap(), original);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn multibyte_text_is_cut_on_char_boundaries() {
        let original: String = (0..500).map(|i| format!("héllo wörld ✓ {i}\n")).collect();
        let trimmed = trim_text(&original, 400);
        assert!(trimmed.contains("omitted"));
    }

    #[test]
    fn non_text_blocks_and_errors_pass_through() {
        let err = ErrorData::internal_error("boom", None);
        assert!(trim_tool_response(Err(err)).is_err());
    }
}
