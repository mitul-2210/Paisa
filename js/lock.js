// Face ID lock using the phone's passkey support (WebAuthn).
// It hides the screen from people who pick up your phone. Data on the phone is not encrypted.
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function lockSupported() { return !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext); }

export async function enableLock() {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: rand(32), rp: { name: 'Paisa' },
      user: { id: rand(16), name: 'paisa-lock', displayName: 'Paisa lock' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000, attestation: 'none'
    }
  });
  return b64(cred.rawId);
}

export async function unlock(id) {
  await navigator.credentials.get({
    publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000 }
  });
}

export function showLock(id) {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<div class="stack" style="align-items:center;gap:14px"><div class="hello">🔒</div><h1>Paisa is locked</h1>
      <button class="btn primary" style="padding:14px 28px;font-size:16px" id="unl">Unlock with Face ID</button><div class="muted small" id="unl-err"></div></div>`;
    document.body.appendChild(el);
    const go = async () => {
      try { await unlock(id); el.remove(); resolve(true); }
      catch (e) { el.querySelector('#unl-err').textContent = 'Did not unlock. Try again.'; }
    };
    el.querySelector('#unl').onclick = go;
  });
}
