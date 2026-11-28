import { randomUUID } from "node:crypto";

export interface MediaAdapter {
  reserve(campaignId: string): { reference: string };
}

// Local simulator. Production scheduling will use a provider-specific adapter.
export const localMedia: MediaAdapter = {
  reserve(campaignId) {
    return { reference: `mock-${campaignId}-${randomUUID().slice(0, 8)}` };
  },
};
