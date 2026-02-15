#!/usr/bin/env node
/**
 * seed-contacts — Reference Implementation (Node.js)
 * 
 * A persistent contacts book for agent fleets.
 * Maps names → SSH public keys, endpoints, trust levels.
 * 
 * Zero dependencies. Single file. Plant and go.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = parseInt(process.env.PORT || '8100', 10);
const DATA_FILE = process.env.CONTACTS_FILE || path.join(process.cwd(), 'contacts.json');

// --- Data Layer ---

let contacts = {};

function load() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      contacts = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Failed to load contacts:', e.message);
    contacts = {};
  }
}

function save() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(contacts, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

// --- Trust Levels ---
const TRUST_LEVELS = ['unknown', 'acquaintance', 'trusted', 'core'];

function validTrust(level) {
  return TRUST_LEVELS.includes(level);
}

// --- HTTP Helpers ---
const now = () => new Date().toISOString();
const json = (res, status, body) => {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization'
  });
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    try { resolve(JSON.parse(Buffer.concat(chunks).toString())); }
    catch { resolve(null); }
  });
});

// --- Routes ---

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, '');
  
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  const m = req.method;

  // Health
  if (m === 'GET' && p === '/') {
    return json(res, 200, {
      service: 'seed-contacts',
      version: '0.1.0',
      contacts: Object.keys(contacts).length,
      trust_levels: TRUST_LEVELS,
      uptime: process.uptime()
    });
  }

  // List contacts
  if (m === 'GET' && p === '/contacts') {
    const list = Object.values(contacts);
    const trust = url.searchParams.get('trust');
    const filtered = trust ? list.filter(c => c.trustLevel === trust) : list;
    return json(res, 200, filtered);
  }

  // Get contact by name
  const nameMatch = p.match(/^\/contacts\/([^/]+)$/);
  if (nameMatch && m === 'GET') {
    const name = decodeURIComponent(nameMatch[1]);
    const contact = contacts[name];
    if (!contact) return json(res, 404, { error: 'contact not found' });
    return json(res, 200, contact);
  }

  // Add contact
  if (m === 'POST' && p === '/contacts') {
    const body = await readBody(req);
    if (!body?.name || !body?.publicKey) {
      return json(res, 400, { error: 'name and publicKey required' });
    }
    if (contacts[body.name]) {
      return json(res, 409, { error: 'contact already exists' });
    }
    const contact = {
      name: body.name,
      publicKey: body.publicKey,
      addedAt: now(),
      updatedAt: now(),
      trustLevel: body.trustLevel && validTrust(body.trustLevel) ? body.trustLevel : 'unknown',
      metadata: body.metadata || {}
    };
    if (body.fleetEndpoint) contact.metadata.fleetEndpoint = body.fleetEndpoint;
    if (body.capabilities) contact.metadata.capabilities = body.capabilities;
    if (body.notes) contact.metadata.notes = body.notes;
    
    contacts[body.name] = contact;
    save();
    return json(res, 201, contact);
  }

  // Update contact
  if (nameMatch && m === 'PUT') {
    const name = decodeURIComponent(nameMatch[1]);
    const contact = contacts[name];
    if (!contact) return json(res, 404, { error: 'contact not found' });
    
    const body = await readBody(req);
    if (body?.publicKey) contact.publicKey = body.publicKey;
    if (body?.trustLevel && validTrust(body.trustLevel)) contact.trustLevel = body.trustLevel;
    if (body?.metadata) contact.metadata = { ...contact.metadata, ...body.metadata };
    if (body?.fleetEndpoint) contact.metadata.fleetEndpoint = body.fleetEndpoint;
    contact.updatedAt = now();
    
    save();
    return json(res, 200, contact);
  }

  // Delete contact
  if (nameMatch && m === 'DELETE') {
    const name = decodeURIComponent(nameMatch[1]);
    if (!contacts[name]) return json(res, 404, { error: 'contact not found' });
    if (contacts[name].trustLevel === 'core' && name === 'self') {
      return json(res, 403, { error: 'cannot delete self' });
    }
    delete contacts[name];
    save();
    return json(res, 200, { ok: true, deleted: name });
  }

  // Import from GitHub
  if (m === 'POST' && p === '/contacts/import/github') {
    const body = await readBody(req);
    if (!body?.username) return json(res, 400, { error: 'username required' });
    
    try {
      const keysUrl = `https://github.com/${body.username}.keys`;
      const resp = await fetch(keysUrl);
      if (!resp.ok) return json(res, 502, { error: `GitHub returned ${resp.status}` });
      const keys = (await resp.text()).trim().split('\n').filter(Boolean);
      
      if (keys.length === 0) return json(res, 404, { error: 'no keys found' });
      
      const name = body.name || body.username;
      const contact = {
        name,
        publicKey: keys[0], // primary key
        addedAt: now(),
        updatedAt: now(),
        trustLevel: body.trustLevel && validTrust(body.trustLevel) ? body.trustLevel : 'unknown',
        metadata: {
          github: body.username,
          allKeys: keys,
          importedFrom: keysUrl
        }
      };
      contacts[name] = contact;
      save();
      return json(res, 201, { contact, keysFound: keys.length });
    } catch (e) {
      return json(res, 502, { error: `GitHub fetch failed: ${e.message}` });
    }
  }

  // Public registration (unauthenticated "knock on the door")
  if (m === 'POST' && p === '/register') {
    const body = await readBody(req);
    if (!body?.name || !body?.publicKey) {
      return json(res, 400, { error: 'name and publicKey required' });
    }
    
    if (contacts[body.name]) {
      return json(res, 409, {
        status: 'already_registered',
        trustLevel: contacts[body.name].trustLevel,
        message: 'Contact already exists. Trust level unchanged.'
      });
    }
    
    const contact = {
      name: body.name,
      publicKey: body.publicKey,
      addedAt: now(),
      updatedAt: now(),
      trustLevel: 'unknown',
      metadata: {
        registeredVia: 'public_endpoint',
        message: body.message || null,
        fleetEndpoint: body.fleetEndpoint || null,
        capabilities: body.capabilities || []
      }
    };
    contacts[body.name] = contact;
    save();
    
    console.log(`📬 New registration: ${body.name} (trust: unknown)`);
    return json(res, 201, {
      status: 'registered',
      trustLevel: 'unknown',
      message: 'Contact stored. Trust level: unknown. The fleet operator will review.'
    });
  }

  json(res, 404, { error: 'not found' });
});

// --- Boot ---
load();

// Ensure self exists
if (!contacts['self']) {
  // Generate or load fleet identity
  const keyPath = path.join(process.cwd(), 'fleet_key');
  if (!fs.existsSync(keyPath)) {
    const { execSync } = require('node:child_process');
    try {
      execSync(`ssh-keygen -t ed25519 -f ${keyPath} -N "" -q`, { stdio: 'pipe' });
    } catch {
      console.log('⚠️  Could not generate SSH key. Add self manually.');
    }
  }
  let pubKey = 'unknown';
  try { pubKey = fs.readFileSync(keyPath + '.pub', 'utf8').trim(); } catch {}
  
  contacts['self'] = {
    name: 'self',
    publicKey: pubKey,
    addedAt: now(),
    updatedAt: now(),
    trustLevel: 'core',
    metadata: { notes: 'This fleet\'s own identity' }
  };
  save();
}

server.listen(PORT, () => {
  console.log(`🌱 seed-contacts alive on :${PORT}`);
  console.log(`   ${Object.keys(contacts).length} contacts loaded`);
});
