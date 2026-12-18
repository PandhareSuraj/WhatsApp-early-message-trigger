# Security

- Use only an account you own or have permission to link.
- `auth/` contains credentials and cryptographic state. It is excluded from Git; protect it with
  the Windows account's filesystem permissions and never share it.
- The engine does not persist message bodies. Performance rows contain message identifiers and
  verified sender JIDs, which are still personal data and should be protected/deleted as needed.
- API actions send only configured metadata to the explicitly configured HTTP(S) endpoint.
- Electron uses context isolation, sandboxing, no renderer Node integration, local HTML, CSP,
  and a narrow preload bridge.
- Stop monitoring with Ctrl+C in the CLI or Stop monitoring in the desktop control panel.
- Do not use one auth directory from multiple processes.

## Unofficial-client risk

Baileys is an unofficial WhatsApp Web library. WhatsApp can change its protocol without notice;
sessions can fail, and use may carry account restriction or terms-of-service risk. There is no
guarantee of availability, timing, or notification ordering. Keep Baileys pinned, review updates
before adoption, and use a test account for experiments where practical.

## Experimental detector

No raw frame or pre-decryption event is allowed to execute a trigger. The experimental mode is
disabled until a minimal pinned patch passes authorized parity tests. It must not bypass
encryption, authentication, acknowledgements, or normal delivery.
