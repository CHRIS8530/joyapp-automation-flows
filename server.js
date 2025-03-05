/**
 * JoyApp Automation Server
 *
 * Combined Node.js implementation of two automation flows originally built
 * and deployed on n8n at JoyApp (March 2025) for the Customer Success team.
 *
 * This server reimplements both flows in code to demonstrate the underlying
 * logic outside of the visual n8n environment.
 *
 * Flow 1: /webhook/intercom    - Contact enrichment (Intercom <-> HubSpot)
 * Flow 2: /webhook/linear      - Feature request sync (Linear <-> HubSpot)
 *
 * Built by: Christo E. Klokow
 */

require("dotenv").config();
const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

const HUBSPOT_API_KEY = process.env.HUBSPOT_API_KEY;
const INTERCOM_API_KEY = process.env.INTERCOM_API_KEY;
const INTERCOM_ADMIN_ID = process.env.INTERCOM_ADMIN_ID;

// ════════════════════════════════════════════════════════════════════════════
// FLOW 1: CONTACT ENRICHMENT (Intercom -> HubSpot -> Intercom)
// ════════════════════════════════════════════════════════════════════════════

app.post("/webhook/intercom", async (req, res) => {
  console.log("[Flow 1] Intercom webhook received");

  try {
    const contact = extractContactInfo(req.body);

    if (!contact.email) {
      console.warn("[Flow 1] No email in payload. Stopping.");
      return res.status(200).json({ status: "stopped", reason: "no_email" });
    }

    const hubspotContact = await searchHubspotContact(contact.email);

    if (!hubspotContact) {
      console.warn(`[Flow 1] No HubSpot contact for ${contact.email}`);
      await sendIntercomAlert(contact.external_id, "No HubSpot link found for this contact.");
      return res.status(200).json({ status: "stopped", reason: "no_hubspot_contact" });
    }

    const companyId = hubspotContact.properties?.associatedcompanyid;

    if (!companyId) {
      console.warn(`[Flow 1] No company linked to contact ${hubspotContact.id}`);
      await sendIntercomAlert(contact.external_id, "No company link found for this contact.");
      return res.status(200).json({ status: "stopped", reason: "no_company_link" });
    }

    const company = await getHubspotCompany(companyId);

    if (!company) {
      console.warn(`[Flow 1] Could not retrieve company ${companyId}`);
      return res.status(200).json({ status: "stopped", reason: "company_not_found" });
    }

    const enrichedData = {
      email: contact.email,
      name: contact.name,
      company_name: company.properties?.name || null,
      joy_org_id: company.properties?.joy_org_id || null,
      user_id: contact.external_id,
    };

    await updateIntercomContact(enrichedData);

    console.log(`[Flow 1] Enriched contact ${contact.email}`);
    return res.status(200).json({ status: "success", data: enrichedData });

  } catch (error) {
    console.error("[Flow 1] Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

function extractContactInfo(payload) {
  const c = payload.contact || {};
  return {
    email: c.email || null,
    name: c.name || null,
    external_id: c.external_id || null,
  };
}

async function searchHubspotContact(email) {
  try {
    const response = await axios.post(
      "https://api.hubapi.com/crm/v3/objects/contacts/search",
      {
        filterGroups: [
          { filters: [{ propertyName: "email", operator: "EQ", value: email }] },
        ],
      },
      { headers: { Authorization: `Bearer ${HUBSPOT_API_KEY}`, "Content-Type": "application/json" } }
    );
    const results = response.data.results || [];
    return results.length > 0 ? results[0] : null;
  } catch (error) {
    console.error("HubSpot contact search failed:", error.message);
    return null;
  }
}

async function getHubspotCompany(companyId) {
  try {
    const response = await axios.get(
      `https://api.hubapi.com/crm/v3/objects/companies/${companyId}`,
      {
        params: { properties: "name,joy_org_id" },
        headers: { Authorization: `Bearer ${HUBSPOT_API_KEY}` },
      }
    );
    return response.data;
  } catch (error) {
    console.error("HubSpot company lookup failed:", error.message);
    return null;
  }
}

async function sendIntercomAlert(userId, message) {
  if (!userId) return;
  try {
    await axios.post(
      "https://api.intercom.io/messages",
      {
        message_type: "inapp",
        body: message,
        from: { type: "admin", id: INTERCOM_ADMIN_ID },
        to: { type: "user", external_id: userId },
      },
      {
        headers: {
          Authorization: `Bearer ${INTERCOM_API_KEY}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      }
    );
  } catch (error) {
    console.error("Intercom alert failed:", error.message);
  }
}

async function updateIntercomContact(data) {
  await axios.put(
    `https://api.intercom.io/contacts/${data.user_id}`,
    {
      custom_attributes: {
        Hubspot_CompanyName: data.company_name,
        Hubspot_JoyOrgID: data.joy_org_id,
      },
    },
    {
      headers: {
        Authorization: `Bearer ${INTERCOM_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    }
  );
}

// ════════════════════════════════════════════════════════════════════════════
// FLOW 2: FEATURE REQUEST SYNC (Linear -> HubSpot)
// ════════════════════════════════════════════════════════════════════════════

app.post("/webhook/linear", async (req, res) => {
  console.log("[Flow 2] Linear webhook received");

  try {
    const ticket = extractLinearTicket(req.body);

    if (!isRelevantTicket(ticket)) {
      console.log(`[Flow 2] Ticket ${ticket.ticket_id} not relevant. Skipping.`);
      return res.status(200).json({ status: "skipped", reason: "not_relevant" });
    }

    const { ce, it } = extractCeAndIt(ticket.description);

    const [ceContact, itContact] = await Promise.all([
      ce ? searchHubspotContact(ce) : null,
      it ? searchHubspotContact(it) : null,
    ]);

    const ceId = ceContact?.id || null;
    const itId = itContact?.id || null;

    const newTicket = await createHubspotTicket(ticket, ceId, itId);

    if (!newTicket) {
      console.warn("[Flow 2] Failed to create HubSpot ticket. Stopping.");
      return res.status(200).json({ status: "stopped", reason: "ticket_creation_failed" });
    }

    const companyId = newTicket.properties?.hs_pipeline_stage;
    const companyTickets = await searchTicketsByCompany(companyId);
    const summary = summariseTopTickets(companyTickets);

    await updateHubspotCompany(companyId, summary);

    console.log(`[Flow 2] Synced ticket ${ticket.ticket_id} and updated company summary`);
    return res.status(200).json({ status: "success", ticket_id: newTicket.id, summary });

  } catch (error) {
    console.error("[Flow 2] Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

function extractLinearTicket(payload) {
  const t = payload.ticket || {};
  return {
    ticket_id: t.id || null,
    title: t.title || null,
    description: t.description || "",
    labels: t.labels || [],
    status: t.status || null,
    team: t.team?.name || null,
  };
}

function isRelevantTicket(ticket) {
  const labels = ticket.labels || [];
  const isFeatureRequest =
    labels.includes("feature-request") || labels.includes("Feature Request");
  const isRelevantStatus = ["triaged", "in-progress", "ready"].includes(ticket.status);
  return isFeatureRequest && isRelevantStatus;
}

function extractCeAndIt(description) {
  const ceMatch = description.match(/CE:\s*(\w+)/);
  const itMatch = description.match(/IT:\s*(\w+)/);
  return {
    ce: ceMatch ? ceMatch[1] : null,
    it: itMatch ? itMatch[1] : null,
  };
}

async function createHubspotTicket(ticket, ceId, itId) {
  try {
    const contactIds = [ceId, itId].filter(Boolean).join(",");
    const response = await axios.post(
      "https://api.hubapi.com/crm/v3/objects/tickets",
      {
        properties: {
          subject: ticket.title,
          content: ticket.description,
        },
        associations: contactIds
          ? [{ to: { id: contactIds }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 16 }] }]
          : [],
      },
      { headers: { Authorization: `Bearer ${HUBSPOT_API_KEY}`, "Content-Type": "application/json" } }
    );
    return response.data;
  } catch (error) {
    console.error("HubSpot ticket creation failed:", error.message);
    return null;
  }
}

async function searchTicketsByCompany(companyId) {
  if (!companyId) return [];
  try {
    const response = await axios.post(
      "https://api.hubapi.com/crm/v3/objects/tickets/search",
      {
        filterGroups: [
          { filters: [{ propertyName: "hs_pipeline_stage", operator: "EQ", value: companyId }] },
        ],
      },
      { headers: { Authorization: `Bearer ${HUBSPOT_API_KEY}`, "Content-Type": "application/json" } }
    );
    return response.data.results || [];
  } catch (error) {
    console.error("HubSpot company ticket search failed:", error.message);
    return [];
  }
}

function summariseTopTickets(tickets) {
  if (!tickets || tickets.length === 0) return "";
  const sorted = [...tickets].sort(
    (a, b) =>
      new Date(b.properties.hs_lastmodifieddate) - new Date(a.properties.hs_lastmodifieddate)
  );
  const top3 = sorted.slice(0, 3).map((t) => `• ${t.properties.subject}`);
  return top3.join("\n");
}

async function updateHubspotCompany(companyId, summary) {
  if (!companyId) return;
  try {
    await axios.patch(
      `https://api.hubapi.com/crm/v3/objects/companies/${companyId}`,
      { properties: { description: summary } },
      { headers: { Authorization: `Bearer ${HUBSPOT_API_KEY}`, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("HubSpot company update failed:", error.message);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// HEALTH CHECK + SERVER START
// ════════════════════════════════════════════════════════════════════════════

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", flows: ["intercom-enrichment", "linear-sync"] });
});

app.listen(PORT, () => {
  console.log(`JoyApp automation server running on port ${PORT}`);
  console.log(`Flow 1 endpoint: POST /webhook/intercom`);
  console.log(`Flow 2 endpoint: POST /webhook/linear`);
});
