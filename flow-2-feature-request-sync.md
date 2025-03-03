# Flow 2: Feature Request Sync

**Trigger:** Linear ticket created or updated  
**Outcome:** Relevant feature requests are automatically logged as HubSpot tickets, linked to the correct contacts, and summarised on the HubSpot company record  
**Purpose:** Give the Customer Success and product teams full visibility into customer feature requests without manual data entry across systems

---

## The Problem This Solves

When customers submitted feature requests, the information lived in Linear as internal tickets. Customer Success agents had no reliable way to see which companies had requested which features, and there was no automatic link between the customer-facing HubSpot record and the internal Linear ticket.

This flow bridges that gap. When a relevant Linear ticket is created or updated, it is automatically reflected in HubSpot with the correct contacts linked, and the company record is updated with a running summary of their top feature requests.

---

## Flow Diagram

```
Linear Ticket Created or Updated
        |
        v
Extract Ticket Info (ID, title, description, labels, status, team)
        |
        v
Filter: Is this a feature-request with relevant status?
        |
   No ---> Stop (not relevant to this flow)
        |
       Yes
        |
        v
Extract CE and IT contact references from ticket description
        |
        v
Search HubSpot for CE Contact
Search HubSpot for IT Contact (parallel)
        |
        v
Extract Contact IDs from results
        |
        v
Create HubSpot Ticket linked to both contacts
        |
        v
Extract new HubSpot Ticket ID
        |
        v
Search all HubSpot tickets for this company
        |
        v
Sort by last modified, take top 3, build summary
        |
        v
Update HubSpot Company record with summary
```

---

## Block by Block Breakdown

### Block 1: Linear Webhook Trigger
**What it does:** Listens for Linear events. Fires whenever a ticket is created or updated.  
**Why it matters:** Linear is where the engineering and product team triage customer feedback. This is the source of truth for feature requests.

---

### Block 2: Extract Linear Ticket Info
**What it does:** Pulls the key fields from the Linear webhook payload: ticket ID, title, description, labels, status, and team name.  
**Why it matters:** The raw payload from Linear contains more data than the flow needs. This step isolates the relevant fields.  
**Fields extracted:**
- `ticket_id`
- `title`
- `description`
- `labels`
- `status`
- `team`

---

### Block 3: Filter by Label and Status
**What it does:** Checks whether the ticket has a `feature-request` label AND a relevant status (`triaged`, `in-progress`, or `ready`). If both conditions are not met the flow stops.  
**Why it matters:** Not every Linear ticket should trigger this flow. Only feature requests that are actively being considered are worth syncing to HubSpot. This filter prevents noise from unrelated tickets.

---

### Block 4: Extract CE and IT References
**What it does:** Uses regex to parse the ticket description for CE and IT identifiers. These are structured references added by the team when logging a ticket, formatted as `CE: identifier` and `IT: identifier`.  
**Why it matters:** The CE (Customer Engineer) and IT (Implementation Team) references link the internal ticket back to specific HubSpot contacts. Without extracting these, there is no way to associate the HubSpot ticket with the right people.  
**Regex patterns used:**
- CE: `/CE:\s*(\w+)/`
- IT: `/IT:\s*(\w+)/`

---

### Block 5 and 6: Search HubSpot for CE and IT Contacts
**What it does:** Two parallel HubSpot contact searches run simultaneously, one for the CE identifier and one for the IT identifier.  
**Why it matters:** Running them in parallel rather than sequentially reduces the time the flow takes to complete.

---

### Block 7: Extract Contact IDs
**What it does:** Takes the results from both HubSpot searches and extracts the contact IDs. Uses optional chaining to handle cases where a contact is not found without crashing the flow.  
**Why it matters:** The contact IDs are needed to link the new HubSpot ticket to the right people.

---

### Block 8: Create HubSpot Ticket
**What it does:** Creates a new ticket in HubSpot using the Linear ticket title as the subject and description as the content. Associates the ticket with both the CE and IT contact IDs.  
**Why it matters:** This is the core sync action. The feature request now exists in HubSpot where Customer Success can see it, linked to the people responsible for the account.

---

### Block 9: Extract Created Ticket Info
**What it does:** Pulls the new HubSpot ticket ID and pipeline stage from the creation response.  
**Why it matters:** The ticket ID is needed to link back to Linear, and the pipeline stage is used to find other tickets from the same company in the next step.

---

### Block 10: Search Tickets by Company
**What it does:** Searches HubSpot for all tickets associated with the same company using the pipeline stage as a filter.  
**Why it matters:** Building a company-level summary requires knowing all the tickets associated with that company, not just the one just created.

---

### Block 11: Summarise Top 3 Tickets
**What it does:** Sorts the results by last modified date, takes the three most recent, and formats them as a bullet point summary string.  
**Why it matters:** A running summary of the top three active feature requests on the company record gives Customer Success agents instant context about what a company cares about most, without having to search through tickets.

---

### Block 12: Update HubSpot Company Record
**What it does:** Writes the summary string back to the HubSpot company record's description field.  
**Why it matters:** This is the final output. Anyone who opens the company record in HubSpot now sees an up-to-date summary of the company's most active feature requests.

---

## Edge Cases Handled

| Scenario | How it is handled |
|----------|------------------|
| Ticket label is not feature-request | Filter stops the flow at Block 3 |
| Ticket status is not relevant | Filter stops the flow at Block 3 |
| CE or IT reference missing from description | Regex returns null, contact search skips gracefully |
| HubSpot contact not found for CE or IT | Optional chaining returns null, ticket created without that association |
| No existing tickets found for company | Empty array handled, summary writes empty string |
