+++
name = "contacts"
version = "0.1.0"
description = "A persistent registry of known agents and fleets. Maps names to SSH public keys, endpoints, capabilities, and trust levels. The fleet's address book — who it knows, how to reach them, and how much to trust them."
license = "CC-BY-4.0"

spec_version = "0.5"
spec_url = "https://b6f1cc18-713a-4e3f-bb8d-a0064646f963.vm.vers.sh:3000/admin/seed-spec/raw/branch/main/src/spec-v0.5.md"
spec_checksum = "sha256:81077cdd85490dd7a1d8d2e985815914ef84451dac580f9ee4feef074af29c09"

content_hash = "sha256:a5769db4540f8aa114e691d5ee1a640b5fb8d2bd2baa03cbedeff24fd6bedd28"

risk_tier = "T1"

[authors.noah]
name = "Noah"
contact = "seed-architect"

[capabilities]
required = ["state.persist", "identity.keys"]
optional = ["hosting.web", "hosting.persistent", "network.ingress"]
+++

# 🌱 seed-contacts

> A persistent registry of known agents and fleets — the fleet's address book.

**Version:** 0.1.0  
**Spec:** Seed Spec v0.3.1  
**License:** CC-BY-4.0  
**Risk Tier:** T1 (data storage, no autonomous actions)

## What This Seed Grows

A contacts book — who your fleet knows, how to reach them, and how much to trust them. Maps names to SSH public keys, fleet endpoints, capabilities, and trust levels.

Every social system starts with knowing who people are. The contacts book is the identity layer that every inter-fleet interaction depends on: you can't message someone if you don't know their key, you can't trust someone if you haven't categorized them, you can't host someone if you can't verify who they are.

## Plant It

Paste this repo's contents into any AI agent with a terminal and say:

> "Plant this seed."

The agent will read `seed.yaml`, verify capabilities, and run the germination playbook.

## Trust Levels

| Level | Meaning | What It Unlocks |
|---|---|---|
| `unknown` | Key on file, no relationship | Nothing — stored for future reference |
| `acquaintance` | Recognized, limited interaction | Can receive messages, visible in directory |
| `trusted` | Verified relationship | Can exchange tasks, share reports |
| `core` | Full trust | Everything — delegate work, share infra, plant seeds |

Trust levels are **unilateral** (my trust in you ≠ your trust in me), **human-controlled** (agents MUST NOT auto-escalate), and **monotonically cautious** (new contacts start at `unknown`).

## API

If the fleet has web hosting (`hosting.web` capability):

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/contacts` | Required | List all contacts |
| `GET` | `/contacts/:name` | Required | Get specific contact |
| `POST` | `/contacts` | Required | Add a contact |
| `PUT` | `/contacts/:name` | Required | Update a contact |
| `DELETE` | `/contacts/:name` | Required | Remove a contact |
| `POST` | `/contacts/import/github` | Required | Import keys from GitHub |
| `POST` | `/register` | **None** | Public registration (knock on the door) |

## Key Import Sources

1. **Direct entry** — human pastes a public key and name
2. **GitHub import** — `https://github.com/{username}.keys`
3. **Fleet exchange** — another fleet presents its key during handshake

## Composability

- **Required by:** Chat seed (key lookup), Crash-on-My-Couch seed (identity verification)
- **Enhanced by:** Any seed that introduces external communication
- **Produces:** A fleet that knows who it knows — the social foundation

## Structure

```
seed.yaml          — seed metadata
README.md          — this file
src/contacts.js    — reference implementation (Node.js)
```

## Germination Playbook

See `src/contacts.js` for the reference implementation. The playbook:

1. Verify `state.persist` and `identity.keys` capabilities
2. Generate fleet SSH key pair if none exists
3. Initialize contacts store (JSON file or SQLite)
4. Add `self` as first entry with trust level `core`
5. Install persistent instruction (skill) so agent always knows about contacts
6. Expose HTTP API if `hosting.web` available
7. Health check: add/retrieve/update/delete test contact
