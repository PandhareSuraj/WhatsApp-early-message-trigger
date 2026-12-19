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

## Local Windows profiles in the portable EXE

Starting with v0.4.1, the packaged app uses local Windows application data. Both the Windows
user and the machine must unlock the profile key. The app protects that key with two layers
of [Windows DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata).
The app encrypts settings, credentials and Signal records with AES-256-GCM. An unrecognized
profile key starts a new profile. There is no plaintext fallback or import from Roaming.
The EXE contains the example settings and a sample icon. Exported CSVs are ordinary files
and can contain phone numbers. Keep them private.

Older versions and source runs can leave plaintext files in their original locations.
This update leaves those files in place and does not revoke existing WhatsApp links.
If an older login may have been copied, review Linked devices on the receiving phone and
unlink the affected entry. A fresh link is independent of existing links. Local protection
cannot protect against other software running with the same Windows user's access.

## Automatic mouse input

Only enable **Left click** for a trusted sender and a harmless target. Window contents can
change without warning. The app targets a screen pixel, so keep payment, confirmation,
deletion and other sensitive controls away from it. Stop before switching tasks. Repeated
messages can produce repeated clicks. Minimized monitoring stays active.

The main process prepares the position on Start. Message content cannot specify coordinates
or invoke the Windows driver. Direct message content, explicit incoming direction, sender
verification and deduplication are required. History, group messages, broadcasts, reactions
and unresolved identities are ignored in click mode. Preview has no mouse input command.
Use **Stop monitoring** or **Ctrl+Shift+F8** when the panel shows that shortcut is available.
Do not elevate the app to work around Windows input restrictions.

## Unofficial-client risk

Baileys is an unofficial WhatsApp Web library. WhatsApp can change its protocol without notice;
sessions can fail, and use may carry account restriction or terms-of-service risk. There is no
guarantee of availability, timing, or notification ordering. Keep Baileys pinned, review updates
before adoption, and use a test account for experiments where practical.

## Experimental detector

No raw frame or pre-decryption event is allowed to execute a trigger. The experimental mode is
disabled until a minimal pinned patch passes authorized parity tests. It must not bypass
encryption, authentication, acknowledgements, or normal delivery.
