const { HttpError } = require("../errors");
const { callJson } = require("./http");

// Interface : getShipmentByOrder(orderId) -> { status, ... } | null
function createShippingClient({ mode, url, timeoutMs, registryClient }) {
  if (mode === "rest") {
    return {
      async getShipmentByOrder(orderId, authorization) {
        const baseUrl = registryClient
          ? await registryClient.getServiceUrl("shipping-service", url)
          : url;
        const res = await callJson(baseUrl, `/api/shipments/order/${encodeURIComponent(orderId)}`, { timeoutMs, authorization });
        if (res.status === 404) return null;
        if (!res.ok) throw new HttpError(502, "Erreur du service Shipping");
        return res.data;
      },
    };
  }

  // Simulation : aucune expédition n'existe. Les tests peuvent en ajouter via _shipments.
  const shipments = new Map();
  return {
    _shipments: shipments,
    async getShipmentByOrder(orderId, authorization) {
      return shipments.get(orderId) ?? null;
    },
  };
}

module.exports = { createShippingClient };
