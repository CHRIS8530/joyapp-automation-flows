# Flow 1: Contact Enrichment

**Trigger:** Incoming message received in Intercom  
**Outcome:** Intercom contact is updated with company name and JoyApp organisation ID from HubSpot  
**Purpose:** Give Customer Success agents full context about who they are talking to without leaving Intercom

---

## The Problem This Solves

When a customer sent a message in Intercom, agents often had no immediate context about which company they worked for or what their JoyApp organisation ID was. This meant agents had to pause the conversation, switch to HubSpot, search for the contact manually, find their company, note down the details, and switch back to Intercom.

This flow eliminates that entirely. The moment a message comes in, the flow runs silently in the background and enriches the Intercom contact with the correct company name and organisation ID automatically.

---

## Flow Diagram

```
Intercom Message Received
        |
        v
Extract Contact Info (email, name, external_id, custom attributes)
        |
        v
Search HubSpot for Contact by Email
        |
   Found? ----No----> Send "No HubSpot Link" alert to Intercom
        |
       Yes
        |
        v
Extract Contact ID and Associated Company ID
        |
        v
Get Company Record from HubSpot
        |
   Found? ----No----> Send "No Company Link" alert to Intercom
        |
       Yes
        |
        v
Extract Company Name and JoyApp Org ID
        |
        v
Merge Contact + Company Details
        |
        v
PUT Updated Data Back to Intercom Contact
```

---

## Block by Block Breakdown

### Block 1: Receive Intercom Message
**What it does:** Listens for POST requests sent by Intercom whenever a customer sends a message.  
**Why it matters:** This is the trigger. Everything else runs because of this event.  
**Technical note:** Uses an n8n webhook node. The webhook URL was registered in Intercom's developer settings so Intercom knows where to send the payload.

---

### Block 2: Extract Contact Info
**What it does:** Pulls the relevant fields out of the raw Intercom payload — email, name, external ID, and any existing custom attributes including HubSpot company name and JoyApp organisation ID.  
**Why it matters:** The raw Intercom payload contains a lot of noise. This step isolates exactly what the flow needs to work with and nothing else.  
**Fields extracted:**
- `email`
- `name`
- `external_id`
- `company_name` (from custom attributes)
- `joy_org_id` (from custom attributes)

---

### Block 3: Search HubSpot for Contact
**What it does:** Takes the email extracted in Block 2 and searches HubSpot for a matching contact record.  
**Why it matters:** HubSpot is the source of truth for company and organisation data. We need to find the contact there before we can retrieve their company.

---

### Block 4: HubSpot Link Check
**What it does:** Checks whether a contact was found. If no match is found in HubSpot, the flow sends an alert message back to Intercom flagging that no HubSpot link exists for this contact.  
**Why it matters:** Without this check, the flow would crash on the next step. Surfacing the missing link in Intercom means the Customer Success agent knows immediately that the contact needs to be set up in HubSpot.

---

### Block 5: Company Lookup
**What it does:** Uses the `associatedcompanyid` from the HubSpot contact record to retrieve the full company record from HubSpot.  
**Why it matters:** Contact records in HubSpot carry a company ID reference, but not the full company details. This step fetches the actual company name and JoyApp organisation ID.

---

### Block 6: Company Link Check
**What it does:** Checks whether a company was found. If no company is linked to the contact, the flow sends an alert back to Intercom flagging the missing company association.  
**Why it matters:** Same defensive logic as Block 4. Agents need to know when data is incomplete so they can act on it.

---

### Block 7: Extract Company Name and JoyApp Org ID
**What it does:** Pulls `name` and `joy_org_id` from the HubSpot company record.  
**Why it matters:** These are the two fields that need to be written back to Intercom. This step isolates them cleanly before the merge.

---

### Block 8: Merge Contact and Company Details
**What it does:** Combines data from multiple upstream branches into a single clean object containing email, name, surname, company name, org ID, and user ID.  
**Why it matters:** n8n flows can split into parallel branches. Before writing back to Intercom, all the data needs to be in one place. This merge node collects everything and prepares the final payload.

---

### Block 9: PUT Updated Data to Intercom
**What it does:** Sends a PUT request to the Intercom API to update the contact's custom attributes with the company name and JoyApp organisation ID retrieved from HubSpot.  
**Why it matters:** This is the outcome. After this runs, every Customer Success agent who opens that conversation in Intercom will see accurate, up-to-date company context without having to look it up themselves.

---

## Edge Cases Handled

| Scenario | How it is handled |
|----------|------------------|
| Contact not found in HubSpot | Alert sent to Intercom, flow stops gracefully |
| Contact found but no company linked | Alert sent to Intercom, flow stops gracefully |
| Custom attributes already populated | Overwritten with latest HubSpot data |
| Email missing from Intercom payload | Upstream extraction catches null, flow stops at Block 2 |
