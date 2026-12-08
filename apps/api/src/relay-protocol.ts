/**
 * En-têtes échangés entre le Worker relais (relay.ts) et le serveur Node.js (node/handler.ts).
 * Le serveur ne croit les deux derniers que si la clé partagée est juste.
 */
export const RELAY_KEY_HEADER = 'x-relay-key';
export const RELAY_HOST_HEADER = 'x-relay-host';
export const RELAY_IP_HEADER = 'x-relay-ip';
