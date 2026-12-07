use super::*;
use oi_kit_providers::netlog;

impl AcpConnection {
    pub(super) fn on_network_log_list(
        &self,
        req: NetworkLogListRequest,
    ) -> Result<NetworkLogListResponse, agent_client_protocol::Error> {
        if req.clear {
            netlog::clear();
        }
        let snapshot = netlog::snapshot(req.since_rev);
        let entries = snapshot
            .entries
            .iter()
            .map(serde_json::to_value)
            .collect::<Result<_, _>>()
            .internal_err()?;
        Ok(NetworkLogListResponse {
            entries,
            latest_rev: snapshot.latest_rev,
        })
    }
}
