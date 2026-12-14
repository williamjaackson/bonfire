# Secrets

You can save passwords and API keys in the vault on a Bonfire server, connect 1Password, or answer a private request once.

## Save and reuse a secret

On web or desktop, open **Vault** beside **Usage**, check the selected server, and choose **Add secret**. Give the secret a name and an optional usage hint, such as “Deploy the staging site.” Keep credentials out of both fields.

Under **Automatic agent access**, choose where agents can use the secret without asking.

- **Anywhere on this server** is the default for new entries added in Vault. It includes all projects and threads in **No project**. Other servers have separate vaults.
- Choose a project to limit automatic access to that project.
- Choose **Manual only** to approve each use. When an agent asks for one value, choose **Use saved secret**, select the entry, then confirm with **Save securely**.

Existing entries keep their access settings. To make an existing secret available everywhere on the server, edit it, choose **Anywhere on this server**, and save. Leave the value blank to keep it.

Full-access agents in default mode, including eligible scheduled runs, can look up the names and hints of shared secrets and read their values in commands. Hints guide agents but cannot restrict what their commands do. Switching to **Manual only** or deleting an entry stops future lookups. Rotate the credential at its source to invalidate copies already delivered.

The vault is encrypted with a key on the same server. Anyone with access to that server account can access the vault. Use a server and connection you trust.

> Note: **Settings → Secrets** is in preview and may not appear in every build. In-thread secret request cards from agents work everywhere.

## Connect 1Password

Install and sign in to the [1Password CLI](https://developer.1password.com/docs/cli/) (`op`) on the **Bonfire server machine**. On headless or remote servers, use a [1Password service account](./secrets-1password-service-account.md) or [1Password Connect](./secrets-1password-connect.md) so `op` doesn't wait for desktop approval.

1. Open **Settings → Secrets → Add provider** (configured per environment).
2. Enter a name and the 1Password account shorthand, sign-in address (without `https://`), or ID from `op account list`.

## Use secret references

Credential fields in Settings (provider env vars, source control tokens, usage keys, device host tokens) include a source picker: choose **Value** for a literal value or select your 1Password provider and paste a reference like `op://vault/item/field`.

- Click the check button to verify a reference immediately.
- Bonfire reads secrets on demand (e.g. when starting a provider). If 1Password is locked, unlock it on the server and click **Refresh** in **Settings → Providers**.
- Removing a secret provider clears fields referencing it in Bonfire without touching 1Password.

## When an agent asks for a secret

When an agent calls `request_secret`, Bonfire displays a private card in the thread (web, desktop, and mobile) instead of asking you to paste into chat.

- Enter a value (or pick a 1Password reference if configured and permitted) and click **Save securely**, or **Decline**.
- Check **Save for future use** before submitting typed values to keep them in that server’s vault. Each field becomes a separate manual entry unless you also enable **Allow automatic use** to share the values anywhere on that server. Leave **Save for future use** unchecked for a one-time answer.
- Values never appear in conversation history. For Bonfire tools, the secret is passed directly without exposing it to the agent; for shell commands, the card tells you that the value is written to a private temporary file readable by the agent's commands for ~24 hours.
