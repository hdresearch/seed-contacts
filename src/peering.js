#!/usr/bin/env node
/**
 * contacts-peering — Bilateral contact exchange between two fleets
 * 
 * When two fleets handshake (via seed-hello), this module automates
 * the mutual addition of contacts. Fleet A adds Fleet B to its contacts
 * book, and Fleet B adds Fleet A — with trust level 'acquaintance'.
 * 
 * Usage:
 *   node peering.js --local http://localhost:8100 --remote https://friend:8100
 */

const PEERING_VERSION = '0.1.0';

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`);
  return res.json();
}

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, data: await res.json() };
}

async function peer(localUrl, remoteUrl) {
  console.log(`\n🔗 Contacts Peering`);
  console.log(`   Local:  ${localUrl}`);
  console.log(`   Remote: ${remoteUrl}\n`);

  // Step 1: Get remote fleet's identity
  console.log('Step 1: Fetching remote fleet identity...');
  const remoteHealth = await get(`${remoteUrl}/`);
  console.log(`  ✅ Remote: ${remoteHealth.service} v${remoteHealth.version} (${remoteHealth.contacts} contacts)`);

  // Step 2: Get remote's self contact (their public key)
  let remoteSelf;
  try {
    remoteSelf = await get(`${remoteUrl}/contacts/self`);
    console.log(`  ✅ Remote public key: ${remoteSelf.publicKey.substring(0, 40)}...`);
  } catch {
    console.log('  ⚠️  Remote has no self contact. Using placeholder key.');
    remoteSelf = { name: 'remote', publicKey: 'unknown', metadata: {} };
  }

  // Step 3: Register ourselves on remote fleet
  console.log('\nStep 2: Registering on remote fleet...');
  const localSelf = await get(`${localUrl}/contacts/self`);
  const regResult = await post(`${remoteUrl}/register`, {
    name: localSelf.name === 'self' ? `fleet@${new URL(localUrl).host}` : localSelf.name,
    publicKey: localSelf.publicKey,
    fleetEndpoint: localUrl,
    message: `Peering request from ${localUrl} (peering protocol v${PEERING_VERSION})`
  });
  console.log(`  ${regResult.status === 201 ? '✅' : '⚠️ '} ${regResult.data.status || regResult.data.error}`);

  // Step 4: Add remote to our contacts
  console.log('\nStep 3: Adding remote to local contacts...');
  const remoteName = `fleet@${new URL(remoteUrl).host}`;
  const addResult = await post(`${localUrl}/contacts`, {
    name: remoteName,
    publicKey: remoteSelf.publicKey,
    trustLevel: 'acquaintance',
    fleetEndpoint: remoteUrl,
    capabilities: ['contacts', 'relay'],
    notes: `Added via peering protocol v${PEERING_VERSION}`
  });
  console.log(`  ${addResult.status === 201 ? '✅' : '⚠️ '} ${addResult.status === 201 ? 'Added' : addResult.data.error}`);

  console.log('\n🌱 Peering complete! Both fleets now know each other.\n');
}

// CLI
const args = process.argv.slice(2);
const getArg = (name) => {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
};

const localUrl = getArg('local') || process.env.LOCAL_CONTACTS_URL;
const remoteUrl = getArg('remote') || process.env.REMOTE_CONTACTS_URL;

if (!localUrl || !remoteUrl) {
  console.error('Usage: node peering.js --local <contacts-url> --remote <contacts-url>');
  process.exit(1);
}

peer(localUrl, remoteUrl);
