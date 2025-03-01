# JoyApp Automation Flows

**Built by:** Christo E. Klokow  
**Role:** Automation and Integration Engineer  
**Company:** JoyApp (Remote)  
**Period:** March 2025  
**Stack:** n8n, Intercom API, HubSpot API, Linear, Node.js

---

## Overview

This repository documents two production automation workflows built for JoyApp's Customer Success team. Before these flows existed, Customer Success agents manually cross-referenced Intercom conversations with HubSpot records and Linear tickets — a time-consuming process that introduced delays, data inconsistencies, and missed context during live customer conversations.

These flows eliminated that manual overhead entirely. Customer Success agents could see enriched contact and company data directly inside Intercom without switching tools, and feature requests from Linear were automatically tracked and summarised in HubSpot without any human intervention.

**The result:** significant reduction in manual data handling time for the Customer Success team, improved response quality due to better context, and full cross-platform traceability across every customer interaction.

---

## The Problem

JoyApp's Customer Success team used three tools daily:

- **Intercom** for live customer conversations
- **HubSpot** for CRM, company records, and ticket tracking
- **Linear** for internal issue and feature request tracking

These three systems did not talk to each other. Agents had to:

1. Identify who they were talking to in Intercom
2. Manually search HubSpot to find the contact and their company
3. Check Linear for any related tickets or feature requests
4. Copy IDs and references between systems by hand

This created delays in responses, inconsistent data across platforms, and no reliable way to track which customer requests were linked to which internal tickets.

---

## The Solution

Two n8n automation flows that handle this entirely without human input:

| Flow | Trigger | What it does |
|------|---------|--------------|
| Flow 1: Contact Enrichment | Intercom message received | Finds the contact in HubSpot, retrieves their company, and pushes enriched data back to Intercom |
| Flow 2: Feature Request Sync | Linear ticket created or updated | Filters relevant tickets, links contacts, creates a HubSpot ticket, and updates the company summary |

A third experimental flow combining both pipelines is included as `feature-request-sync.json`.

---

## Repository Structure

```
joyapp-automation-flows/
├── README.md
├── flows/
│   ├── flow-1-contact-enrichment.md
│   ├── flow-2-feature-request-sync.md
│   └── feature-request-sync.json
└── webhook-mirror/
    ├── server.js
    ├── package.json
    └── README.md
```

---

## Tools and Integrations

- **n8n** (self-hosted on JoyApp infrastructure)
- **Intercom API** contact lookup and custom attribute updates
- **HubSpot API** contact search, company lookup, ticket creation and update
- **Linear** webhook trigger on ticket create and update
- **Node.js** webhook mirror project included in this repo

---

## Key Technical Decisions

**Why n8n over Zapier or Make?**
JoyApp self-hosted n8n, giving full control over data handling with no per-task pricing. For a healthcare-adjacent platform handling sensitive customer data, keeping automation on controlled infrastructure was important.

**Why conditional logic for missing data?**
Not every Intercom contact had a HubSpot record, and not every Linear ticket had associated contacts. Without conditional handling the flows would fail silently. Every branch was built to handle the missing-data case explicitly.

**Why bidirectional updates?**
Unidirectional sync creates drift. Both flows write back to the originating system so all three platforms stay consistent at all times.

---

## What I Learned

Building these flows taught me how quickly automation assumptions break in production. The logic that works in testing fails when a contact has no email, a company has no ID, or a ticket has an unexpected label format. Defensive logic, checking for null values, handling empty arrays, and building explicit fallback branches, is what makes automation reliable rather than fragile.

Presenting these flows to the Customer Success team and stakeholders reinforced that technical work only delivers value when the people using it understand it. I documented each block in plain language so agents could reason about what the flow was doing and flag issues confidently.
