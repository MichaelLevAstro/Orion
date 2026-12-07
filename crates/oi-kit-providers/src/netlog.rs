//! In-memory log of outbound HTTP calls, with request and response contents,
//! read by the desktop network inspector.

use bytes::Bytes;
use futures::Stream;
use reqwest::header::HeaderMap;
use serde::Serialize;
use std::collections::VecDeque;
use std::pin::Pin;
use std::sync::{Mutex, MutexGuard};
use std::task::{Context, Poll};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const MAX_ENTRIES: usize = 500;
const MAX_BODY_BYTES: usize = 256 * 1024;

const SENSITIVE_HEADERS: &[&str] = &[
    "authorization",
    "proxy-authorization",
    "cookie",
    "set-cookie",
    "x-api-key",
    "api-key",
    "x-goog-api-key",
    "openai-organization",
];
const SENSITIVE_QUERY_KEYS: &[&str] = &[
    "key",
    "api_key",
    "apikey",
    "token",
    "access_token",
    "signature",
    "sig",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NetState {
    Pending,
    Streaming,
    Complete,
    Failed,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetBody {
    pub text: String,
    pub bytes: u64,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetEntry {
    pub id: u64,
    pub rev: u64,
    pub host: String,
    pub method: String,
    pub url: String,
    pub started_at_ms: u64,
    pub duration_ms: Option<u64>,
    pub state: NetState,
    pub request_headers: Vec<(String, String)>,
    pub request_body: NetBody,
    pub status: Option<u16>,
    pub response_headers: Vec<(String, String)>,
    pub response_body: NetBody,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetSnapshot {
    pub entries: Vec<NetEntry>,
    pub latest_rev: u64,
}

#[derive(Default)]
struct RawBody {
    data: Vec<u8>,
    bytes: u64,
    truncated: bool,
}

impl RawBody {
    fn append(&mut self, chunk: &[u8]) {
        self.bytes += chunk.len() as u64;
        let room = MAX_BODY_BYTES.saturating_sub(self.data.len());
        if chunk.len() > room {
            self.truncated = true;
        }
        self.data.extend_from_slice(&chunk[..chunk.len().min(room)]);
    }

    fn view(&self) -> NetBody {
        NetBody {
            text: String::from_utf8_lossy(&self.data).into_owned(),
            bytes: self.bytes,
            truncated: self.truncated,
        }
    }
}

struct Record {
    entry: NetEntry,
    request_body: RawBody,
    response_body: RawBody,
    started: Instant,
}

#[derive(Default)]
struct Log {
    next_id: u64,
    rev: u64,
    records: VecDeque<Record>,
}

static LOG: Mutex<Log> = Mutex::new(Log {
    next_id: 1,
    rev: 0,
    records: VecDeque::new(),
});

fn log() -> MutexGuard<'static, Log> {
    LOG.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Log {
    fn update(&mut self, id: u64, apply: impl FnOnce(&mut Record)) {
        self.rev += 1;
        let rev = self.rev;
        if let Some(record) = self.records.iter_mut().rev().find(|r| r.entry.id == id) {
            apply(record);
            record.entry.rev = rev;
            record.entry.duration_ms = match record.entry.state {
                NetState::Complete | NetState::Failed => {
                    Some(record.started.elapsed().as_millis() as u64)
                }
                _ => record.entry.duration_ms,
            };
        }
    }
}

fn redact_value(value: &str) -> String {
    let visible: String = value.chars().take(8).collect();
    format!("{visible}…[redacted]")
}

fn header_list(headers: &HeaderMap) -> Vec<(String, String)> {
    headers
        .iter()
        .map(|(name, value)| {
            let value = value.to_str().unwrap_or("[binary]");
            let value = if SENSITIVE_HEADERS.contains(&name.as_str()) {
                redact_value(value)
            } else {
                value.to_string()
            };
            (name.as_str().to_string(), value)
        })
        .collect()
}

fn redacted_url(url: &url::Url) -> String {
    if !url
        .query_pairs()
        .any(|(key, _)| SENSITIVE_QUERY_KEYS.contains(&key.to_ascii_lowercase().as_str()))
    {
        return url.to_string();
    }
    let mut redacted = url.clone();
    redacted
        .query_pairs_mut()
        .clear()
        .extend_pairs(url.query_pairs().map(|(key, value)| {
            if SENSITIVE_QUERY_KEYS.contains(&key.to_ascii_lowercase().as_str()) {
                (key.into_owned(), "[redacted]".to_string())
            } else {
                (key.into_owned(), value.into_owned())
            }
        }));
    redacted.to_string()
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default()
}

/// Records an outgoing request and returns the id used to attach its response.
pub fn begin(request: &reqwest::Request) -> u64 {
    let mut request_body = RawBody::default();
    match request.body() {
        Some(body) => match body.as_bytes() {
            Some(bytes) => request_body.append(bytes),
            None => request_body.append(b"[streamed request body]"),
        },
        None => {}
    }

    let mut log = log();
    let id = log.next_id;
    log.next_id += 1;
    log.rev += 1;
    let rev = log.rev;
    log.records.push_back(Record {
        entry: NetEntry {
            id,
            rev,
            host: request.url().host_str().unwrap_or_default().to_string(),
            method: request.method().to_string(),
            url: redacted_url(request.url()),
            started_at_ms: now_ms(),
            duration_ms: None,
            state: NetState::Pending,
            request_headers: header_list(request.headers()),
            request_body: NetBody::default(),
            status: None,
            response_headers: Vec::new(),
            response_body: NetBody::default(),
            error: None,
        },
        request_body,
        response_body: RawBody::default(),
        started: Instant::now(),
    });
    if let Some(record) = log.records.back_mut() {
        record.entry.request_body = record.request_body.view();
    }
    while log.records.len() > MAX_ENTRIES {
        log.records.pop_front();
    }
    id
}

pub fn fail(id: u64, error: &str) {
    log().update(id, |record| {
        record.entry.state = NetState::Failed;
        record.entry.error = Some(error.to_string());
    });
}

fn finish(id: u64, note: Option<&str>) {
    log().update(id, |record| {
        if record.entry.state != NetState::Failed {
            record.entry.state = NetState::Complete;
        }
        if let Some(note) = note {
            record.entry.error.get_or_insert_with(|| note.to_string());
        }
    });
}

fn append_response(id: u64, chunk: &[u8]) {
    log().update(id, |record| {
        record.response_body.append(chunk);
        record.entry.response_body = record.response_body.view();
        record.entry.state = NetState::Streaming;
    });
}

pub fn snapshot(since_rev: u64) -> NetSnapshot {
    let log = log();
    NetSnapshot {
        entries: log
            .records
            .iter()
            .filter(|record| record.entry.rev > since_rev)
            .map(|record| record.entry.clone())
            .collect(),
        latest_rev: log.rev,
    }
}

pub fn clear() {
    let mut log = log();
    log.records.clear();
    log.rev += 1;
}

#[derive(Clone)]
struct OriginalUrl(String);

/// `tap` rebuilds the response, which resets `Response::url()`; this restores it.
pub fn response_url(response: &reqwest::Response) -> String {
    response
        .extensions()
        .get::<OriginalUrl>()
        .map(|original| original.0.clone())
        .unwrap_or_else(|| response.url().to_string())
}

struct TapStream {
    id: u64,
    inner: Pin<Box<dyn Stream<Item = reqwest::Result<Bytes>> + Send>>,
    ended: bool,
}

impl Stream for TapStream {
    type Item = reqwest::Result<Bytes>;

    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let polled = self.inner.as_mut().poll_next(cx);
        match &polled {
            Poll::Ready(Some(Ok(chunk))) => append_response(self.id, chunk),
            Poll::Ready(Some(Err(error))) => {
                self.ended = true;
                fail(self.id, &error.to_string());
            }
            Poll::Ready(None) => {
                self.ended = true;
                finish(self.id, None);
            }
            Poll::Pending => {}
        }
        polled
    }
}

impl Drop for TapStream {
    fn drop(&mut self) {
        if !self.ended {
            finish(self.id, Some("response body dropped before it ended"));
        }
    }
}

/// Logs the response status and headers, then mirrors the body into the log
/// as the caller reads it.
pub fn tap(id: u64, response: reqwest::Response) -> reqwest::Response {
    let status = response.status();
    let version = response.version();
    let headers = response.headers().clone();
    let mut extensions = response.extensions().clone();
    extensions.insert(OriginalUrl(response.url().to_string()));

    log().update(id, |record| {
        record.entry.status = Some(status.as_u16());
        record.entry.response_headers = header_list(&headers);
    });

    let body = reqwest::Body::wrap_stream(TapStream {
        id,
        inner: Box::pin(response.bytes_stream()),
        ended: false,
    });
    let mut tapped = http::Response::new(body);
    *tapped.status_mut() = status;
    *tapped.version_mut() = version;
    *tapped.headers_mut() = headers;
    *tapped.extensions_mut() = extensions;
    reqwest::Response::from(tapped)
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::method;
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[test]
    fn redacts_credentials_in_headers_and_urls() {
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer sk-secret-value".parse().unwrap());
        headers.insert("content-type", "application/json".parse().unwrap());
        let listed = header_list(&headers);
        let auth = listed.iter().find(|(name, _)| name == "authorization");
        assert_eq!(auth.unwrap().1, "Bearer s…[redacted]");
        assert!(listed
            .iter()
            .any(|(name, value)| name == "content-type" && value == "application/json"));

        let url = url::Url::parse("https://example.com/v1?key=abc123&model=x").unwrap();
        let redacted = redacted_url(&url);
        assert!(!redacted.contains("abc123"));
        assert!(redacted.contains("model=x"));
    }

    #[test]
    fn body_is_capped_but_byte_count_is_exact() {
        let mut body = RawBody::default();
        body.append(&vec![b'a'; MAX_BODY_BYTES]);
        body.append(b"more");
        assert!(body.truncated);
        assert_eq!(body.bytes, MAX_BODY_BYTES as u64 + 4);
        assert_eq!(body.view().text.len(), MAX_BODY_BYTES);
    }

    #[tokio::test]
    async fn tap_records_request_and_streamed_response() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(200).set_body_string("data: hello\n\n"))
            .mount(&server)
            .await;

        let client = reqwest::Client::new();
        let request = client
            .post(format!("{}/chat?key=topsecret", server.uri()))
            .header("authorization", "Bearer abcdefghijkl")
            .body("{\"prompt\":\"hi\"}")
            .build()
            .unwrap();
        let id = begin(&request);
        let response = tap(id, client.execute(request).await.unwrap());
        assert_eq!(response.text().await.unwrap(), "data: hello\n\n");

        let entry = snapshot(0)
            .entries
            .into_iter()
            .find(|entry| entry.id == id)
            .unwrap();
        assert_eq!(entry.state, NetState::Complete);
        assert_eq!(entry.status, Some(200));
        assert_eq!(entry.request_body.text, "{\"prompt\":\"hi\"}");
        assert_eq!(entry.response_body.text, "data: hello\n\n");
        assert!(!entry.url.contains("topsecret"));
        assert!(entry.duration_ms.is_some());
    }
}
