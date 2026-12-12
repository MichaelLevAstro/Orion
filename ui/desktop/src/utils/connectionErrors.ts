const TRANSIENT_CONNECTION_ERROR = /websocket|transport has been disposed|connection closed/i;

export function isTransientConnectionError(message: string): boolean {
  return TRANSIENT_CONNECTION_ERROR.test(message);
}
