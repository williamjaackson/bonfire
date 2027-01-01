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

## Connect 1Password

Install the [1Password CLI](https://developer.1password.com/docs/cli/) (`op`) on the host. Sign in there or configure headless access below. In **Settings → Secrets → Add provider** enter a name and account ID or sign-in address without `https://`. This preview setting may be unavailable in some builds.

Choose that provider in a credential field and enter `op://vault/item/field`. Use item IDs for titles with special characters. Click the check button to verify. If locked, unlock on the server and refresh the provider. Removing a provider clears references in Bonfire.

## Headless 1Password

**Agents can read vaults accessible to the server token.** Grant only necessary vaults. Choose one method in the server environment or a [`service.env`](./background-service.md#configure-the-service-environment) file protected with `chmod 600`.

- **Service account**. In 1Password → **Developer → Service Accounts** create a read-only account and save the one-time token as `OP_SERVICE_ACCOUNT_TOKEN`. Personal, Private and Employee vaults aren't available.
- **1Password Connect**. Deploy the API and sync containers. Set `OP_CONNECT_HOST` to the reachable HTTPS URL and `OP_CONNECT_TOKEN` to the scoped token. Leave `OP_SERVICE_ACCOUNT_TOKEN` unset. Test `curl -fsS "$OP_CONNECT_HOST/health"`.

Restart with `bonfire service restart`. Add the provider as above using `my.1password.com` (ignored for token access). In a shell with the same variables, verify a real reference without printing it:

```sh
op read "op://Automation/provider-token/credential" >/dev/null && echo "Secret read"
```

## When an agent asks for a secret

Use the private request card and choose **Save securely** or **Decline**. Bonfire tools can use a value directly. For shell commands the agent can read the temporary file for about 24 hours.

Check **Save for future use** before submitting typed values to keep them in that server’s vault. Each field becomes a separate manual entry unless you also enable **Allow automatic use** to share the values anywhere on that server. Leave **Save for future use** unchecked for a one-time answer.

## Pasting API keys

On web and desktop paste one key per line or `NAME=value`. Review every line before sending. Detection can miss keys and older servers paste plain text. `Cmd/Ctrl+Shift+V` bypasses detection.

Choose **Secure key** or **Secure all** to give the agent file references for about 24 hours. Secure them again when switching machines. **Paste as is** puts the key in your message.
