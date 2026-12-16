/**
 * Meta Graph API version for WhatsApp calls. Meta lists the versions and
 * their end dates at developers.facebook.com/docs/graph-api/changelog/versions.
 * Set WHATSAPP_GRAPH_VERSION to move to a newer one without a code change.
 */
export const graphVersion = () => process.env.WHATSAPP_GRAPH_VERSION || "v26.0";
